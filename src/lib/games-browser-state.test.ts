import { describe, expect, it } from 'vitest';
import {
  appendGamesPage,
  gamesBrowserPageUrl,
  gamesBrowserServerKey,
  isStaleGamesRequest,
  type GamesBrowserState,
} from '@/lib/games-browser-state';
import type { GameIndexEntry } from '@/lib/game-index';

function game(id: number, name = `Game ${id}`): GameIndexEntry {
  return {
    ref: { source: 'rawg', gameId: id },
    gameId: id,
    igdbId: null,
    name,
    igdbCoverUrl: null,
    igdbBackdropUrl: null,
    plateCount: 1,
    hunterCount: 1,
    totalVotes: 0,
    platforms: [],
    latestAt: new Date('2026-01-01T00:00:00.000Z'),
    cover: null,
    searchTerms: [name.toLowerCase()],
  };
}

function state(overrides: Partial<GamesBrowserState> = {}): GamesBrowserState {
  return {
    items: [game(1), game(2)],
    page: 1,
    hasNext: true,
    total: 5,
    ...overrides,
  };
}

describe('gamesBrowserServerKey', () => {
  it('changes when any filter or the loaded page changes', () => {
    const base = { q: '', platform: 'all', sort: 'plates', page: 1 };
    expect(gamesBrowserServerKey(base)).toBe('|all|plates|1');
    expect(gamesBrowserServerKey({ ...base, q: 'war' })).not.toBe(
      gamesBrowserServerKey(base),
    );
    expect(gamesBrowserServerKey({ ...base, platform: 'PS5' })).not.toBe(
      gamesBrowserServerKey(base),
    );
    expect(gamesBrowserServerKey({ ...base, sort: 'votes' })).not.toBe(
      gamesBrowserServerKey(base),
    );
    expect(gamesBrowserServerKey({ ...base, page: 2 })).not.toBe(
      gamesBrowserServerKey(base),
    );
  });
});

describe('appendGamesPage', () => {
  it('appends the next page and updates pagination metadata', () => {
    const next = appendGamesPage(state(), {
      items: [game(3), game(4), game(5)],
      page: 2,
      hasNext: false,
      total: 5,
    });

    expect(next.items.map((entry) => entry.gameId)).toEqual([1, 2, 3, 4, 5]);
    expect(next.page).toBe(2);
    expect(next.hasNext).toBe(false);
    expect(next.total).toBe(5);
  });

  it('keeps the already rendered entry when a game repeats across pages', () => {
    const previous = state({ items: [game(1, 'Original name'), game(2)] });
    const next = appendGamesPage(previous, {
      items: [game(2), game(3)],
      page: 2,
      hasNext: true,
      total: 4,
    });

    expect(next.items.map((entry) => entry.gameId)).toEqual([1, 2, 3]);
    expect(next.items[0]?.name).toBe('Original name');
  });

  it('dedupes by canonical game path for IGDB entries too', () => {
    const igdb = (slug: string): GameIndexEntry => ({
      ...game(0, slug),
      ref: { source: 'igdb', slug },
      gameId: null,
      igdbId: 1,
    });
    const next = appendGamesPage(
      state({ items: [igdb('hollow-knight')] }),
      {
        items: [igdb('hollow-knight'), igdb('celeste')],
        page: 2,
        hasNext: false,
        total: 2,
      },
    );

    expect(next.items.map((entry) => entry.name)).toEqual([
      'hollow-knight',
      'celeste',
    ]);
  });

  it('does not mutate the previous state', () => {
    const previous = state();
    const snapshot = [...previous.items];
    appendGamesPage(previous, {
      items: [game(3)],
      page: 2,
      hasNext: false,
      total: 3,
    });

    expect(previous.items).toEqual(snapshot);
    expect(previous.page).toBe(1);
  });
});

describe('isStaleGamesRequest', () => {
  it('flags responses requested under filters that are no longer active', () => {
    expect(isStaleGamesRequest('|all|plates|1', '|all|plates|1')).toBe(false);
    expect(isStaleGamesRequest('|all|plates|1', 'war|all|plates|1')).toBe(
      true,
    );
  });
});

describe('gamesBrowserPageUrl', () => {
  it('sets page while preserving active filters', () => {
    expect(
      gamesBrowserPageUrl({
        pathname: '/games',
        search: '?q=E2E+Game&platform=PS5&sort=votes',
        page: 2,
      }),
    ).toBe('/games?q=E2E+Game&platform=PS5&sort=votes&page=2');
  });

  it('replaces a previous page value', () => {
    expect(
      gamesBrowserPageUrl({
        pathname: '/games',
        search: '?q=war&page=2',
        page: 3,
      }),
    ).toBe('/games?q=war&page=3');
  });

  it('omits page=1 and returns the bare pathname without other params', () => {
    expect(
      gamesBrowserPageUrl({ pathname: '/games', search: '?page=2', page: 1 }),
    ).toBe('/games');
    expect(
      gamesBrowserPageUrl({ pathname: '/games', search: '', page: 1 }),
    ).toBe('/games');
  });
});
