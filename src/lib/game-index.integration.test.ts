import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Postgres integration suite for the games index. Gated by TEST_DATABASE_URL
 * like the other integration suites; rows use a per-run stamp and are cleaned
 * up in afterAll.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('game-index.ts — Postgres integration', () => {
  let gameIndex: typeof import('@/lib/game-index');
  let prisma: (typeof import('@/lib/prisma'))['prisma'];

  const stamp = Date.now();
  const users = {
    alice: `it-games-index-${stamp}-alice`,
    bob: `it-games-index-${stamp}-bob`,
  };
  const userIds = Object.values(users);

  const gameId = 1_900_000_000 - (stamp % 800_000_000);
  const secondGameId = gameId - 1;
  const hiddenOnlyGameId = gameId - 2;
  const rawgDupId = gameId - 3;

  const igdbGameId = 1_200_000_000 - (stamp % 200_000_000);
  const igdbSlug = `it-gi-igdb-${stamp}`;
  const igdbName = `IGDB Index IT ${stamp}`;

  const p = {
    a: `it-gi-${stamp}-plate-a`,
    b: `it-gi-${stamp}-plate-b`,
    c: `it-gi-${stamp}-plate-c`,
    spoiler: `it-gi-${stamp}-plate-spoiler`,
    second: `it-gi-${stamp}-plate-second`,
    unlinked: `it-gi-${stamp}-plate-unlinked`,
    hidden: `it-gi-${stamp}-plate-hidden`,
    hiddenOnly: `it-gi-${stamp}-plate-hidden-only`,
    igdbOnly: `it-gi-${stamp}-plate-igdb-only`,
    igdbBoth: `it-gi-${stamp}-plate-igdb-both`,
    igdbUnlinked: `it-gi-${stamp}-plate-igdb-unlinked`,
  };
  const allPlateIds = Object.values(p);

  const name = `Game Index IT ${stamp}`;
  const secondName = `Second Game Index IT ${stamp}`;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    gameIndex = await import('@/lib/game-index');
    prisma = (await import('@/lib/prisma')).prisma;

    await prisma.user.createMany({
      data: [
        {
          id: users.alice,
          email: `it-gi-alice-${stamp}@test.local`,
          username: `it_gi_alice_${stamp}`,
        },
        {
          id: users.bob,
          email: `it-gi-bob-${stamp}@test.local`,
          username: `it_gi_bob_${stamp}`,
        },
      ],
    });

    const plate = (options: {
      id: string;
      userId: string;
      gameId: number | null;
      igdbId?: number | null;
      gameName: string;
      platform: string;
      votes: number;
      createdAt: string;
      platinumDate: string;
      moderationStatus?: 'PUBLISHED' | 'HIDDEN' | 'UNDER_REVIEW';
      isSpoiler?: boolean;
    }) => ({
      id: options.id,
      userId: options.userId,
      gameId: options.gameId,
      igdbId: options.igdbId ?? null,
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
      isSpoiler: options.isSpoiler ?? false,
    });

    await prisma.platinum.createMany({
      data: [
        plate({
          id: p.a,
          userId: users.alice,
          gameId,
          gameName: name,
          platform: 'PS5',
          votes: 5,
          createdAt: '2026-01-10T00:00:00.000Z',
          platinumDate: '2026-01-10',
        }),
        plate({
          id: p.b,
          userId: users.bob,
          gameId,
          gameName: name.toLowerCase(),
          platform: 'PS4',
          votes: 9,
          createdAt: '2026-02-10T00:00:00.000Z',
          platinumDate: '2026-02-10',
        }),
        plate({
          id: p.c,
          userId: users.alice,
          gameId: null,
          gameName: name.toUpperCase(),
          platform: 'PS5',
          votes: 2,
          createdAt: '2026-03-10T00:00:00.000Z',
          platinumDate: '2026-03-10',
        }),
        // Highest-voted plate is a spoiler: the card cover must skip it.
        plate({
          id: p.spoiler,
          userId: users.bob,
          gameId,
          gameName: name,
          platform: 'PS5',
          votes: 100,
          createdAt: '2026-04-10T00:00:00.000Z',
          platinumDate: '2026-04-10',
          isSpoiler: true,
        }),
        plate({
          id: p.second,
          userId: users.alice,
          gameId: secondGameId,
          gameName: secondName,
          platform: 'PS3',
          votes: 1,
          createdAt: '2026-05-10T00:00:00.000Z',
          platinumDate: '2026-05-10',
        }),
        // Unlinked plate with a different name cannot form its own game page.
        plate({
          id: p.unlinked,
          userId: users.alice,
          gameId: null,
          gameName: `Unlinked Game Index IT ${stamp}`,
          platform: 'PS5',
          votes: 50,
          createdAt: '2026-06-10T00:00:00.000Z',
          platinumDate: '2026-06-10',
        }),
        plate({
          id: p.hidden,
          userId: users.alice,
          gameId,
          gameName: name,
          platform: 'PS5',
          votes: 500,
          createdAt: '2026-07-10T00:00:00.000Z',
          platinumDate: '2026-07-10',
          moderationStatus: 'HIDDEN',
        }),
        plate({
          id: p.hiddenOnly,
          userId: users.alice,
          gameId: hiddenOnlyGameId,
          gameName: `Hidden Only Game Index IT ${stamp}`,
          platform: 'PS4',
          votes: 10,
          createdAt: '2026-08-10T00:00:00.000Z',
          platinumDate: '2026-08-10',
          moderationStatus: 'UNDER_REVIEW',
        }),
        plate({
          id: p.igdbOnly,
          userId: users.alice,
          gameId: null,
          igdbId: igdbGameId,
          gameName: igdbName,
          platform: 'PS5',
          votes: 11,
          createdAt: '2026-09-10T00:00:00.000Z',
          platinumDate: '2026-09-10',
        }),
        // Both ids: IGDB wins, the RAWG id must not appear as its own game.
        plate({
          id: p.igdbBoth,
          userId: users.bob,
          gameId: rawgDupId,
          igdbId: igdbGameId,
          gameName: igdbName,
          platform: 'PS4',
          votes: 5,
          createdAt: '2026-10-10T00:00:00.000Z',
          platinumDate: '2026-10-10',
        }),
        plate({
          id: p.igdbUnlinked,
          userId: users.bob,
          gameId: null,
          igdbId: null,
          gameName: igdbName.toLowerCase(),
          platform: 'PS5',
          votes: 4,
          createdAt: '2026-11-10T00:00:00.000Z',
          platinumDate: '2026-11-10',
        }),
      ],
    });

    await prisma.igdbGame.create({
      data: {
        id: igdbGameId,
        slug: igdbSlug,
        name: igdbName,
        coverImageId: 'co1abc',
        backdropImageId: 'ar1abc',
      },
    });
  });

  afterAll(async () => {
    await prisma.platinum.deleteMany({ where: { id: { in: allPlateIds } } });
    await prisma.igdbGame.deleteMany({ where: { id: igdbGameId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('aggregates published plates with the exact-name fallback and own cover', async () => {
    const result = await gameIndex.getGameIndex({
      q: `${name} `,
      platform: 'all',
      sort: 'plates',
      page: 1,
    });
    const entry = result.items.find((item) => item.gameId === gameId);
    expect(entry).toBeDefined();
    expect(entry!.name).toBe(name);
    expect(entry!.plateCount).toBe(4);
    expect(entry!.hunterCount).toBe(2);
    expect(entry!.totalVotes).toBe(116);
    expect(entry!.platforms).toEqual([
      { platform: 'PS5', count: 3 },
      { platform: 'PS4', count: 1 },
    ]);
    expect(entry!.latestAt.toISOString()).toBe('2026-04-10T00:00:00.000Z');
    // Spoiler plate (100 votes) is skipped for the card cover.
    expect(entry!.cover?.id).toBe(p.b);
  });

  it('excludes hidden plates, hidden-only games and unlinked-only games', async () => {
    const all = await gameIndex.getGameIndex({
      q: '',
      platform: 'all',
      sort: 'votes',
      page: 1,
    });
    expect(all.items.some((item) => item.gameId === hiddenOnlyGameId)).toBe(
      false,
    );
    const ids = new Set(all.items.map((item) => item.gameId));
    expect(ids.has(gameId)).toBe(true);
    expect(ids.has(secondGameId)).toBe(true);
  });

  it('groups IGDB games by igdbId with cached slug/cover, merging unlinked plates by name', async () => {
    const result = await gameIndex.getGameIndex({
      q: igdbName,
      platform: 'all',
      sort: 'plates',
      page: 1,
    });
    expect(result.items).toHaveLength(1);
    const entry = result.items[0]!;
    expect(entry.ref).toEqual({ source: 'igdb', slug: igdbSlug });
    expect(entry.igdbId).toBe(igdbGameId);
    expect(entry.gameId).toBeNull();
    expect(entry.name).toBe(igdbName);
    expect(entry.igdbCoverUrl).toBe(
      'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co1abc.jpg',
    );
    expect(entry.igdbBackdropUrl).toBe(
      'https://images.igdb.com/igdb/image/upload/t_1080p/ar1abc.jpg',
    );
    expect(entry.plateCount).toBe(3);
    expect(entry.totalVotes).toBe(20);

    const all = await gameIndex.getGameIndex({
      q: '',
      platform: 'all',
      sort: 'votes',
      page: 1,
    });
    expect(all.items.some((item) => item.gameId === rawgDupId)).toBe(false);
  });

  it('filters by platform and sorts results', async () => {
    const ps3 = await gameIndex.getGameIndex({
      q: '',
      platform: 'PS3',
      sort: 'votes',
      page: 1,
    });
    expect(ps3.items.map((item) => item.gameId)).toContain(secondGameId);
    expect(ps3.items.every((item) =>
      item.platforms.some((platform) => platform.platform === 'PS3'),
    )).toBe(true);

    const byVotes = await gameIndex.getGameIndex({
      q: 'game index it',
      platform: 'all',
      sort: 'votes',
      page: 1,
    });
    const mainIndex = byVotes.items.findIndex((item) => item.gameId === gameId);
    const secondIndex = byVotes.items.findIndex(
      (item) => item.gameId === secondGameId,
    );
    expect(mainIndex).toBeGreaterThanOrEqual(0);
    expect(secondIndex).toBeGreaterThan(mainIndex);
  });
});
