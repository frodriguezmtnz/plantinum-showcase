/**
 * Provider-agnostic game search.
 *
 * IGDB is the primary source when configured: its results carry the canonical
 * `igdbId` (and slug) that unlock cover art and slug game pages. RAWG stays as
 * the fallback when IGDB fails or is not configured; RAWG results keep saving
 * their numeric `gameId` as before. Without either provider the form keeps its
 * free-text fallback.
 */

import type { GameProvider, GameSearchResult, GameSuggestion } from './game-types';
import { clearIgdbCache, isIgdbConfigured, searchIgdbGamesWithStatus } from './igdb';
import { clearRawgCache, isRawgConfigured, searchGamesWithStatus as searchRawg } from './rawg';

export type { GameProvider, GameSearchResult, GameSuggestion } from './game-types';

export function isGameSearchConfigured(): boolean {
  return isIgdbConfigured() || isRawgConfigured();
}

function withProvider(
  results: Array<Omit<GameSuggestion, 'provider'>>,
  provider: GameProvider,
): GameSuggestion[] {
  return results.map((game) => ({ ...game, provider }));
}

/**
 * Search IGDB first; if it is configured but unavailable, fall back to RAWG.
 * A successful IGDB response with no matches is respected (no fallback): the
 * game genuinely has no matches there. When IGDB is not configured on this
 * deployment, RAWG answers directly.
 */
export async function searchGamesWithStatus(
  query: string,
): Promise<GameSearchResult> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return { results: [], ok: false };

  if (isIgdbConfigured()) {
    const igdb = await searchIgdbGamesWithStatus(trimmed);
    if (igdb.ok) {
      return { results: withProvider(igdb.results, 'igdb'), ok: true };
    }
  } else if (isRawgConfigured()) {
    const rawg = await searchRawg(trimmed);
    if (rawg.ok) {
      return { results: withProvider(rawg.results, 'rawg'), ok: true };
    }
  }

  // IGDB configured but failed (outage/timeout): RAWG fallback.
  if (isIgdbConfigured() && isRawgConfigured()) {
    const rawg = await searchRawg(trimmed);
    if (rawg.ok) {
      return { results: withProvider(rawg.results, 'rawg'), ok: true };
    }
  }

  return { results: [], ok: false };
}

/** Drops both providers' in-process caches (tests and manual refreshes). */
export function clearGameSearchCache(): void {
  clearRawgCache();
  clearIgdbCache();
}
