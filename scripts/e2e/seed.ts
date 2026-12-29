import "dotenv/config";
import bcrypt from "bcrypt";
import { prisma } from "../../src/lib/prisma";

/**
 * Idempotent fixture for the E2E suite.
 *
 * Creates (or refreshes) the test account and 14 published plates: 13 gallery
 * plates plus one spoiler. Uses a local asset so CI needs no external image host.
 *
 *   E2E_EMAIL=... E2E_PASSWORD=... pnpm tsx scripts/e2e/seed.ts
 */

const email = process.env.E2E_EMAIL ?? "e2e@platinum-showcase.test";
const password = process.env.E2E_PASSWORD ?? "PwTest12345!";
const username = process.env.E2E_USERNAME ?? "e2e-runner";

// A second hunter owns the only plate the fixture account may vote on; the
// vote specs need a target that is neither the voter nor their own upload.
const neighborEmail = process.env.E2E_NEIGHBOR_EMAIL ?? "e2e-neighbor@platinum-showcase.test";
const neighborUsername = process.env.E2E_NEIGHBOR_USERNAME ?? "e2e-neighbor";

// Dedicated account for the 2FA specs. Kept separate from `email` so enabling
// two-factor does not affect the shared login used by the rest of the suite.
const twoFactorEmail = process.env.E2E_2FA_EMAIL ?? "e2e-2fa@platinum-showcase.test";
const twoFactorUsername = process.env.E2E_2FA_USERNAME ?? "e2e-2fa";
const twoFactorPassword = process.env.E2E_2FA_PASSWORD ?? password;

// Dedicated owner for the /games index fixture. Kept away from e2e-runner so
// the profile specs keep asserting their exact 14-plate shelf.
const gamesEmail = process.env.E2E_GAMES_EMAIL ?? "e2e-games@platinum-showcase.test";
const gamesUsername = process.env.E2E_GAMES_USERNAME ?? "e2e-games";
const GAMES_FIXTURE_COUNT = 26;

async function main() {
  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.upsert({
    where: { email },
    update: { name: username, username, passwordHash, emailVerified: new Date() },
    create: { email, name: username, username, passwordHash, emailVerified: new Date() },
    select: { id: true },
  });

  // Keep the fixture deterministic when the script runs more than once.
  await prisma.platinum.deleteMany({ where: { userId: user.id } });

  // Backdate createdAt so the gallery volume does not burn this month's upload
  // quota: /upload must still show its quota line (not the blocked banner) so
  // the wording can be asserted. Gallery order comes from platinumDate, not this.
  const seededAt = new Date();
  seededAt.setDate(seededAt.getDate() - 60);

  const base = {
    userId: user.id,
    platform: "PS5",
    platinumDate: new Date(),
    createdAt: seededAt,
    imageUrl: "/apple-icon.png",
    imageHint: "e2e fixture",
    width: 1024,
    height: 1024,
    watermarked: false,
    moderationStatus: "PUBLISHED" as const,
  };

  await prisma.platinum.createMany({
    data: [
      // Enough platinums to exercise the profile infinite gallery (8 per page).
      ...Array.from({ length: 13 }, (_, index) => ({
        ...base,
        hash: `e2e-gallery-${index + 1}`,
        gameName: `E2E Plate ${String(index + 1).padStart(2, "0")}`,
        isSpoiler: false,
        votes: 13 - index,
      })),
      { ...base, hash: "e2e-spoiler-plate", gameName: "E2E Spoiler Plate", platform: "PS4", isSpoiler: true },
    ],
  });

  // The vote target lives with a different owner so the fixture account can
  // like it (self-votes are blocked) and the undo path can be exercised.
  const neighbor = await prisma.user.upsert({
    where: { email: neighborEmail },
    update: { name: neighborUsername, username: neighborUsername, emailVerified: new Date() },
    create: {
      email: neighborEmail,
      name: neighborUsername,
      username: neighborUsername,
      passwordHash,
      emailVerified: new Date(),
    },
    select: { id: true },
  });

  await prisma.platinum.deleteMany({ where: { userId: neighbor.id } });
  await prisma.platinum.create({
    data: {
      ...base,
      userId: neighbor.id,
      hash: "e2e-vote-target",
      gameName: "E2E Vote Target",
      platform: "PS5",
      isSpoiler: false,
      votes: 0,
    },
  });

  // 26 linked games: enough to cross the 24-per-page boundary of /games.
  const gamesUser = await prisma.user.upsert({
    where: { email: gamesEmail },
    update: { name: gamesUsername, username: gamesUsername, passwordHash, emailVerified: new Date() },
    create: {
      email: gamesEmail,
      name: gamesUsername,
      username: gamesUsername,
      passwordHash,
      emailVerified: new Date(),
    },
    select: { id: true },
  });
  await prisma.platinum.deleteMany({ where: { userId: gamesUser.id } });
  await prisma.platinum.createMany({
    data: Array.from({ length: GAMES_FIXTURE_COUNT }, (_, index) => ({
      ...base,
      userId: gamesUser.id,
      hash: `e2e-game-${index + 1}`,
      gameName: `E2E Game ${String(index + 1).padStart(2, "0")}`,
      gameId: 900001 + index,
      isSpoiler: false,
      votes: 0,
    })),
  });

  await prisma.notification.deleteMany({ where: { userId: user.id } });
  await prisma.notification.create({
    data: {
      userId: user.id,
      kind: "NEW_FOLLOWER",
      title: "E2E Follower started following you",
      body: "Open their profile to see their platinum shelf.",
      linkUrl: "/u/e2e-runner",
    },
  });

  // Reset the 2FA fixture on every run so a failed spec never leaves the
  // account protected and breaks the next suite run.
  const twoFactorUser = await prisma.user.upsert({
    where: { email: twoFactorEmail },
    update: {
      name: twoFactorUsername,
      username: twoFactorUsername,
      passwordHash: await bcrypt.hash(twoFactorPassword, 10),
      emailVerified: new Date(),
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorEnabledAt: null,
      lastUsedTotpTimestep: null,
    },
    create: {
      email: twoFactorEmail,
      name: twoFactorUsername,
      username: twoFactorUsername,
      passwordHash: await bcrypt.hash(twoFactorPassword, 10),
      emailVerified: new Date(),
    },
    select: { id: true },
  });
  await prisma.twoFactorRecoveryCode.deleteMany({
    where: { userId: twoFactorUser.id },
  });

  console.log(
    `Seeded ${email} with 14 platinums and one unread notification, plus the ${neighborUsername} vote target, the ${twoFactorUsername} 2FA account and ${GAMES_FIXTURE_COUNT} linked games for ${gamesUsername}.`,
  );
}

main().finally(() => prisma.$disconnect());
