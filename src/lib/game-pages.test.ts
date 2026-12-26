import { describe, expect, it } from 'vitest';
import {
  buildGamePageJsonLd,
  computePlatformBreakdown,
  gamePath,
  MAX_GAME_ID,
  parseGameId,
  pickCanonicalGameName,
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
});
