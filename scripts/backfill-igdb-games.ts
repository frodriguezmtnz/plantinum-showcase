import { prisma } from '@/lib/prisma';
import { isIgdbConfigured, searchIgdbGamesWithStatus } from '@/lib/igdb';
import { pickIgdbMatch } from '@/lib/igdb-match';
import { getIgdbGameById } from '@/lib/igdb-games';

/**
 * Links existing plates to IGDB (Platinum.igdbId) so they get a slug game page
 * (/games/<slug>) with IGDB cover art. The old RAWG gameId is intentionally
 * kept on the plate: the game page redirects legacy /games/<rawgId> URLs to
 * the IGDB slug while all its plates are migrated.
 *
 * Usage:
 *   pnpm backfill:igdb --dry-run
 *   pnpm backfill:igdb --limit=50
 *
 * Only exact normalised title matches are written; ambiguous titles (several
 * IGDB base games with the same normalised name) are reported and left
 * untouched. IGDB allows 4 requests/second, so requests are paced.
 */

const DELAY_MS = 300;

function argValue(name: string): string | undefined {
  const prefix = `${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const rawLimit = argValue('--limit');
  const limit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;

  if (!isIgdbConfigured()) {
    console.error(
      'IGDB_CLIENT_ID / IGDB_CLIENT_SECRET are not set. Add them to .env and try again.',
    );
    process.exitCode = 1;
    return;
  }
  if (limit !== undefined && (!Number.isFinite(limit) || limit <= 0)) {
    console.error('--limit must be a positive integer.');
    process.exitCode = 1;
    return;
  }

  const grouped = await prisma.platinum.groupBy({
    by: ['gameName', 'platform'],
    where: { igdbId: null },
    _count: { _all: true },
    orderBy: [{ gameName: 'asc' }, { platform: 'asc' }],
  });

  if (grouped.length === 0) {
    console.log('Nothing to backfill: every platinum already has an igdbId.');
    return;
  }

  // One entry per title, collecting the PlayStation platforms of its plates so
  // duplicate IGDB names can be disambiguated (e.g. Hades 1995 PC vs 2020 PS4).
  const titles = new Map<
    string,
    { gameName: string; plates: number; platforms: Set<string> }
  >();
  for (const row of grouped) {
    const entry = titles.get(row.gameName) ?? {
      gameName: row.gameName,
      plates: 0,
      platforms: new Set<string>(),
    };
    entry.plates += row._count._all;
    entry.platforms.add(row.platform);
    titles.set(row.gameName, entry);
  }
  const rows = [...titles.values()];

  const pending = limit ? rows.slice(0, limit) : rows;
  console.log(
    `${dryRun ? '[dry-run] ' : ''}Checking ${pending.length} of ${rows.length} distinct titles…`,
  );

  let matched = 0;
  let ambiguous = 0;
  let unmatched = 0;
  let failed = 0;
  let platesLinked = 0;

  for (const row of pending) {
    const search = await searchIgdbGamesWithStatus(row.gameName);
    if (!search.ok) {
      failed += 1;
      console.log(`  ! ${row.gameName} (${row.plates} plates) — IGDB unavailable`);
      await sleep(DELAY_MS);
      continue;
    }

    const { match, exactCount } = pickIgdbMatch(
      row.gameName,
      search.results,
      [...row.platforms],
    );
    if (!match) {
      if (exactCount > 1) {
        ambiguous += 1;
        console.log(
          `  ? ${row.gameName} (${row.plates} plates) — ${exactCount} IGDB base matches, skipped`,
        );
      } else {
        unmatched += 1;
        console.log(
          `  ? ${row.gameName} (${row.plates} plates) — no exact IGDB match`,
        );
      }
      await sleep(DELAY_MS);
      continue;
    }

    matched += 1;
    console.log(
      `  ✓ ${row.gameName} → ${match.name} [${match.id}] (/games/${match.slug}) (${row.plates} plates)`,
    );

    if (!dryRun) {
      const updated = await prisma.platinum.updateMany({
        where: { gameName: row.gameName, igdbId: null },
        data: { igdbId: match.id },
      });
      platesLinked += updated.count;
      // Cache slug/cover/backdrop locally so the game page renders at once.
      await getIgdbGameById(match.id);
    }
    await sleep(DELAY_MS);
  }

  console.log(
    `${dryRun ? '[dry-run] ' : ''}Done: ${matched} matched (${platesLinked} plates linked), ${ambiguous} ambiguous, ${unmatched} unmatched, ${failed} failed.`,
  );
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
