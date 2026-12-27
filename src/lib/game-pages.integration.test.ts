import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCurrentPeriod } from '@/lib/period';

/**
 * Postgres integration suite for the game pages data layer. Gated by
 * TEST_DATABASE_URL like the other integration suites; rows use a per-run
 * stamp and are cleaned up in afterAll.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('game-pages.ts — Postgres integration', () => {
  let gamePages: typeof import('@/lib/game-pages');
  let prisma: (typeof import('@/lib/prisma'))['prisma'];

  const stamp = Date.now();
  const u = {
    alice: `it-game-${stamp}-alice`,
    bob: `it-game-${stamp}-bob`,
    carol: `it-game-${stamp}-carol`,
  };
  const userIds = Object.values(u);

  // Unique game ids well inside the page's accepted range.
  const gameId = 2_000_000_000 - (stamp % 900_000_000);
  const otherGameId = gameId - 1;
  const hiddenOnlyGameId = gameId - 2;
  const unknownGameId = gameId - 5;

  const name = `Game Page IT ${stamp}`;
  const lowerName = name.toLowerCase();
  const upperName = name.toUpperCase();

  const p = {
    a: `it-game-${stamp}-plate-a`, // alice, linked, 5 votes
    b: `it-game-${stamp}-plate-b`, // bob, linked, 12 votes (older)
    c: `it-game-${stamp}-plate-c`, // alice, linked (lowercase spelling), 12 votes (newer)
    d: `it-game-${stamp}-plate-d`, // carol, unlinked exact-name fallback, 3 votes
    other: `it-game-${stamp}-plate-other`, // bob, linked to another game with same title
    hidden: `it-game-${stamp}-plate-hidden`, // hidden plate for main game
    review: `it-game-${stamp}-plate-review`, // under-review plate for main game
    hiddenOnly: `it-game-${stamp}-plate-hidden-only`, // only plate of hiddenOnlyGameId
  };
  const allPlateIds = Object.values(p);
  const period = getCurrentPeriod();

  const platinum = (options: {
    id: string;
    userId: string;
    gameId: number | null;
    gameName: string;
    platform: string;
    votes: number;
    platinumDate: string;
    createdAt: string;
    moderationStatus?: 'PUBLISHED' | 'HIDDEN' | 'UNDER_REVIEW';
  }) => ({
    id: options.id,
    userId: options.userId,
    gameId: options.gameId,
    gameName: options.gameName,
    platform: options.platform,
    hash: `hash-${options.id}`,
    imageUrl: `https://example.test/${options.id}.avif`,
    imageHint: 'test',
    width: 1600,
    height: 900,
    votes: options.votes,
    monthlyVotes: 0,
    monthlyVotesMonth: null,
    platinumDate: new Date(options.platinumDate),
    createdAt: new Date(options.createdAt),
    moderationStatus: options.moderationStatus ?? 'PUBLISHED',
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    gamePages = await import('@/lib/game-pages');
    prisma = (await import('@/lib/prisma')).prisma;

    await prisma.user.createMany({
      data: [
        { id: u.alice, email: `it-game-alice-${stamp}@test.local`, username: `it_game_alice_${stamp}` },
        { id: u.bob, email: `it-game-bob-${stamp}@test.local`, username: `it_game_bob_${stamp}` },
        { id: u.carol, email: `it-game-carol-${stamp}@test.local`, username: `it_game_carol_${stamp}` },
      ],
    });

    await prisma.platinum.createMany({
      data: [
        platinum({
          id: p.a,
          userId: u.alice,
          gameId,
          gameName: name,
          platform: 'PS5',
          votes: 5,
          platinumDate: '2026-01-10',
          createdAt: '2026-01-10T00:00:00.000Z',
        }),
        platinum({
          id: p.b,
          userId: u.bob,
          gameId,
          gameName: name,
          platform: 'PS4',
          votes: 12,
          platinumDate: '2026-02-10',
          createdAt: '2026-02-10T00:00:00.000Z',
        }),
        platinum({
          id: p.c,
          userId: u.alice,
          gameId,
          gameName: lowerName,
          platform: 'PS5',
          votes: 12,
          platinumDate: '2026-03-10',
          createdAt: '2026-03-10T00:00:00.000Z',
        }),
        // Unlinked plate (typed by hand or pre-RAWG): joins by exact name.
        platinum({
          id: p.d,
          userId: u.carol,
          gameId: null,
          gameName: upperName,
          platform: 'PS5',
          votes: 3,
          platinumDate: '2026-04-10',
          createdAt: '2026-04-10T00:00:00.000Z',
        }),
        // Same title but linked to a different RAWG id: must stay out.
        platinum({
          id: p.other,
          userId: u.bob,
          gameId: otherGameId,
          gameName: name,
          platform: 'PS5',
          votes: 999,
          platinumDate: '2026-05-10',
          createdAt: '2026-05-10T00:00:00.000Z',
        }),
        platinum({
          id: p.hidden,
          userId: u.alice,
          gameId,
          gameName: name,
          platform: 'PS5',
          votes: 500,
          platinumDate: '2026-06-10',
          createdAt: '2026-06-10T00:00:00.000Z',
          moderationStatus: 'HIDDEN',
        }),
        platinum({
          id: p.review,
          userId: u.bob,
          gameId,
          gameName: name,
          platform: 'PS5',
          votes: 400,
          platinumDate: '2026-07-10',
          createdAt: '2026-07-10T00:00:00.000Z',
          moderationStatus: 'UNDER_REVIEW',
        }),
        platinum({
          id: p.hiddenOnly,
          userId: u.alice,
          gameId: hiddenOnlyGameId,
          gameName: `Hidden Only ${stamp}`,
          platform: 'PS5',
          votes: 10,
          platinumDate: '2026-01-01',
          createdAt: '2026-01-01T00:00:00.000Z',
          moderationStatus: 'HIDDEN',
        }),
      ],
    });

    await prisma.vote.create({
      data: { userId: u.carol, platinumId: p.a, period },
    });
  });

  afterAll(async () => {
    await prisma.vote.deleteMany({
      where: { platinumId: { in: allPlateIds } },
    });
    await prisma.platinum.deleteMany({ where: { id: { in: allPlateIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('returns null for unknown ids and games without published plates', async () => {
    expect(await gamePages.getGamePage(unknownGameId)).toBeNull();
    expect(await gamePages.getGamePage(hiddenOnlyGameId)).toBeNull();
  });

  it('aggregates only published plates, includes the exact-name fallback and excludes other game ids', async () => {
    const game = await gamePages.getGamePage(gameId);
    expect(game).not.toBeNull();
    expect(game!.gameId).toBe(gameId);
    expect(game!.name).toBe(name);
    expect(game!.plateCount).toBe(4);
    expect(game!.hunterCount).toBe(3);
    expect(game!.totalVotes).toBe(32);
    expect(game!.platforms).toEqual([
      { platform: 'PS5', count: 3 },
      { platform: 'PS4', count: 1 },
    ]);

    const visibleIds = new Set(
      game!.latestPlates.map((item) => item.platinum.id),
    );
    expect(visibleIds).toEqual(new Set([p.a, p.b, p.c, p.d]));
    expect(visibleIds.has(p.other)).toBe(false);
    expect(visibleIds.has(p.hidden)).toBe(false);
    expect(visibleIds.has(p.review)).toBe(false);
  });

  it('orders top plates by votes then date, and latest plates newest first', async () => {
    const game = await gamePages.getGamePage(gameId);
    expect(game!.topPlates.map((item) => item.platinum.id)).toEqual([
      p.c,
      p.b,
      p.a,
      p.d,
    ]);
    expect(game!.latestPlates.map((item) => item.platinum.id)).toEqual([
      p.d,
      p.c,
      p.b,
      p.a,
    ]);
  });

  it('ranks top hunters by summed votes with plate counts and resolved users', async () => {
    const game = await gamePages.getGamePage(gameId);
    expect(
      game!.topHunters.map((hunter) => ({
        userId: hunter.userId,
        votes: hunter.votes,
        plateCount: hunter.plateCount,
        username: hunter.user.username,
      })),
    ).toEqual([
      {
        userId: u.alice,
        votes: 17,
        plateCount: 2,
        username: `it_game_alice_${stamp}`,
      },
      {
        userId: u.bob,
        votes: 12,
        plateCount: 1,
        username: `it_game_bob_${stamp}`,
      },
      {
        userId: u.carol,
        votes: 3,
        plateCount: 1,
        username: `it_game_carol_${stamp}`,
      },
    ]);
  });

  it('summarises own-data activity, sharing dates and average votes', async () => {
    const game = await gamePages.getGamePage(
      gameId,
      undefined,
      new Date('2026-06-15T12:00:00Z'),
    );
    expect(game!.averageVotes).toBe(8);
    expect(game!.firstSharedAt?.toISOString()).toBe('2026-01-10T00:00:00.000Z');
    expect(game!.latestSharedAt?.toISOString()).toBe('2026-04-10T00:00:00.000Z');

    const counts = Object.fromEntries(
      game!.activity.map((month) => [month.key, month.count]),
    );
    expect(game!.activity).toHaveLength(12);
    expect(game!.activity[0]!.key).toBe('2025-07');
    expect(game!.activity[game!.activity.length - 1]!.key).toBe('2026-06');
    expect(counts['2026-01']).toBe(1);
    expect(counts['2026-02']).toBe(1);
    expect(counts['2026-03']).toBe(1);
    expect(counts['2026-04']).toBe(1);
    expect(
      game!.activity.reduce((sum, month) => sum + month.count, 0),
    ).toBe(4);
  });

  it('lists other public games for the sidebar without the current one', async () => {
    const others = await gamePages.getOtherGames(gameId, 1000);
    const ids = others.map((entry) => entry.gameId);
    expect(ids).toContain(otherGameId);
    expect(ids).not.toContain(gameId);
    expect(ids).not.toContain(hiddenOnlyGameId);
  });

  it('attaches the viewer vote state for the current user', async () => {
    const asCarol = await gamePages.getGamePage(gameId, u.carol);
    const byId = new Map(
      asCarol!.latestPlates.map((item) => [item.platinum.id, item.platinum]),
    );
    expect(byId.get(p.a)?.hasVoted).toBe(true);
    expect(byId.get(p.b)?.hasVoted).toBe(false);

    const anonymous = await gamePages.getGamePage(gameId);
    expect(
      anonymous!.latestPlates.every((item) => item.platinum.hasVoted === false),
    ).toBe(true);
  });

  it('lists public game ids for the sitemap with the newest published plate date', async () => {
    const entries = await gamePages.getPublicGameIds();
    const main = entries.find((entry) => entry.gameId === gameId);
    expect(main).toBeDefined();
    expect(main!.lastModified?.toISOString()).toBe(
      '2026-03-10T00:00:00.000Z',
    );
    expect(entries.some((entry) => entry.gameId === otherGameId)).toBe(true);
    expect(entries.some((entry) => entry.gameId === hiddenOnlyGameId)).toBe(
      false,
    );
  });
});
