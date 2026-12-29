import { gamePath } from '@/lib/game-ref';
import type { GameIndexEntry } from '@/lib/game-index';

export interface GamesBrowserPage {
  items: GameIndexEntry[];
  page: number;
  hasNext: boolean;
  total: number;
}

export type GamesBrowserState = GamesBrowserPage;

/** Identity of the server query currently loaded by the browser. */
export function gamesBrowserServerKey(input: {
  q: string;
  platform: string;
  sort: string;
  page: number;
}): string {
  return `${input.q}|${input.platform}|${input.sort}|${input.page}`;
}

/**
 * Appends a fetched page to the accumulated list, dropping entries already
 * present (a game can shift between pages if the index refreshes mid-browse).
 */
export function appendGamesPage(
  current: GamesBrowserState,
  incoming: GamesBrowserPage,
): GamesBrowserState {
  const seen = new Set(current.items.map((game) => gamePath(game.ref)));
  const fresh = incoming.items.filter(
    (game) => !seen.has(gamePath(game.ref)),
  );
  return {
    items: [...current.items, ...fresh],
    page: incoming.page,
    hasNext: incoming.hasNext,
    total: incoming.total,
  };
}

/** True when a response belongs to filters that are no longer active. */
export function isStaleGamesRequest(
  requestKey: string,
  activeKey: string,
): boolean {
  return requestKey !== activeKey;
}

/**
 * URL reflecting the accumulated pages loaded with "Load more": page=1 is the
 * default and omitted, while filters and any other params are preserved.
 */
export function gamesBrowserPageUrl(input: {
  pathname: string;
  search: string;
  page: number;
}): string {
  const params = new URLSearchParams(input.search);
  if (input.page > 1) {
    params.set('page', String(input.page));
  } else {
    params.delete('page');
  }
  const query = params.toString();
  return query ? `${input.pathname}?${query}` : input.pathname;
}
