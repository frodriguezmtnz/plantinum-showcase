import { describe, expect, it } from 'vitest';
import {
  buildGameActivity,
  buildGamePageJsonLd,
  computePlatformBreakdown,
  gamePath,
  GAME_ACTIVITY_MONTHS,
  MAX_GAME_ID,
  parseGameId,
  pickCanonicalGameName,
  pickOtherGames,
  rankGameHunters,
} from '@/lib/game-pages';

describe('parseGameId', () => {
  it('accepts positive integers inside the RAWG id range', () => {
    expect(parseGameId('1')).toBe(1);
    expect(parseGameId('3498')).toBe(3498);
    expect(parseGameId(String(MAX_GAME_ID))).toBe(MAX_GAME_ID);
    expect(parseGameId(' 42 ')).toBe(42);
  });

  it('rejects zero, negatives, decimals, exponents and text', () => {
    expect(parseGameId('0')).toBeNull();
    expect(parseGameId('-1')).toBeNull();
    expect(parseGameId('1.5')).toBeNull();
    expect(parseGameId('1e3')).toBeNull();
    expect(parseGameId('abc')).toBeNull();
    expect(parseGameId('')).toBeNull();
    expect(parseGameId('12abc')).toBeNull();
  });

  it('rejects ids above the maximum and non-safe integers', () => {
    expect(parseGameId(String(MAX_GAME_ID + 1))).toBeNull();
    expect(parseGameId('999999999999999999999')).toBeNull();
  });
});

describe('gamePath', () => {
  it('builds the game route for a numeric id', () => {
    expect(gamePath(3498)).toBe('/games/3498');
  });
});

describe('pickCanonicalGameName', () => {
  it('returns null for an empty list', () => {
    expect(pickCanonicalGameName([])).toBeNull();
  });

  it('picks the most frequent spelling', () => {
    expect(
      pickCanonicalGameName([
        { gameName: 'Bloodborne', createdAt: new Date('2026-01-01') },
        { gameName: 'Bloodborne', createdAt: new Date('2026-01-02') },
        { gameName: 'bloodborne', createdAt: new Date('2026-03-01') },
      ]),
    ).toBe('Bloodborne');
  });

  it('breaks frequency ties by the most recent plate', () => {
    expect(
      pickCanonicalGameName([
        { gameName: 'Older Game', createdAt: new Date('2026-01-01') },
        { gameName: 'Newer Game', createdAt: new Date('2026-02-01') },
      ]),
    ).toBe('Newer Game');
  });

  it('breaks count and time ties deterministically by name', () => {
    expect(
      pickCanonicalGameName([
        { gameName: 'Zeta', createdAt: '2026-01-01T00:00:00.000Z' },
        { gameName: 'Alpha', createdAt: '2026-01-01T00:00:00.000Z' },
      ]),
    ).toBe('Alpha');
  });
});

describe('computePlatformBreakdown', () => {
  it('groups counts biggest first with the console order as tie-break', () => {
    expect(
      computePlatformBreakdown([
        { platform: 'PS4' },
        { platform: 'PS5' },
        { platform: 'PS5' },
        { platform: 'PS3' },
        { platform: 'PS4' },
        { platform: 'PC' },
      ]),
    ).toEqual([
      { platform: 'PS5', count: 2 },
      { platform: 'PS4', count: 2 },
      { platform: 'PS3', count: 1 },
      { platform: 'PC', count: 1 },
    ]);
  });

  it('returns an empty list when there are no rows', () => {
    expect(computePlatformBreakdown([])).toEqual([]);
  });
});

describe('rankGameHunters', () => {
  it('ranks by votes, then plate count, then user id and respects the limit', () => {
    const ranked = rankGameHunters(
      [
        { userId: 'carol', plateCount: 1, votes: 8 },
        { userId: 'bob', plateCount: 1, votes: 8 },
        { userId: 'alice', plateCount: 3, votes: 8 },
        { userId: 'dave', plateCount: 1, votes: 20 },
      ],
      3,
    );
    expect(ranked.map((row) => row.userId)).toEqual(['dave', 'alice', 'bob']);
  });
});

describe('buildGameActivity', () => {
  const now = new Date('2026-06-15T12:00:00Z');

  it('returns 12 zero-filled months ending on the current Europe/Madrid period', () => {
    const months = buildGameActivity([], now);
    expect(months).toHaveLength(GAME_ACTIVITY_MONTHS);
    expect(months[0]!.key).toBe('2025-07');
    expect(months[months.length - 1]!.key).toBe('2026-06');
    expect(months.every((month) => month.count === 0)).toBe(true);
  });

  it('buckets dates by Europe/Madrid month and ignores dates outside the window', () => {
    const months = buildGameActivity(
      [
        '2026-06-01T00:00:00Z',
        '2026-06-02T10:00:00Z',
        '2026-01-15T10:00:00Z',
        // 31 Jan 23:30 UTC is already February in Madrid.
        '2026-01-31T23:30:00Z',
        // Last June (outside the 12-month window: starts July 2025).
        '2025-06-20T10:00:00Z',
        // Older than the window.
        '2024-05-10T10:00:00Z',
        new Date('2026-03-05T12:00:00Z'),
        // Invalid input is ignored.
        'not-a-date',
      ],
      now,
    );
    const counts = Object.fromEntries(months.map((month) => [month.key, month.count]));
    expect(counts['2026-06']).toBe(2);
    expect(counts['2026-02']).toBe(1);
    expect(counts['2026-01']).toBe(1);
    expect(counts['2026-03']).toBe(1);
    expect(counts['2025-06']).toBeUndefined();
    expect(
      months.reduce((sum, month) => sum + month.count, 0),
    ).toBe(5);
  });

  it('wraps across the year boundary', () => {
    const months = buildGameActivity(
      ['2026-01-10T00:00:00Z', '2025-12-31T00:00:00Z'],
      new Date('2026-01-20T12:00:00Z'),
    );
    expect(months[0]!.key).toBe('2025-02');
    expect(months[months.length - 1]!.key).toBe('2026-01');
    expect(months.find((month) => month.key === '2026-01')!.count).toBe(1);
    expect(months.find((month) => month.key === '2025-12')!.count).toBe(1);
  });
});

describe('pickOtherGames', () => {
  const rows = [
    { gameId: 1, gameName: 'Current', votes: 99, createdAt: '2026-01-01' },
    { gameId: 2, gameName: 'Gamma', votes: 3, createdAt: '2026-01-01' },
    { gameId: 2, gameName: 'gamma', votes: 4, createdAt: '2026-02-01' },
    { gameId: 3, gameName: 'Alpha', votes: 20, createdAt: '2026-01-01' },
    { gameId: 4, gameName: 'Beta', votes: 20, createdAt: '2026-01-01' },
    { gameId: null, gameName: 'Unlinked', votes: 500, createdAt: '2026-01-01' },
  ];

  it('excludes the current game and unlinked rows, ranking by plates then votes then name', () => {
    expect(pickOtherGames(rows, 1)).toEqual([
      {
        ref: { source: 'rawg', gameId: 2 },
        name: 'gamma',
        plateCount: 2,
        totalVotes: 7,
      },
      {
        ref: { source: 'rawg', gameId: 3 },
        name: 'Alpha',
        plateCount: 1,
        totalVotes: 20,
      },
      {
        ref: { source: 'rawg', gameId: 4 },
        name: 'Beta',
        plateCount: 1,
        totalVotes: 20,
      },
    ]);
  });

  it('respects the limit and tolerates empty input', () => {
    expect(pickOtherGames(rows, 1, 1)).toHaveLength(1);
    expect(pickOtherGames([], 1)).toEqual([]);
  });

  it('uses IGDB slugs for IGDB rows, prefers IGDB over RAWG, and skips missing metadata', () => {
    const meta = new Map([
      [
        500,
        {
          id: 500,
          slug: 'hades',
          name: 'Hades',
          coverUrl: null,
          backdropUrl: null,
          firstReleaseDate: null,
        },
      ],
    ]);
    const mixed = [
      {
        gameId: null,
        igdbId: 500,
        gameName: 'hades',
        votes: 5,
        createdAt: '2026-01-01',
      },
      // Same title but RAWG-linked: stays a separate game entry.
      {
        gameId: 100,
        igdbId: null,
        gameName: 'Hades',
        votes: 3,
        createdAt: '2026-01-01',
      },
      // Plate with both ids belongs to the IGDB group (no duplicate RAWG row).
      {
        gameId: 999,
        igdbId: 500,
        gameName: 'Hades',
        votes: 2,
        createdAt: '2026-01-02',
      },
      {
        gameId: null,
        igdbId: 600,
        gameName: 'No Meta',
        votes: 99,
        createdAt: '2026-01-01',
      },
    ];

    expect(pickOtherGames(mixed, 123, 10, meta)).toEqual([
      {
        ref: { source: 'igdb', slug: 'hades' },
        name: 'Hades',
        plateCount: 2,
        totalVotes: 7,
      },
      {
        ref: { source: 'rawg', gameId: 100 },
        name: 'Hades',
        plateCount: 1,
        totalVotes: 3,
      },
    ]);

    // Excluding by IGDB slug drops the IGDB group (the RAWG one stays).
    expect(
      pickOtherGames(mixed, { source: 'igdb', slug: 'hades' }, 10, meta),
    ).toEqual([
      {
        ref: { source: 'rawg', gameId: 100 },
        name: 'Hades',
        plateCount: 1,
        totalVotes: 3,
      },
    ]);
  });
});

describe('buildGamePageJsonLd', () => {
  it('builds a CollectionPage with the game name and featured plate list', () => {
    const data = buildGamePageJsonLd({
      name: 'Bloodborne',
      pageUrl: 'https://example.test/games/3498',
      plates: [
        { id: 'p1', title: 'Platinum #1 – Bloodborne', gameName: 'Bloodborne' },
        { id: 'p2', title: null, gameName: 'Bloodborne' },
      ],
      platinumUrl: (id) => `https://example.test/platinum/${id}`,
    });

    expect(data).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      url: 'https://example.test/games/3498',
      mainEntity: { '@type': 'VideoGame', name: 'Bloodborne' },
    });
    expect(data.mainEntity).toEqual({
      '@type': 'VideoGame',
      name: 'Bloodborne',
    });
    expect(data.hasPart).toEqual({
      '@type': 'ItemList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          url: 'https://example.test/platinum/p1',
          name: 'Platinum #1 – Bloodborne',
        },
        {
          '@type': 'ListItem',
          position: 2,
          url: 'https://example.test/platinum/p2',
          name: 'Bloodborne',
        },
      ],
    });
  });

  it('adds IGDB cover, release date and platforms when provided', () => {
    const data = buildGamePageJsonLd({
      name: 'Hades',
      pageUrl: 'https://example.test/games/hades',
      plates: [],
      platinumUrl: (id) => `https://example.test/platinum/${id}`,
      image: 'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co1abc.jpg',
      releaseDate: '2020-09-21',
      platforms: ['PlayStation 5'],
    });
    expect(data.mainEntity).toEqual({
      '@type': 'VideoGame',
      name: 'Hades',
      image:
        'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co1abc.jpg',
      datePublished: '2020-09-21',
      gamePlatform: ['PlayStation 5'],
    });
  });
});
