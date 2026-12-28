import { unstable_cache } from 'next/cache';
import { GAME_INDEX_TAG } from '@/lib/game-index-tag';
import {
  computeGameIndexEntries,
  type GameIndexEntry,
} from '@/lib/game-index';

export const GAME_INDEX_CACHE_SECONDS = 300;

interface CachedGameIndexEntry extends Omit<GameIndexEntry, 'latestAt'> {
  latestAt: string;
}

/**
 * The full games list is global and changes only when public plates or votes
 * do, so it is cached across requests and invalidated by tag (plus a 5 minute
 * TTL as safety net). Kept in its own module so pure/unit tests can import
 * `game-index.ts` without pulling in Next's request-scoped cache runtime.
 */
const cachedGameIndexEntries = unstable_cache(
  async (): Promise<CachedGameIndexEntry[]> => {
    const entries = await computeGameIndexEntries();
    return entries.map((entry) => ({
      ...entry,
      latestAt: entry.latestAt.toISOString(),
    }));
  },
  ['game-index-entries-v2'],
  { tags: [GAME_INDEX_TAG], revalidate: GAME_INDEX_CACHE_SECONDS },
);

export async function loadCachedGameIndexEntries(): Promise<GameIndexEntry[]> {
  const cached = await cachedGameIndexEntries();
  return cached.map((entry) => ({
    ...entry,
    latestAt: new Date(entry.latestAt),
  }));
}
