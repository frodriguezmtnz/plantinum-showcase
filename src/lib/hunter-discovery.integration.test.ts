import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Postgres integration suite for hunter discovery (mutuals + suggestions).
 * Gated by TEST_DATABASE_URL like the other integration suites; rows use a
 * per-run stamp and are cleaned up in afterAll.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('hunter-discovery.ts — Postgres integration', () => {
  let discovery: typeof import('@/lib/hunter-discovery');
  let prisma: (typeof import('@/lib/prisma'))['prisma'];

  const stamp = Date.now();
  const u = {
    viewer: `it-disc-${stamp}-viewer`,
    mutual: `it-disc-${stamp}-mutual`,
    friendOfFriend: `it-disc-${stamp}-fof`,
    sharedGame: `it-disc-${stamp}-shared`,
    followsViewer: `it-disc-${stamp}-follows`,
    popular: `it-disc-${stamp}-popular`,
    hiddenShared: `it-disc-${stamp}-hidden`,
    empty: `it-disc-${stamp}-empty`,
  };
  const ids = Object.values(u);
  const baseGameId = 800_000_000 + (stamp % 100_000_000);
  const sharedGameName = `Shared Game ${stamp}`;

  const plate = (
    id: string,
    userId: string,
    gameId: number,
    gameName: string,
    votes: number,
    moderationStatus: 'PUBLISHED' | 'HIDDEN' = 'PUBLISHED',
  ) => ({
    id,
    userId,
    gameId,
    gameName,
    platform: 'PS5',
    hash: `hash-${id}`,
    imageUrl: `https://example.test/${id}.avif`,
    imageHint: 'test',
    width: 1600,
    height: 900,
    votes,
    monthlyVotes: 0,
    monthlyVotesMonth: null,
    platinumDate: new Date('2026-01-01'),
    moderationStatus,
  });

  const at = (seconds: number) => new Date(Date.UTC(2026, 0, 2, 0, 0, seconds));

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    discovery = await import('@/lib/hunter-discovery');
    prisma = (await import('@/lib/prisma')).prisma;

    await prisma.user.createMany({
      data: [
        { id: u.viewer, email: `it-disc-viewer-${stamp}@test.local`, username: `it_disc_viewer_${stamp}` },
        { id: u.mutual, email: `it-disc-mutual-${stamp}@test.local`, username: `it_disc_mutual_${stamp}` },
        { id: u.friendOfFriend, email: `it-disc-fof-${stamp}@test.local`, username: `it_disc_fof_${stamp}` },
        { id: u.sharedGame, email: `it-disc-shared-${stamp}@test.local`, username: `it_disc_shared_${stamp}` },
        { id: u.followsViewer, email: `it-disc-follows-${stamp}@test.local`, username: `it_disc_follows_${stamp}` },
        { id: u.popular, email: `it-disc-popular-${stamp}@test.local`, username: `it_disc_popular_${stamp}` },
        { id: u.hiddenShared, email: `it-disc-hidden-${stamp}@test.local`, username: `it_disc_hidden_${stamp}` },
        { id: u.empty, email: `it-disc-empty-${stamp}@test.local`, username: `it_disc_empty_${stamp}` },
      ],
    });

    await prisma.follow.createMany({
      data: [
        // Viewer <-> mutual.
        { followerId: u.mutual, followingId: u.viewer, createdAt: at(1) },
        { followerId: u.viewer, followingId: u.mutual, createdAt: at(2) },
        // A hunter the viewer follows (the mutual) also follows this candidate.
        { followerId: u.mutual, followingId: u.friendOfFriend, createdAt: at(3) },
        // Follows you, not followed back.
        { followerId: u.followsViewer, followingId: u.viewer, createdAt: at(5) },
      ],
    });

    await prisma.platinum.createMany({
      data: [
        plate(`it-disc-${stamp}-viewer-game`, u.viewer, baseGameId, sharedGameName, 5),
        plate(`it-disc-${stamp}-shared-game`, u.sharedGame, baseGameId, sharedGameName, 1),
        plate(`it-disc-${stamp}-hidden-game`, u.hiddenShared, baseGameId, sharedGameName, 500, 'HIDDEN'),
        plate(`it-disc-${stamp}-popular-game`, u.popular, baseGameId + 1, `Popular Game ${stamp}`, 100),
        plate(`it-disc-${stamp}-empty-game`, u.empty, baseGameId + 2, `Other Game ${stamp}`, 0),
      ],
    });
  });

  afterAll(async () => {
    await prisma.platinum.deleteMany({ where: { userId: { in: ids } } });
    await prisma.follow.deleteMany({
      where: {
        OR: [
          { followerId: { in: ids } },
          { followingId: { in: ids } },
        ],
      },
    });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it('lists only two-way follows as mutuals', async () => {
    const mutuals = await discovery.getMutualHunters(u.viewer);
    expect(mutuals.map((hunter) => hunter.id)).toEqual([u.mutual]);

    const reversed = await discovery.getMutualHunters(u.mutual);
    expect(reversed.map((hunter) => hunter.id)).toEqual([u.viewer]);
  });

  it('suggests hunters by explicit signals, excluding followed and hidden plates', async () => {
    const suggestions = await discovery.getHunterSuggestions(u.viewer);
    expect(suggestions.map((hunter) => hunter.id)).toEqual([
      u.followsViewer,
      u.friendOfFriend,
      u.sharedGame,
      u.popular,
    ]);
    expect(suggestions[0]?.reason).toEqual({ kind: 'follows_you' });
    expect(suggestions[0]?.followsYou).toBe(true);
    expect(suggestions[1]?.reason).toEqual({
      kind: 'followed_by',
      usernames: [`it_disc_mutual_${stamp}`],
      total: 1,
    });
    expect(suggestions[2]?.reason).toEqual({
      kind: 'shared_games',
      games: [sharedGameName],
      total: 1,
    });
    expect(suggestions[3]?.reason).toEqual({ kind: 'popular' });

    const suggestedIds = new Set(suggestions.map((hunter) => hunter.id));
    expect(suggestedIds.has(u.viewer)).toBe(false);
    expect(suggestedIds.has(u.mutual)).toBe(false);
    expect(suggestedIds.has(u.friendOfFriend)).toBe(false);
    expect(suggestedIds.has(u.hiddenShared)).toBe(false);
  });

  it('falls back to active hunters for a hunter with no signals', async () => {
    const suggestions = await discovery.getHunterSuggestions(u.empty, 10);
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0]?.reason).toEqual({ kind: 'popular' });
    expect(suggestions.map((hunter) => hunter.id)).not.toContain(u.empty);
  });
});
