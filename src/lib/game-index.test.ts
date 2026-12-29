import { describe, expect, it } from 'vitest';
import {
  buildGameIndex,
  buildGameIndexJsonLd,
  parseGameIndexParams,
  queryGameIndex,
  queryGameIndexCumulative,
  type GameIndexPlateRow,
} from '@/lib/game-index';

function plate(overrides: Partial<GameIndexPlateRow> = {}): GameIndexPlateRow {
  return {
    id: 'plate-1',
    gameId: 100,
    gameName: 'Bloodborne',
    platform: 'PS4',
    votes: 5,
    userId: 'user-1',
    title: null,
    imageUrl: '/api/images/platinums/abc.avif',
    width: 1600,
    height: 900,
    isSpoiler: false,
    createdAt: '2026-01-10T00:00:00.000Z',
    platinumDate: '2026-01-05',
    ...overrides,
  };
}

describe('parseGameIndexParams', () => {
  it('falls back to defaults for missing or invalid values', () => {
    expect(parseGameIndexParams({})).toEqual({
      q: '',
      platform: 'all',
      sort: 'plates',
      page: 1,
    });
    expect(
      parseGameIndexParams({
        q: '  Bloodborne  ',
        platform: 'PS2',
        sort: 'nope',
        page: '-3',
      }),
    ).toEqual({
      q: 'Bloodborne',
      platform: 'all',
      sort: 'plates',
      page: 1,
    });
  });

  it('accepts valid platform, sort and page values', () => {
    expect(
      parseGameIndexParams({
        q: 'x',
        platform: 'PS5',
        sort: 'votes',
        page: '2',
      }),
    ).toEqual({ q: 'x', platform: 'PS5', sort: 'votes', page: 2 });
  });

  it('caps overly long queries', () => {
    const params = parseGameIndexParams({ q: 'a'.repeat(200) });
    expect(params.q).toHaveLength(80);
  });
});

describe('buildGameIndex', () => {
  it('groups linked plates by game id with canonical name and own metrics', () => {
    const entries = buildGameIndex([
      plate({ id: 'a', gameId: 100, gameName: 'Bloodborne', userId: 'u1', votes: 5, createdAt: '2026-01-10T00:00:00.000Z' }),
      plate({ id: 'b', gameId: 100, gameName: 'bloodborne', userId: 'u2', votes: 7, platform: 'PS5', createdAt: '2026-02-10T00:00:00.000Z' }),
      plate({ id: 'c', gameId: 100, gameName: 'Bloodborne', userId: 'u1', votes: 3, platform: 'PS4', createdAt: '2026-03-10T00:00:00.000Z' }),
      plate({ id: 'd', gameId: 200, gameName: 'Bloodborne', userId: 'u9', votes: 99, createdAt: '2026-04-10T00:00:00.000Z' }),
    ]);

    expect(entries).toHaveLength(2);
    const main = entries.find((entry) => entry.gameId === 100)!;
    expect(main.name).toBe('Bloodborne');
    expect(main.plateCount).toBe(3);
    expect(main.hunterCount).toBe(2);
    expect(main.totalVotes).toBe(15);
    expect(main.platforms).toEqual([
      { platform: 'PS4', count: 2 },
      { platform: 'PS5', count: 1 },
    ]);
    expect(main.latestAt.toISOString()).toBe('2026-03-10T00:00:00.000Z');
    expect(main.cover?.id).toBe('b');
  });

  it('merges unlinked plates by exact case-insensitive name and ignores other games', () => {
    const entries = buildGameIndex([
      plate({ id: 'a', gameId: 100, gameName: 'God of War', userId: 'u1', votes: 4 }),
      plate({ id: 'b', gameId: null, gameName: 'GOD OF WAR', userId: 'u2', votes: 6 }),
      plate({ id: 'c', gameId: null, gameName: 'God of War Ragnarök', userId: 'u3', votes: 10 }),
      plate({ id: 'd', gameId: 200, gameName: 'God of War Ragnarök', userId: 'u4', votes: 2 }),
    ]);

    const gow = entries.find((entry) => entry.gameId === 100)!;
    expect(gow.plateCount).toBe(2);
    expect(gow.totalVotes).toBe(10);
    expect(gow.hunterCount).toBe(2);

    // The unlinked Ragnarök plate also joins its own linked game page.
    const ragnarok = entries.find((entry) => entry.gameId === 200)!;
    expect(ragnarok.plateCount).toBe(2);
    expect(ragnarok.totalVotes).toBe(12);
    expect(entries.every((entry) => Number.isInteger(entry.gameId))).toBe(true);
  });

  it('excludes unlinked-only games (no game page exists for them)', () => {
    expect(
      buildGameIndex([plate({ gameId: null, gameName: 'Unlinked Game' })]),
    ).toEqual([]);
  });

  it('groups IGDB-linked plates by igdbId (IGDB wins over RAWG) with cached slug and cover art', () => {
    const meta = new Map([
      [
        500,
        {
          id: 500,
          slug: 'hades',
          name: 'Hades',
          coverUrl: 'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co1abc.jpg',
          backdropUrl: 'https://images.igdb.com/igdb/image/upload/t_1080p/ar1abc.jpg',
        },
      ],
    ]);
    const entries = buildGameIndex(
      [
        plate({ id: 'a', gameId: null, igdbId: 500, gameName: 'hades', userId: 'u1', votes: 4 }),
        // Carries both ids: belongs to the IGDB group only.
        plate({ id: 'b', gameId: 100, igdbId: 500, gameName: 'Hades', userId: 'u2', votes: 6, platform: 'PS5' }),
        // Unlinked plate joins the IGDB group by exact name.
        plate({ id: 'c', gameId: null, igdbId: null, gameName: 'HADES', userId: 'u3', votes: 2 }),
        // IGDB group without cached metadata is skipped (no resolvable URL).
        plate({ id: 'd', gameId: null, igdbId: 600, gameName: 'No Meta', userId: 'u4' }),
      ],
      meta,
    );

    expect(entries).toHaveLength(1);
    const hades = entries[0]!;
    expect(hades.ref).toEqual({ source: 'igdb', slug: 'hades' });
    expect(hades.igdbId).toBe(500);
    expect(hades.gameId).toBeNull();
    expect(hades.name).toBe('Hades');
    expect(hades.igdbCoverUrl).toContain('co1abc');
    expect(hades.igdbBackdropUrl).toContain('ar1abc');
    expect(hades.plateCount).toBe(3);
    expect(hades.hunterCount).toBe(3);
    expect(hades.totalVotes).toBe(12);
    expect(hades.searchTerms).toContain('hades');
    expect(entries.some((entry) => entry.gameId === 100)).toBe(false);
  });

  it('picks the top-voted non-spoiler plate as cover and falls back to null', () => {
    const entries = buildGameIndex([
      plate({ id: 'spoiler', votes: 50, isSpoiler: true }),
      plate({ id: 'clean-low', votes: 4, isSpoiler: false }),
      plate({ id: 'clean-high', votes: 9, isSpoiler: false }),
    ]);
    expect(entries[0]!.cover?.id).toBe('clean-high');

    const spoilersOnly = buildGameIndex([
      plate({ id: 's1', votes: 10, isSpoiler: true }),
    ]);
    expect(spoilersOnly[0]!.cover).toBeNull();
  });
});

describe('queryGameIndex', () => {
  const entries = buildGameIndex([
    plate({ id: '1', gameId: 1, gameName: 'God of War', userId: 'u1', votes: 50, createdAt: '2026-01-01T00:00:00.000Z' }),
    plate({ id: '2', gameId: 1, gameName: 'God of War', userId: 'u2', votes: 10, platform: 'PS5', createdAt: '2026-02-01T00:00:00.000Z' }),
    plate({ id: '3', gameId: 2, gameName: 'Bloodborne', userId: 'u1', votes: 30, createdAt: '2026-03-01T00:00:00.000Z' }),
    plate({ id: '4', gameId: 3, gameName: 'God of War Ragnarök', userId: 'u3', votes: 80, createdAt: '2026-04-01T00:00:00.000Z' }),
    plate({ id: '5', gameId: 4, gameName: 'Bloodborne Remastered', userId: 'u4', votes: 5, platform: 'PS5', createdAt: '2026-05-01T00:00:00.000Z' }),
  ]);

  it('filters by platform', () => {
    const result = queryGameIndex(entries, {
      q: '',
      platform: 'PS5',
      sort: 'plates',
      page: 1,
    });
    expect(result.items.map((entry) => entry.gameId).sort()).toEqual([1, 4]);
  });

  it('searches ignoring accents, case and edition suffixes, ranking prefix matches first', () => {
    const ragnarok = queryGameIndex(entries, {
      q: 'ragnarok',
      platform: 'all',
      sort: 'plates',
      page: 1,
    });
    expect(ragnarok.items.map((entry) => entry.gameId)).toEqual([3]);

    const remaster = queryGameIndex(entries, {
      q: 'bloodborne',
      platform: 'all',
      sort: 'plates',
      page: 1,
    });
    expect(remaster.items.map((entry) => entry.gameId)).toEqual([2, 4]);

    const war = queryGameIndex(entries, {
      q: 'war',
      platform: 'all',
      sort: 'plates',
      page: 1,
    });
    // Both start with "god of war" — sorted by plates within the tie.
    expect(war.items.map((entry) => entry.gameId)).toEqual([1, 3]);
  });

  it('ranks prefix matches ahead of mid-string matches', () => {
    const custom = buildGameIndex([
      plate({ id: '1', gameId: 1, gameName: 'Shadow of War', votes: 10 }),
      plate({ id: '2', gameId: 2, gameName: 'Warframe', votes: 1 }),
    ]);
    const result = queryGameIndex(custom, {
      q: 'war',
      platform: 'all',
      sort: 'votes',
      page: 1,
    });
    expect(result.items.map((entry) => entry.gameId)).toEqual([2, 1]);
  });

  it('sorts by plates, votes, hunters, recent and name', () => {
    const base = { q: '', platform: 'all' as const, page: 1 };
    expect(
      queryGameIndex(entries, { ...base, sort: 'plates' }).items.map(
        (entry) => entry.gameId,
      ),
    ).toEqual([1, 3, 2, 4]);
    expect(
      queryGameIndex(entries, { ...base, sort: 'votes' }).items.map(
        (entry) => entry.gameId,
      ),
    ).toEqual([3, 1, 2, 4]);
    expect(
      queryGameIndex(entries, { ...base, sort: 'hunters' }).items.map(
        (entry) => entry.gameId,
      ),
    ).toEqual([1, 2, 4, 3]);
    expect(
      queryGameIndex(entries, { ...base, sort: 'recent' }).items.map(
        (entry) => entry.gameId,
      ),
    ).toEqual([4, 3, 2, 1]);
    expect(
      queryGameIndex(entries, { ...base, sort: 'name' }).items.map(
        (entry) => entry.gameId,
      ),
    ).toEqual([2, 4, 1, 3]);
  });

  it('paginates and clamps out-of-range pages', () => {
    const many = buildGameIndex(
      Array.from({ length: 30 }, (_, index) =>
        plate({
          id: `p-${index}`,
          gameId: index + 1,
          gameName: `Game ${String(index + 1).padStart(2, '0')}`,
        }),
      ),
    );
    const first = queryGameIndex(many, {
      q: '',
      platform: 'all',
      sort: 'plates',
      page: 1,
    });
    expect(first.total).toBe(30);
    expect(first.totalPages).toBe(2);
    expect(first.items).toHaveLength(24);
    expect(first.hasNext).toBe(true);

    const second = queryGameIndex(many, {
      q: '',
      platform: 'all',
      sort: 'plates',
      page: 2,
    });
    expect(second.items).toHaveLength(6);
    expect(second.hasNext).toBe(false);

    const clamped = queryGameIndex(many, {
      q: '',
      platform: 'all',
      sort: 'plates',
      page: 99,
    });
    expect(clamped.page).toBe(2);
  });

  it('accumulates pages 1..N for cumulative URLs and clamps out-of-range pages', () => {
    const many = buildGameIndex(
      Array.from({ length: 30 }, (_, index) =>
        plate({
          id: `p-${index}`,
          gameId: index + 1,
          gameName: `Game ${String(index + 1).padStart(2, '0')}`,
        }),
      ),
    );
    const base = { q: '', platform: 'all' as const, sort: 'plates' as const };

    const first = queryGameIndexCumulative(many, { ...base, page: 1 });
    expect(first.items).toHaveLength(24);
    expect(first.total).toBe(30);
    expect(first.totalPages).toBe(2);
    expect(first.page).toBe(1);
    expect(first.hasNext).toBe(true);

    const second = queryGameIndexCumulative(many, { ...base, page: 2 });
    expect(second.items).toHaveLength(30);
    expect(second.page).toBe(2);
    expect(second.hasNext).toBe(false);
    expect(second.items.map((entry) => entry.gameId)).toEqual(
      first.items
        .map((entry) => entry.gameId)
        .concat([25, 26, 27, 28, 29, 30]),
    );

    const clamped = queryGameIndexCumulative(many, { ...base, page: 99 });
    expect(clamped.page).toBe(2);
    expect(clamped.items).toHaveLength(30);
    expect(clamped.hasNext).toBe(false);

    const empty = queryGameIndexCumulative([], { ...base, page: 5 });
    expect(empty.items).toEqual([]);
    expect(empty.page).toBe(1);
    expect(empty.totalPages).toBe(1);
    expect(empty.hasNext).toBe(false);
  });
});

describe('buildGameIndexJsonLd', () => {
  it('lists games in order with absolute urls', () => {
    const jsonLd = buildGameIndexJsonLd({
      pageUrl: 'https://example.test/games',
      entries: [
        { ref: { source: 'rawg', gameId: 1 }, name: 'Game A' },
        { ref: { source: 'rawg', gameId: 2 }, name: 'Game B' },
      ],
      gameUrl: (ref) =>
        ref.source === 'rawg'
          ? `https://example.test/games/${ref.gameId}`
          : `https://example.test/games/${ref.slug}`,
    });
    expect(jsonLd['@type']).toBe('CollectionPage');
    const list = jsonLd.mainEntity as {
      itemListElement: Array<{ position: number; url: string; name: string }>;
    };
    expect(list.itemListElement).toEqual([
      {
        '@type': 'ListItem',
        position: 1,
        url: 'https://example.test/games/1',
        name: 'Game A',
      },
      {
        '@type': 'ListItem',
        position: 2,
        url: 'https://example.test/games/2',
        name: 'Game B',
      },
    ]);
  });
});
