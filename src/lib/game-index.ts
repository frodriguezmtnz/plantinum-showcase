/**
 * Game index aggregations (`/games`).
 *
 * Everything here comes from our own published platinums: no external API,
 * no third-party artwork or copy. A game exists in the index when at least one
 * published plate carries its RAWG `gameId`; unlinked plates join by exact
 * case-insensitive name, mirroring the game page rules in `game-pages.ts`.
 */

import { prisma } from '@/lib/prisma';
import {
  computePlatformBreakdown,
  pickCanonicalGameName,
  type PlatformCount,
} from '@/lib/game-pages';
import { normalizeGameName } from '@/lib/rawg-match';
import type { JsonLdData } from '@/lib/json-ld';

export const GAME_INDEX_PAGE_SIZE = 24;
export const GAME_INDEX_MAX_QUERY_LENGTH = 80;

export const GAME_INDEX_PLATFORMS = ['PS5', 'PS4', 'PS3'] as const;
export type GameIndexPlatform = (typeof GAME_INDEX_PLATFORMS)[number];

export const GAME_INDEX_SORTS = [
  'plates',
  'votes',
  'hunters',
  'recent',
  'name',
] as const;
export type GameIndexSort = (typeof GAME_INDEX_SORTS)[number];

export type GameIndexPlatformFilter = 'all' | GameIndexPlatform;

export interface GameIndexParams {
  q: string;
  platform: GameIndexPlatformFilter;
  sort: GameIndexSort;
  page: number;
}

export function parseGameIndexParams(params: {
  q?: string;
  platform?: string;
  sort?: string;
  page?: string;
}): GameIndexParams {
  const q = (params.q ?? '').trim().slice(0, GAME_INDEX_MAX_QUERY_LENGTH);

  const platform = GAME_INDEX_PLATFORMS.includes(
    params.platform as GameIndexPlatform,
  )
    ? (params.platform as GameIndexPlatform)
    : 'all';

  const sort = GAME_INDEX_SORTS.includes(params.sort as GameIndexSort)
    ? (params.sort as GameIndexSort)
    : 'plates';

  const parsedPage = Number.parseInt(params.page ?? '1', 10);
  const page =
    Number.isSafeInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  return { q, platform, sort, page };
}

export interface GameIndexPlateRow {
  id: string;
  gameId: number | null;
  gameName: string;
  platform: string;
  votes: number;
  userId: string;
  title: string | null;
  imageUrl: string;
  width: number;
  height: number;
  isSpoiler: boolean;
  createdAt: Date | string;
  platinumDate: Date | string;
}

export interface GameIndexCover {
  id: string;
  imageUrl: string;
  width: number;
  height: number;
}

export interface GameIndexEntry {
  gameId: number;
  name: string;
  plateCount: number;
  hunterCount: number;
  totalVotes: number;
  platforms: PlatformCount[];
  latestAt: Date;
  /** Top-voted non-spoiler plate; null when every plate is spoiler-protected. */
  cover: GameIndexCover | null;
  /** Normalised spellings used for accent/case/edition-insensitive search. */
  searchTerms: string[];
}

function toTime(value: Date | string): number {
  const time =
    typeof value === 'string' ? Date.parse(value) : value.getTime();
  return Number.isNaN(time) ? 0 : time;
}

function compareCover(a: GameIndexPlateRow, b: GameIndexPlateRow): number {
  if (b.votes !== a.votes) return b.votes - a.votes;
  const dateDiff = toTime(b.platinumDate) - toTime(a.platinumDate);
  if (dateDiff !== 0) return dateDiff;
  return b.id.localeCompare(a.id);
}

/**
 * Group published plates into one entry per linked game id. Pure and
 * deterministic so the aggregation can be unit-tested without Postgres.
 */
export function buildGameIndex(rows: GameIndexPlateRow[]): GameIndexEntry[] {
  const linked = new Map<number, GameIndexPlateRow[]>();
  for (const row of rows) {
    if (row.gameId === null) continue;
    const group = linked.get(row.gameId);
    if (group) group.push(row);
    else linked.set(row.gameId, [row]);
  }

  const unlinkedRows = rows.filter((row) => row.gameId === null);
  const entries: GameIndexEntry[] = [];

  for (const [gameId, linkedRows] of linked) {
    const name = pickCanonicalGameName(
      linkedRows.map((row) => ({
        gameName: row.gameName,
        createdAt: row.createdAt,
      })),
    );
    if (!name) continue;

    const canonicalLower = name.trim().toLowerCase();
    const unlinkedMatches = unlinkedRows.filter(
      (row) => row.gameName.trim().toLowerCase() === canonicalLower,
    );
    const plates = [...linkedRows, ...unlinkedMatches];

    const voters = new Set<string>();
    const terms = new Set<string>();
    let totalVotes = 0;
    let latest = 0;

    for (const plate of plates) {
      voters.add(plate.userId);
      totalVotes += plate.votes;
      latest = Math.max(latest, toTime(plate.createdAt));
      const term = normalizeGameName(plate.gameName);
      if (term) terms.add(term);
    }

    const coverPlate = plates
      .filter((plate) => !plate.isSpoiler)
      .sort(compareCover)[0];

    entries.push({
      gameId,
      name,
      plateCount: plates.length,
      hunterCount: voters.size,
      totalVotes,
      platforms: computePlatformBreakdown(
        plates.map((plate) => ({ platform: plate.platform })),
      ),
      latestAt: new Date(latest),
      cover: coverPlate
        ? {
            id: coverPlate.id,
            imageUrl: coverPlate.imageUrl,
            width: coverPlate.width,
            height: coverPlate.height,
          }
        : null,
      searchTerms: [...terms].sort(),
    });
  }

  return entries;
}

function compareBySort(sort: GameIndexSort) {
  return (a: GameIndexEntry, b: GameIndexEntry): number => {
    switch (sort) {
      case 'votes':
        if (b.totalVotes !== a.totalVotes) return b.totalVotes - a.totalVotes;
        if (b.plateCount !== a.plateCount) return b.plateCount - a.plateCount;
        break;
      case 'hunters':
        if (b.hunterCount !== a.hunterCount) {
          return b.hunterCount - a.hunterCount;
        }
        if (b.plateCount !== a.plateCount) return b.plateCount - a.plateCount;
        break;
      case 'recent': {
        const diff = b.latestAt.getTime() - a.latestAt.getTime();
        if (diff !== 0) return diff;
        break;
      }
      case 'name':
        return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
      case 'plates':
      default:
        if (b.plateCount !== a.plateCount) return b.plateCount - a.plateCount;
        if (b.totalVotes !== a.totalVotes) return b.totalVotes - a.totalVotes;
        break;
    }
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  };
}

export interface GameIndexResult {
  items: GameIndexEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

/**
 * Apply search, platform filter, sort and pagination to built entries.
 * Search ignores accents/case/edition suffixes and ranks prefix matches first.
 */
export function queryGameIndex(
  entries: GameIndexEntry[],
  params: GameIndexParams,
): GameIndexResult {
  const query = normalizeGameName(params.q);

  const filtered = entries
    .map((entry) => {
      if (params.platform !== 'all') {
        const hasPlatform = entry.platforms.some(
          (item) => item.platform === params.platform,
        );
        if (!hasPlatform) return null;
      }
      if (query) {
        const terms = entry.searchTerms;
        const starts = terms.some((term) => term.startsWith(query));
        const contains = terms.some((term) => term.includes(query));
        if (!contains) return null;
        return { entry, rank: starts ? 0 : 1 };
      }
      return { entry, rank: 0 };
    })
    .filter(
      (item): item is { entry: GameIndexEntry; rank: number } => item !== null,
    );

  const bySort = compareBySort(params.sort);
  filtered.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return bySort(a.entry, b.entry);
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / GAME_INDEX_PAGE_SIZE));
  const page = Math.min(Math.max(1, params.page), totalPages);
  const start = (page - 1) * GAME_INDEX_PAGE_SIZE;
  const items = filtered
    .slice(start, start + GAME_INDEX_PAGE_SIZE)
    .map((item) => item.entry);

  return {
    items,
    total,
    page,
    pageSize: GAME_INDEX_PAGE_SIZE,
    totalPages,
    hasPrevious: page > 1,
    hasNext: page < totalPages,
  };
}

/** Load every published plate once and aggregate the public games index. */
export async function getGameIndex(
  params: GameIndexParams,
): Promise<GameIndexResult> {
  const rows = await prisma.platinum.findMany({
    where: { moderationStatus: 'PUBLISHED' },
    select: {
      id: true,
      gameId: true,
      gameName: true,
      platform: true,
      votes: true,
      userId: true,
      title: true,
      imageUrl: true,
      width: true,
      height: true,
      isSpoiler: true,
      createdAt: true,
      platinumDate: true,
    },
  });

  return queryGameIndex(buildGameIndex(rows), params);
}

/** Relative path for the games index, omitting default params. */
export function gamesIndexHref(options: {
  q?: string;
  platform?: GameIndexPlatformFilter;
  sort?: GameIndexSort;
  page?: number;
}): string {
  const params = new URLSearchParams();
  const q = options.q?.trim();
  if (q) params.set('q', q);
  if (options.platform && options.platform !== 'all') {
    params.set('platform', options.platform);
  }
  if (options.sort && options.sort !== 'plates') {
    params.set('sort', options.sort);
  }
  if (options.page && options.page > 1) {
    params.set('page', String(options.page));
  }
  const query = params.toString();
  return query ? `/games?${query}` : '/games';
}

export function buildGameIndexJsonLd(options: {
  pageUrl: string;
  entries: { gameId: number; name: string }[];
  gameUrl: (gameId: number) => string;
}): JsonLdData {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Games on Platinum Showcase',
    url: options.pageUrl,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: options.entries.map((entry, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: options.gameUrl(entry.gameId),
        name: entry.name,
      })),
    },
  };
}
