import { describe, expect, it } from 'vitest';
import {
  IGDB_SLUG_MAX_LENGTH,
  gamePath,
  linkedGameKey,
  parseGameSegment,
  parseIgdbSlug,
  type GameRef,
} from '@/lib/game-ref';

describe('parseIgdbSlug', () => {
  it('accepts lower-case ASCII slugs with hyphens and digits', () => {
    expect(parseIgdbSlug('hollow-knight')).toBe('hollow-knight');
    expect(parseIgdbSlug('the-witcher-3-wild-hunt')).toBe('the-witcher-3-wild-hunt');
    expect(parseIgdbSlug('baldur-s-gate-3')).toBe('baldur-s-gate-3');
    expect(parseIgdbSlug('  hades  ')).toBe('hades');
  });

  it('rejects empty, uppercase, punctuation, separators and long slugs', () => {
    expect(parseIgdbSlug('')).toBeNull();
    expect(parseIgdbSlug('Hades')).toBeNull();
    expect(parseIgdbSlug('hollow_knight')).toBeNull();
    expect(parseIgdbSlug('hollow knight')).toBeNull();
    expect(parseIgdbSlug('-hades')).toBeNull();
    expect(parseIgdbSlug('hades-')).toBeNull();
    expect(parseIgdbSlug('hades--ii')).toBeNull();
    expect(parseIgdbSlug('hades/../etc')).toBeNull();
    expect(parseIgdbSlug('a'.repeat(IGDB_SLUG_MAX_LENGTH + 1))).toBeNull();
    expect(parseIgdbSlug('a'.repeat(IGDB_SLUG_MAX_LENGTH))).toBe(
      'a'.repeat(IGDB_SLUG_MAX_LENGTH),
    );
  });
});

describe('parseGameSegment', () => {
  it('treats numeric segments as legacy RAWG ids', () => {
    expect(parseGameSegment('3498')).toEqual({ source: 'rawg', gameId: 3498 });
    expect(parseGameSegment('0')).toBeNull();
    expect(parseGameSegment('999999999999999999999')).toBeNull();
  });

  it('treats slug segments as IGDB games', () => {
    expect(parseGameSegment('hollow-knight')).toEqual({
      source: 'igdb',
      slug: 'hollow-knight',
    });
  });

  it('rejects anything that is neither a sane id nor a valid slug', () => {
    expect(parseGameSegment('')).toBeNull();
    expect(parseGameSegment('Hollow-Knight')).toBeNull();
    expect(parseGameSegment('hollow_knight')).toBeNull();
    expect(parseGameSegment('-1')).toBeNull();
    expect(parseGameSegment('12ABC')).toBeNull();
    expect(parseGameSegment('12-abc-')).toBeNull();
    // Lower-case alphanumeric segments are valid IGDB slugs, not bad ids.
    expect(parseGameSegment('12abc')).toEqual({ source: 'igdb', slug: '12abc' });
  });
});

describe('gamePath', () => {
  it('builds slug paths for IGDB and numeric paths for RAWG', () => {
    expect(gamePath({ source: 'igdb', slug: 'hollow-knight' })).toBe(
      '/games/hollow-knight',
    );
    expect(gamePath({ source: 'rawg', gameId: 3498 })).toBe('/games/3498');
    expect(gamePath(3498)).toBe('/games/3498');
  });
});

describe('linkedGameKey', () => {
  it('prefers the IGDB id over RAWG and ignores unlinked rows', () => {
    expect(linkedGameKey({ igdbId: 500, gameId: 100 })).toBe('igdb:500');
    expect(linkedGameKey({ igdbId: null, gameId: 100 })).toBe('rawg:100');
    expect(linkedGameKey({ igdbId: null, gameId: null })).toBeNull();
    expect(linkedGameKey({})).toBeNull();
  });
});

// Keeps the exported union type exercised at compile time.
const sampleRef: GameRef = { source: 'igdb', slug: 'hades' };
void sampleRef;
