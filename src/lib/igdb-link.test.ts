import { afterEach, describe, expect, it, vi } from 'vitest';
import { findIgdbMatchForTitle } from '@/lib/igdb-link';

const isIgdbConfiguredMock = vi.hoisted(() => vi.fn());
const searchIgdbGamesWithStatusMock = vi.hoisted(() => vi.fn());
const getIgdbGameByIdMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/igdb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/igdb')>();
  return {
    ...actual,
    isIgdbConfigured: isIgdbConfiguredMock,
    searchIgdbGamesWithStatus: searchIgdbGamesWithStatusMock,
  };
});

vi.mock('@/lib/igdb-games', () => ({
  getIgdbGameById: getIgdbGameByIdMock,
}));

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    id: 1020,
    name: 'Grand Theft Auto V',
    slug: 'grand-theft-auto-v',
    released: '2014-11-18',
    backgroundImage: null,
    platforms: ['PlayStation 5'],
    ...overrides,
  };
}

describe('findIgdbMatchForTitle', () => {
  afterEach(() => {
    isIgdbConfiguredMock.mockReset();
    searchIgdbGamesWithStatusMock.mockReset();
    getIgdbGameByIdMock.mockReset();
    vi.restoreAllMocks();
  });

  it('returns the linked id and caches metadata for an exact match', async () => {
    isIgdbConfiguredMock.mockReturnValue(true);
    searchIgdbGamesWithStatusMock.mockResolvedValue({
      ok: true,
      results: [candidate()],
    });
    getIgdbGameByIdMock.mockResolvedValue({ id: 1020 });

    await expect(
      findIgdbMatchForTitle('Grand Theft Auto V', ['PS5']),
    ).resolves.toBe(1020);
    expect(getIgdbGameByIdMock).toHaveBeenCalledWith(1020);
  });

  it('returns null when IGDB is not configured', async () => {
    isIgdbConfiguredMock.mockReturnValue(false);

    await expect(findIgdbMatchForTitle('Astro Bot')).resolves.toBeNull();
    expect(searchIgdbGamesWithStatusMock).not.toHaveBeenCalled();
  });

  it('returns null when the search is unavailable', async () => {
    isIgdbConfiguredMock.mockReturnValue(true);
    searchIgdbGamesWithStatusMock.mockResolvedValue({ ok: false, results: [] });

    await expect(findIgdbMatchForTitle('Astro Bot')).resolves.toBeNull();
    expect(getIgdbGameByIdMock).not.toHaveBeenCalled();
  });

  it('returns null for unknown or ambiguous titles', async () => {
    isIgdbConfiguredMock.mockReturnValue(true);
    searchIgdbGamesWithStatusMock.mockResolvedValue({
      ok: true,
      results: [candidate({ name: 'Some Other Game' })],
    });

    await expect(findIgdbMatchForTitle('Unknown Game')).resolves.toBeNull();
    expect(getIgdbGameByIdMock).not.toHaveBeenCalled();
  });

  it('returns null when the metadata row cannot be cached', async () => {
    isIgdbConfiguredMock.mockReturnValue(true);
    searchIgdbGamesWithStatusMock.mockResolvedValue({
      ok: true,
      results: [candidate()],
    });
    getIgdbGameByIdMock.mockResolvedValue(null);

    await expect(
      findIgdbMatchForTitle('Grand Theft Auto V', ['PS5']),
    ).resolves.toBeNull();
  });

  it('never throws on unexpected failures', async () => {
    isIgdbConfiguredMock.mockReturnValue(true);
    searchIgdbGamesWithStatusMock.mockRejectedValue(new Error('boom'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(findIgdbMatchForTitle('Astro Bot')).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
  });
});
