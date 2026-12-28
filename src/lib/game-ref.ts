/**
 * Game identity helpers shared by the game pages, the games index and the
 * client components. Kept free of server-only imports.
 *
 * A game is addressed either by its legacy RAWG numeric id (`/games/3498`) or
 * by its IGDB slug (`/games/hollow-knight`). IGDB is the canonical source when
 * present; RAWG ids stay valid for plates linked before the IGDB integration
 * and as the search fallback.
 */

/** RAWG/IGDB numeric ids are positive integers; anything else is rejected. */
export const MAX_GAME_ID = 2_000_000_000;

/** IGDB slugs are ASCII, lower-case and hyphen-separated. */
export const IGDB_SLUG_MAX_LENGTH = 120;
const IGDB_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type GameRef =
  | { source: 'rawg'; gameId: number }
  | { source: 'igdb'; slug: string };

/**
 * Numeric provider id (RAWG game id or IGDB game id) from a route segment or
 * form value. Only plain positive integers inside the sane range are accepted.
 */
export function parseGameId(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_GAME_ID) {
    return null;
  }
  return parsed;
}

/** Validates an IGDB slug used as a route segment. */
export function parseIgdbSlug(raw: string): string | null {
  const value = raw.trim();
  if (value.length === 0 || value.length > IGDB_SLUG_MAX_LENGTH) return null;
  return IGDB_SLUG_PATTERN.test(value) ? value : null;
}

/**
 * Parses the `/games/[game]` segment: all digits are a legacy RAWG id; a valid
 * slug is an IGDB game. Anything else is not a game page.
 */
export function parseGameSegment(raw: string): GameRef | null {
  const value = raw.trim();
  if (/^\d+$/.test(value)) {
    const gameId = parseGameId(value);
    return gameId === null ? null : { source: 'rawg', gameId };
  }
  const slug = parseIgdbSlug(value);
  return slug === null ? null : { source: 'igdb', slug };
}

/**
 * Public path for a game: `/games/<slug>` (IGDB) or `/games/<id>` (RAWG). A
 * bare number is accepted as the legacy RAWG shorthand.
 */
export function gamePath(ref: GameRef | number): string {
  const target: GameRef =
    typeof ref === 'number' ? { source: 'rawg', gameId: ref } : ref;
  return target.source === 'igdb'
    ? `/games/${target.slug}`
    : `/games/${target.gameId}`;
}

/** Numeric equality key for a linked plate, IGDB winning over RAWG. */
export function linkedGameKey(row: {
  igdbId?: number | null;
  gameId?: number | null;
}): string | null {
  if (row.igdbId != null) return `igdb:${row.igdbId}`;
  if (row.gameId != null) return `rawg:${row.gameId}`;
  return null;
}
