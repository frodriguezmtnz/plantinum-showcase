/**
 * Best-effort exact IGDB linking for free-typed game titles.
 *
 * The upload/edit combobox pins `igdbId` when the hunter picks a suggestion,
 * but typing the title manually leaves the plate unlinked. `/games` only lists
 * linked games, so a genuinely new title typed by hand would stay invisible
 * until someone ran `pnpm backfill:igdb`. This helper applies the same
 * conservative matching rules as the backfill (literal name, platform,
 * edition-insensitive fallback, earliest release for re-releases) so a manual
 * upload links itself and therefore appears on `/games` on publish.
 */

import { isIgdbConfigured, searchIgdbGamesWithStatus } from '@/lib/igdb';
import { pickIgdbMatch } from '@/lib/igdb-match';
import { getIgdbGameById } from '@/lib/igdb-games';

/**
 * Resolves a title to an IGDB id, caching the `IgdbGame` row (slug/cover) the
 * games index needs. Returns null when IGDB is unavailable, the search fails,
 * the title is ambiguous or there is no exact match: callers keep the plate
 * unlinked and nothing throws.
 */
export async function findIgdbMatchForTitle(
  gameName: string,
  platePlatforms: string[] = [],
): Promise<number | null> {
  const trimmed = gameName.trim();
  if (!trimmed || !isIgdbConfigured()) return null;

  try {
    const search = await searchIgdbGamesWithStatus(trimmed);
    if (!search.ok) return null;

    const { match } = pickIgdbMatch(trimmed, search.results, platePlatforms);
    if (!match) return null;

    // Without a cached IgdbGame row the games index has no slug to link to,
    // so the link only counts once the metadata is stored.
    const cached = await getIgdbGameById(match.id);
    if (!cached) return null;

    return match.id;
  } catch (error) {
    console.warn('[igdb] auto-link lookup failed', error);
    return null;
  }
}
