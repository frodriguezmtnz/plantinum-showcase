import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  autoLinkUnlinkedGameGroup,
  getOrphanUnlinkedGameGroups,
  linkGameGroupToIgdb,
  linkPendingUnlinkedGames,
  pickOrphanUnlinkedGroups,
  type UnlinkedGameGroup,
} from '@/lib/igdb-unlinked';

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  updateMany: vi.fn(),
  findMany: vi.fn(),
  findIgdbMatchForTitle: vi.fn(),
  revalidateGameIndex: vi.fn(),
  getIgdbGameById: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: mocks.queryRaw,
    platinum: { updateMany: mocks.updateMany, findMany: mocks.findMany },
  },
}));

vi.mock('@/lib/game-cache', () => ({
  revalidateGameIndex: mocks.revalidateGameIndex,
}));

vi.mock('@/lib/igdb-link', () => ({
  findIgdbMatchForTitle: mocks.findIgdbMatchForTitle,
}));

vi.mock('@/lib/igdb-games', () => ({
  getIgdbGameById: mocks.getIgdbGameById,
}));

function group(gameName: string, overrides: Partial<UnlinkedGameGroup> = {}): UnlinkedGameGroup {
  return {
    gameName,
    plateCount: 1,
    platforms: ['PS5'],
    latestAt: new Date('2027-01-10T12:00:00.000Z'),
    ...overrides,
  };
}

describe('pickOrphanUnlinkedGroups', () => {
  it('drops groups whose title already merges into a linked game by name', () => {
    const groups = [group('Ghost of Tsushima'), group('Astro Bot'), group('  New Game  '), group('   ')];
    const result = pickOrphanUnlinkedGroups(groups, [' astro bot ', 'resident evil requiem']);
    expect(result.map((item) => item.gameName)).toEqual(['Ghost of Tsushima', '  New Game  ']);
  });
});

describe('getOrphanUnlinkedGameGroups', () => {
  beforeEach(() => {
    mocks.queryRaw.mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps raw rows and filters out names already linked', async () => {
    mocks.queryRaw
      .mockResolvedValueOnce([
        { gameName: 'Astro Bot', plateCount: 1, platforms: ['PS5'], latestAt: '2027-01-03T12:00:00.000Z' },
        { gameName: 'Ghost of Tsushima', plateCount: 2, platforms: ['PS4', 'PS5'], latestAt: new Date('2027-01-05T12:00:00.000Z') },
      ])
      .mockResolvedValueOnce([{ name: 'astro bot' }]);

    const result = await getOrphanUnlinkedGameGroups();

    expect(result).toHaveLength(1);
    expect(result[0]!.gameName).toBe('Ghost of Tsushima');
    expect(result[0]!.plateCount).toBe(2);
    expect(result[0]!.platforms).toEqual(['PS4', 'PS5']);
    expect(result[0]!.latestAt).toBeInstanceOf(Date);
  });
});

describe('linkGameGroupToIgdb', () => {
  beforeEach(() => {
    mocks.getIgdbGameById.mockReset();
    mocks.updateMany.mockReset();
    mocks.revalidateGameIndex.mockReset();
  });

  it('rejects invalid ids without touching the database', async () => {
    const result = await linkGameGroupToIgdb('Ghost of Tsushima', 0);
    expect(result.ok).toBe(false);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('fails when the IGDB metadata cannot be cached', async () => {
    mocks.getIgdbGameById.mockResolvedValue(null);
    const result = await linkGameGroupToIgdb('Ghost of Tsushima', 75235);
    expect(result.ok).toBe(false);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('links every unlinked plate with that title and purges the index', async () => {
    mocks.getIgdbGameById.mockResolvedValue({ id: 75235 });
    mocks.updateMany.mockResolvedValue({ count: 3 });

    const result = await linkGameGroupToIgdb('  Ghost of Tsushima  ', 75235);

    expect(result).toEqual({ ok: true, linkedPlates: 3 });
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: {
        gameName: { equals: 'Ghost of Tsushima', mode: 'insensitive' },
        igdbId: null,
        gameId: null,
      },
      data: { igdbId: 75235 },
    });
    expect(mocks.revalidateGameIndex).toHaveBeenCalledTimes(1);
  });
});

describe('autoLinkUnlinkedGameGroup', () => {
  beforeEach(() => {
    mocks.findMany.mockReset();
    mocks.findIgdbMatchForTitle.mockReset();
    mocks.getIgdbGameById.mockReset();
    mocks.updateMany.mockReset();
    mocks.revalidateGameIndex.mockReset();
  });

  it('reports a friendly error when no exact match exists', async () => {
    mocks.findMany.mockResolvedValue([{ platform: 'PS4' }]);
    mocks.findIgdbMatchForTitle.mockResolvedValue(null);

    const result = await autoLinkUnlinkedGameGroup('Unknown Title');

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/No exact IGDB match/);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('links the group when the exact match resolves', async () => {
    mocks.findMany.mockResolvedValue([{ platform: 'PS4' }, { platform: 'PS5' }]);
    mocks.findIgdbMatchForTitle.mockResolvedValue(75235);
    mocks.getIgdbGameById.mockResolvedValue({ id: 75235 });
    mocks.updateMany.mockResolvedValue({ count: 2 });

    const result = await autoLinkUnlinkedGameGroup('Ghost of Tsushima');

    expect(mocks.findIgdbMatchForTitle).toHaveBeenCalledWith('Ghost of Tsushima', ['PS4', 'PS5']);
    expect(result).toEqual({ ok: true, linkedPlates: 2 });
  });
});

describe('linkPendingUnlinkedGames', () => {
  beforeEach(() => {
    mocks.queryRaw.mockReset();
    mocks.findIgdbMatchForTitle.mockReset();
    mocks.updateMany.mockReset();
    mocks.revalidateGameIndex.mockReset();
  });

  it('links matched orphans, counts unmatched ones and purges once', async () => {
    mocks.queryRaw
      .mockResolvedValueOnce([
        { gameName: 'Ghost of Tsushima', plateCount: 1, platforms: ['PS4'], latestAt: '2027-01-05T12:00:00.000Z' },
        { gameName: 'Unknown Title', plateCount: 1, platforms: ['PS5'], latestAt: '2027-01-04T12:00:00.000Z' },
      ])
      .mockResolvedValueOnce([]);
    mocks.findIgdbMatchForTitle
      .mockResolvedValueOnce(75235)
      .mockResolvedValueOnce(null);
    mocks.updateMany.mockResolvedValue({ count: 2 });

    const summary = await linkPendingUnlinkedGames({ delayMs: 0 });

    expect(summary).toEqual({
      checked: 2,
      linkedGroups: 1,
      platesLinked: 2,
      unmatched: 1,
    });
    expect(mocks.revalidateGameIndex).toHaveBeenCalledTimes(1);
  });

  it('does not purge the index when nothing changed', async () => {
    mocks.queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const summary = await linkPendingUnlinkedGames({ delayMs: 0 });

    expect(summary).toEqual({
      checked: 0,
      linkedGroups: 0,
      platesLinked: 0,
      unmatched: 0,
    });
    expect(mocks.revalidateGameIndex).not.toHaveBeenCalled();
  });
});
