/**
 * Seeds the January 2027 monthly race with new platinums for the demo
 * accounts, using the screenshots dropped in `images-platinos/nuevos` and the
 * exact upload pipeline (resize -> watermark -> B2 -> PUBLISHED).
 *
 * Idempotent: plates are matched by (user, hash) and votes by
 * (user, platinum), so re-running only fills gaps and recomputes counters.
 * It never touches the frozen December 2026 MonthlyResult snapshot.
 *
 *   pnpm exec tsx scripts/seed-january-2027.ts
 */
import { config } from 'dotenv';
config({ path: '.env.production.local', override: true });
// IGDB credentials usually live in `.env`; keep the production DATABASE_URL.
config({ path: '.env' });

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '../src/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import sharp from 'sharp';
import { encodePlate } from '../src/lib/watermark';
import { putImage, storageImageKey } from '../src/lib/b2';
import { buildImageHint } from '../src/lib/image-hint';
import { findIgdbMatchForTitle } from '../src/lib/igdb-link';

const PERIOD = '2027-01';
const MAX_EDGE = 1600;
const IMAGES_DIR = path.resolve('images-platinos', 'nuevos');

interface SeedPlate {
  file: string;
  gameName: string;
  platform: 'PS4' | 'PS5';
  platinumDate: string; // YYYY-MM-DD
  owner: string;
  /** Usernames who vote for this plate in the January period. */
  voters: string[];
}

const PLATINUMS: SeedPlate[] = [
  {
    file: 'marvel-spiderman-ps4_v1.jpeg',
    gameName: "Marvel's Spider-Man",
    platform: 'PS4',
    platinumDate: '2027-01-02',
    owner: 'playerone',
    voters: ['trophyhunter', 'plat_chaser', 'grindmaster'],
  },
  {
    file: 'ghost-of-tsushima-2027-v2.jpg',
    gameName: 'Ghost of Tsushima',
    platform: 'PS4',
    platinumDate: '2027-01-05',
    owner: 'playerone',
    voters: ['trophyhunter', 'plat_chaser'],
  },
  {
    file: 'uncharted-4-2027.jpg',
    gameName: "Uncharted 4: A Thief's End",
    platform: 'PS4',
    platinumDate: '2027-01-06',
    owner: 'trophyhunter',
    voters: ['playerone', 'grindmaster'],
  },
  {
    file: 'the-last-of-us-part-2-2027_v3.webp',
    gameName: 'The Last of Us Part II',
    platform: 'PS4',
    platinumDate: '2027-01-08',
    owner: 'trophyhunter',
    voters: ['plat_chaser'],
  },
  {
    file: 'astro-bot-2027-v1.jpeg',
    gameName: 'Astro Bot',
    platform: 'PS5',
    platinumDate: '2027-01-03',
    owner: 'plat_chaser',
    voters: ['playerone', 'trophyhunter'],
  },
  {
    file: 'the-last-of-us-part-1-ps4-2027.webp',
    gameName: 'The Last of Us Part I',
    platform: 'PS5',
    platinumDate: '2027-01-07',
    owner: 'plat_chaser',
    voters: ['playerone'],
  },
  {
    file: 'Crash Bandicoot 4 It is About Time v3.png',
    gameName: 'Crash Bandicoot 4: It\'s About Time',
    platform: 'PS4',
    platinumDate: '2027-01-04',
    owner: 'grindmaster',
    voters: ['playerone', 'trophyhunter'],
  },
  {
    file: 'gta-v-ps5.jpg',
    gameName: 'Grand Theft Auto V',
    platform: 'PS5',
    platinumDate: '2027-01-09',
    owner: 'grindmaster',
    voters: ['trophyhunter', 'plat_chaser'],
  },
  {
    file: 'resident-evil-requiem-ps5-2027.jpg',
    gameName: 'Resident Evil Requiem',
    platform: 'PS5',
    platinumDate: '2027-01-10',
    owner: 'grindmaster',
    voters: ['playerone', 'plat_chaser'],
  },
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not set. Provide .env.production.local first.');
  }

  const host = (() => {
    try {
      return new URL(url).host;
    } catch {
      return 'unknown host';
    }
  })();
  console.log(`Target database: ${host} (period ${PERIOD})`);

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });

  try {
    const users = await prisma.user.findMany({
      where: { username: { in: [...new Set(PLATINUMS.flatMap((p) => [p.owner, ...p.voters]))] } },
      select: { id: true, username: true },
    });
    const byUsername = new Map(users.map((u) => [u.username!, u.id]));
    for (const plate of PLATINUMS) {
      for (const handle of [plate.owner, ...plate.voters]) {
        if (!byUsername.has(handle)) {
          throw new Error(`Unknown user @${handle}`);
        }
      }
    }

    const createdIds = new Map<string, string>();
    let uploaded = 0;
    let unlinked = 0;

    for (const plate of PLATINUMS) {
      const ownerId = byUsername.get(plate.owner)!;
      const filePath = path.join(IMAGES_DIR, plate.file);
      if (!fs.existsSync(filePath)) {
        throw new Error(`Missing image ${plate.file}`);
      }

      // `/games` only lists games linked to IGDB (with cached IgdbGame meta).
      // Resolve the id up front so seeded plates are visible without a manual
      // `pnpm backfill:igdb` pass.
      const igdbId = await findIgdbMatchForTitle(plate.gameName, [plate.platform]);
      if (igdbId === null) {
        unlinked += 1;
        console.warn(
          `! no exact IGDB match for "${plate.gameName}"; it will need pnpm backfill:igdb`,
        );
      }

      const input = fs.readFileSync(filePath);
      const resized = await sharp(input)
        .rotate()
        .resize({
          width: MAX_EDGE,
          height: MAX_EDGE,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .toBuffer();

      const { data, width, height } = await encodePlate(resized, plate.owner, true);
      const hash = createHash('sha256').update(data).digest('hex');

      const existing = await prisma.platinum.findFirst({
        where: { userId: ownerId, hash },
        select: { id: true, igdbId: true, gameId: true },
      });
      if (existing) {
        if (
          igdbId !== null &&
          existing.igdbId === null &&
          existing.gameId === null
        ) {
          await prisma.platinum.update({
            where: { id: existing.id },
            data: { igdbId },
          });
          console.log(`↻ linked existing plate to IGDB: ${plate.gameName}`);
        }
        console.log(`∿ already seeded: ${plate.gameName}`);
        createdIds.set(plate.gameName, existing.id);
        continue;
      }

      const key = storageImageKey(hash);
      await putImage(key, data);

      const createdAt = new Date(`${plate.platinumDate}T12:00:00.000Z`);
      const row = await prisma.platinum.create({
        data: {
          hash,
          title: plate.gameName,
          gameName: plate.gameName,
          igdbId,
          platform: plate.platform,
          platinumDate: createdAt,
          createdAt,
          isSpoiler: false,
          userId: ownerId,
          votes: 0,
          monthlyVotes: 0,
          monthlyVotesMonth: PERIOD,
          imageUrl: `/api/images/${key}`,
          imageHint: buildImageHint(plate.gameName),
          width,
          height,
          watermarked: true,
          moderationStatus: 'PUBLISHED',
          reviewReason: null,
        },
        select: { id: true },
      });
      createdIds.set(plate.gameName, row.id);
      uploaded += 1;
      console.log(`✔ ${plate.gameName} (${plate.platform}) → @${plate.owner} (${width}x${height})`);
    }
    console.log(`Uploaded ${uploaded} new platinums.`);
    if (unlinked > 0) {
      console.warn(
        `${unlinked} title(s) had no exact IGDB match and stay unlinked until pnpm backfill:igdb.`,
      );
    }

    let votesAdded = 0;
    for (const plate of PLATINUMS) {
      const platinumId = createdIds.get(plate.gameName)!;
      for (const voterHandle of plate.voters) {
        const userId = byUsername.get(voterHandle)!;
        if (userId === byUsername.get(plate.owner)) continue;
        const result = await prisma.vote.createMany({
          data: [{ platinumId, userId, period: PERIOD }],
          skipDuplicates: true,
        });
        votesAdded += result.count;
      }
    }
    console.log(`Votes added for ${PERIOD}: ${votesAdded}.`);

    const ids = [...createdIds.values()];
    const [monthlyCounts, totalCounts] = await Promise.all([
      prisma.vote.groupBy({
        by: ['platinumId'],
        where: { platinumId: { in: ids }, period: PERIOD },
        _count: { platinumId: true },
      }),
      prisma.vote.groupBy({
        by: ['platinumId'],
        where: { platinumId: { in: ids } },
        _count: { platinumId: true },
      }),
    ]);
    const monthlyByPlate = new Map(
      monthlyCounts.map((row) => [row.platinumId, row._count.platinumId]),
    );
    const totalByPlate = new Map(
      totalCounts.map((row) => [row.platinumId, row._count.platinumId]),
    );
    for (const platinumId of ids) {
      await prisma.platinum.update({
        where: { id: platinumId },
        data: {
          monthlyVotes: monthlyByPlate.get(platinumId) ?? 0,
          votes: totalByPlate.get(platinumId) ?? 0,
          monthlyVotesMonth: PERIOD,
        },
      });
    }
    console.log('Monthly counters refreshed. Done.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
