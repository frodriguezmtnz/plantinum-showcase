/**
 * Legacy numeric RAWG game URLs (`/games/3498`) redirect to the IGDB slug page
 * (`/games/grand-theft-auto-v`) once every published plate for that RAWG id is
 * linked to a single IGDB game.
 *
 * Kept in its own module so the lightweight Route Handler used by the proxy
 * can resolve the redirect without pulling in the whole game-pages module.
 */

import { prisma } from '@/lib/prisma';
import {
  getCachedIgdbGamesByIds,
  getIgdbGameById,
  type IgdbGameView,
} from '@/lib/igdb-games';

const PUBLISHED_ONLY = { moderationStatus: 'PUBLISHED' as const };

/**
 * Returns the IGDB game an old RAWG id should redirect to, or null while any
 * published plate still belongs to the RAWG page (mixed state), when there is
 * no single IGDB mapping, or when the legacy id has no published plates.
 */
export async function resolveRawgGameRedirect(
  gameId: number,
): Promise<IgdbGameView | null> {
  if (!Number.isInteger(gameId) || gameId <= 0) return null;
  try {
    const rawgOnly = await prisma.platinum.count({
      where: { ...PUBLISHED_ONLY, gameId, igdbId: null },
    });
    if (rawgOnly > 0) return null;

    const migrated = await prisma.platinum.findMany({
      where: { ...PUBLISHED_ONLY, gameId, igdbId: { not: null } },
      select: { igdbId: true },
      distinct: ['igdbId'],
    });
    if (migrated.length !== 1) return null;
    const igdbId = migrated[0]?.igdbId;
    if (igdbId == null) return null;

    const cached = await getCachedIgdbGamesByIds([igdbId]);
    return cached.get(igdbId) ?? (await getIgdbGameById(igdbId));
  } catch (error) {
    console.warn('[games] legacy redirect lookup failed', error);
    return null;
  }
}
