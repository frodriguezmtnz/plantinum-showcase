/**
 * Server-side helper that links a single unlinked plate to IGDB through the
 * conservative matcher in `igdb-link.ts`.
 *
 * Used from three places:
 * - upload/edit server actions (`after()`), so a free-typed title gets linked
 *   as soon as it is saved;
 * - publish paths (AI SAFE verdict and moderator approval), to retry in case
 *   IGDB was down during upload;
 * - the admin retry tools / daily cron for the remaining orphan titles.
 */

import { prisma } from '@/lib/prisma';
import { revalidateGameIndex } from '@/lib/game-cache';
import { findIgdbMatchForTitle } from '@/lib/igdb-link';

export interface AutoLinkOptions {
  /** Skip the cache purge when the caller revalidates right after. */
  revalidate?: boolean;
}

/**
 * Best-effort: returns the linked IGDB id (or null when the plate is already
 * linked, the title has no exact match, or IGDB is unavailable). Never throws.
 */
export async function autoLinkPlatinumToIgdb(
  platinumId: string,
  { revalidate = true }: AutoLinkOptions = {},
): Promise<number | null> {
  try {
    const plate = await prisma.platinum.findUnique({
      where: { id: platinumId },
      select: { gameName: true, platform: true, igdbId: true, gameId: true },
    });
    if (!plate || plate.igdbId !== null || plate.gameId !== null) return null;

    const match = await findIgdbMatchForTitle(plate.gameName, [plate.platform]);
    if (match === null) return null;

    const updated = await prisma.platinum.updateMany({
      where: { id: platinumId, igdbId: null, gameId: null },
      data: { igdbId: match },
    });
    if (updated.count === 0) return null;
    if (revalidate) revalidateGameIndex();
    return match;
  } catch (error) {
    console.warn('[igdb] auto-link failed', error);
    return null;
  }
}
