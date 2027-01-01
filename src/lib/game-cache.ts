import { revalidateTag, updateTag } from 'next/cache';
import { GAME_INDEX_TAG } from '@/lib/game-index-tag';

/**
 * Purge the cached games index after any change to public plates or votes.
 * `updateTag` expires the entry immediately (read-your-own-writes) but is only
 * allowed inside Server Actions; route handlers and background jobs fall back
 * to `revalidateTag` with the max profile (stale-while-revalidate). Outside a
 * Next request context (Telegram long-polling, scripts, tests) both throw, and
 * the 5 minute TTL remains as the safety net: stay best-effort.
 */
export function revalidateGameIndex(): void {
  try {
    updateTag(GAME_INDEX_TAG);
    return;
  } catch {
    // Not a Server Action (route handler, after() in some contexts, tests).
  }
  try {
    revalidateTag(GAME_INDEX_TAG, 'max');
  } catch (error) {
    console.warn('[games] revalidateTag("game-index") skipped', error);
  }
}
