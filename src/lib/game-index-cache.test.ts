import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  unstableCache: vi.fn(),
  computeGameIndexEntries: vi.fn(),
}));

vi.mock('next/cache', () => ({
  unstable_cache: mocks.unstableCache,
}));

vi.mock('@/lib/game-index', () => ({
  computeGameIndexEntries: mocks.computeGameIndexEntries,
}));

describe('game-index-cache', () => {
  it('caches with the games tag and TTL and rehydrates latestAt', async () => {
    const stable = (fn: () => Promise<unknown>) => fn;
    mocks.unstableCache.mockImplementation(stable);
    mocks.computeGameIndexEntries.mockResolvedValue([
      {
        gameId: 1,
        name: 'Bloodborne',
        plateCount: 2,
        hunterCount: 1,
        totalVotes: 5,
        platforms: [{ platform: 'PS4', count: 2 }],
        latestAt: new Date('2026-02-10T00:00:00.000Z'),
        cover: null,
        searchTerms: ['bloodborne'],
      },
    ]);

    const { loadCachedGameIndexEntries, GAME_INDEX_CACHE_SECONDS } =
      await import('@/lib/game-index-cache');

    const entries = await loadCachedGameIndexEntries();

    expect(mocks.unstableCache).toHaveBeenCalledWith(
      expect.any(Function),
      ['game-index-entries-v2'],
      { tags: ['game-index'], revalidate: GAME_INDEX_CACHE_SECONDS },
    );
    expect(entries[0]!.latestAt).toBeInstanceOf(Date);
    expect(entries[0]!.latestAt.toISOString()).toBe(
      '2026-02-10T00:00:00.000Z',
    );
  });
});
