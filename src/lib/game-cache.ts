import { revalidateTag } from 'next/cache';
import { GAME_INDEX_TAG } from '@/lib/game-index-tag';

/**
 * Purge the cached games index after any change to public plates or votes.
 * `revalidateTag` throws outside a Next request context (background jobs,
 * tests, scripts), where the TTL remains as fallback: stay best-effort.
 */
export function revalidateGameIndex(): void {
  try {
    revalidateTag(GAME_INDEX_TAG, 'max');
  } catch (error) {
    console.warn('[games] revalidateTag("game-index") skipped', error);
  }
}
