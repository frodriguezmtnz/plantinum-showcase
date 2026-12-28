import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearIgdbCache,
  fetchIgdbGame,
  igdbBackdropUrl,
  igdbCoverUrl,
  igdbImageUrl,
  isIgdbConfigured,
  searchIgdbGamesWithStatus,
} from '@/lib/igdb';

const originalFetch = global.fetch;
const originalId = process.env.IGDB_CLIENT_ID;
const originalSecret = process.env.IGDB_CLIENT_SECRET;

function jsonResponse(payload: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => payload,
  } as Response;
}

const TOKEN = jsonResponse({ access_token: 'tok', expires_in: 3600 });

describe('igdb search', () => {
  beforeEach(() => {
    clearIgdbCache();
    process.env.IGDB_CLIENT_ID = 'cid';
    process.env.IGDB_CLIENT_SECRET = 'secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalId === undefined) delete process.env.IGDB_CLIENT_ID;
    else process.env.IGDB_CLIENT_ID = originalId;
    if (originalSecret === undefined) delete process.env.IGDB_CLIENT_SECRET;
    else process.env.IGDB_CLIENT_SECRET = originalSecret;
  });

  it('is disabled without credentials and never calls the network', async () => {
    delete process.env.IGDB_CLIENT_ID;
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(isIgdbConfigured()).toBe(false);
    await expect(searchIgdbGamesWithStatus('Hades')).resolves.toEqual({
      results: [],
      ok: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches a token, maps results and caches the query', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(TOKEN)
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 1029,
            name: 'Hades',
            slug: 'hades',
            first_release_date: 1600646400,
            cover: { image_id: 'co1abc' },
          },
          { id: 'bad', name: 'nope' },
        ]),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await searchIgdbGamesWithStatus('  Hades  ');
    expect(result.ok).toBe(true);
    expect(result.results).toEqual([
      {
        id: 1029,
        name: 'Hades',
        slug: 'hades',
        released: '2020-09-21',
        backgroundImage:
          'https://images.igdb.com/igdb/image/upload/t_cover_big/co1abc.jpg',
        platforms: [],
      },
    ]);

    const [, gamesInit] = fetchMock.mock.calls[1] ?? [];
    expect(gamesInit).toMatchObject({
      method: 'POST',
      headers: {
        'Client-ID': 'cid',
        Authorization: 'Bearer tok',
      },
    });
    expect(String(gamesInit?.body)).toContain('search "Hades"');
    expect(String(gamesInit?.body)).toContain('where version_parent = null;');

    // Token and query are cached: no further network calls.
    await searchIgdbGamesWithStatus('hades');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('filters version entries and retries without the filter when nothing comes back', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(TOKEN)
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 1020,
            name: 'Grand Theft Auto V',
            slug: 'grand-theft-auto-v',
            cover: { image_id: 'co1abc' },
          },
        ]),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await searchIgdbGamesWithStatus('Grand Theft Auto V');
    expect(result.ok).toBe(true);
    expect(result.results.map((game) => game.id)).toEqual([1020]);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const [, filteredInit] = fetchMock.mock.calls[1] ?? [];
    const [, unfilteredInit] = fetchMock.mock.calls[2] ?? [];
    expect(String(filteredInit?.body)).toContain('where version_parent = null;');
    expect(String(unfilteredInit?.body)).not.toContain('version_parent');
  });

  it('signals failures and opens the breaker after two consecutive errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(TOKEN)
      .mockResolvedValueOnce(jsonResponse({}, false, 500))
      .mockResolvedValueOnce(jsonResponse({}, false, 500));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(searchIgdbGamesWithStatus('Hades')).resolves.toEqual({
      results: [],
      ok: false,
    });
    await expect(searchIgdbGamesWithStatus('Hades')).resolves.toEqual({
      results: [],
      ok: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Breaker open: no network call even though the cache missed.
    await expect(searchIgdbGamesWithStatus('Hades')).resolves.toEqual({
      results: [],
      ok: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('refreshes an expired token once on a 401', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(TOKEN)
      .mockResolvedValueOnce(jsonResponse({}, false, 401))
      .mockResolvedValueOnce(jsonResponse({ access_token: 'tok2', expires_in: 3600 }))
      .mockResolvedValueOnce(jsonResponse([{ id: 1, name: 'Hades' }]));
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await searchIgdbGamesWithStatus('Hades');
    expect(result.ok).toBe(true);
    expect(result.results[0]?.name).toBe('Hades');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe('IGDB image URLs', () => {
  it('builds URLs only from valid image ids and sizes', () => {
    expect(igdbCoverUrl('co1abc')).toBe(
      'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co1abc.jpg',
    );
    expect(igdbBackdropUrl('ar2xyz')).toBe(
      'https://images.igdb.com/igdb/image/upload/t_1080p/ar2xyz.jpg',
    );
    expect(igdbImageUrl('co1abc', 't_cover_big')).toBe(
      'https://images.igdb.com/igdb/image/upload/t_cover_big/co1abc.jpg',
    );
  });

  it('rejects traversal, hosts, empty ids and unknown sizes', () => {
    expect(igdbImageUrl('../evil', 't_cover_big')).toBeNull();
    expect(igdbImageUrl('co1abc/../x', 't_cover_big')).toBeNull();
    expect(igdbImageUrl('https://evil.test/x', 't_cover_big')).toBeNull();
    expect(igdbImageUrl('', 't_cover_big')).toBeNull();
    expect(igdbImageUrl(null, 't_cover_big')).toBeNull();
    expect(igdbImageUrl('co1abc', '../t_cover_big')).toBeNull();
    expect(igdbImageUrl('co1abc', 't_cover_big/../../x')).toBeNull();
  });
});

describe('igdb game details', () => {
  beforeEach(() => {
    clearIgdbCache();
    process.env.IGDB_CLIENT_ID = 'cid';
    process.env.IGDB_CLIENT_SECRET = 'secret';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalId === undefined) delete process.env.IGDB_CLIENT_ID;
    else process.env.IGDB_CLIENT_ID = originalId;
    if (originalSecret === undefined) delete process.env.IGDB_CLIENT_SECRET;
    else process.env.IGDB_CLIENT_SECRET = originalSecret;
  });

  it('fetches a game by id with cover and falls back to the first screenshot', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(TOKEN)
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 1029,
            name: 'Hades',
            slug: 'hades',
            first_release_date: 1600646400,
            cover: { image_id: 'co1abc' },
            artworks: [],
            screenshots: [{ image_id: 'ss1abc' }, { image_id: 'ss2abc' }],
          },
        ]),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const details = await fetchIgdbGame({ id: 1029 });
    expect(details).toEqual({
      id: 1029,
      name: 'Hades',
      slug: 'hades',
      firstReleaseDate: '2020-09-21',
      coverImageId: 'co1abc',
      backdropImageId: 'ss1abc',
    });

    const [, gamesInit] = fetchMock.mock.calls[1] ?? [];
    expect(String(gamesInit?.body)).toContain('where id = 1029;');
    expect(String(gamesInit?.body)).toContain('artworks.image_id');
  });

  it('fetches a game by slug and prefers artwork as backdrop', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(TOKEN)
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 1029,
            name: 'Hades',
            slug: 'hades',
            cover: { image_id: 'co1abc' },
            artworks: [{ image_id: 'ar1abc' }],
            screenshots: [{ image_id: 'ss1abc' }],
          },
        ]),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    const details = await fetchIgdbGame({ slug: 'hades' });
    expect(details?.backdropImageId).toBe('ar1abc');
    expect(details?.firstReleaseDate).toBeNull();

    const [, gamesInit] = fetchMock.mock.calls[1] ?? [];
    expect(String(gamesInit?.body)).toContain('where slug = "hades";');
  });

  it('never calls the network for an invalid slug or without credentials', async () => {
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    expect(await fetchIgdbGame({ slug: 'Not A Slug' })).toBeNull();
    expect(await fetchIgdbGame({ id: 0 })).toBeNull();

    delete process.env.IGDB_CLIENT_ID;
    expect(await fetchIgdbGame({ id: 1029 })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns null on upstream failure and opens the shared breaker', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(TOKEN)
      .mockResolvedValueOnce(jsonResponse({}, false, 500))
      .mockResolvedValueOnce(jsonResponse({}, false, 500));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(fetchIgdbGame({ id: 1 })).resolves.toBeNull();
    await expect(fetchIgdbGame({ id: 2 })).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await expect(fetchIgdbGame({ id: 3 })).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
