/**
 * Game index aggregations (`/games`).
 *
 * Everything here comes from our own published platinums: no external API,
 * no third-party artwork or copy. A game exists in the index when at least one
 * published plate carries its RAWG `gameId`; unlinked plates join by exact
 * case-insensitive name, mirroring the game page rules in `game-pages.ts`.
 */

import { prisma } from '@/lib/prisma';
import { sortPlatformCounts, type PlatformCount } from '@/lib/game-pages';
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

interface CoverCandidate extends GameIndexCover {
  votes: number;
  platinumDate: Date | string;
}

function compareCover(a: CoverCandidate, b: CoverCandidate): number {
  if (b.votes !== a.votes) return b.votes - a.votes;
  const dateDiff = toTime(b.platinumDate) - toTime(a.platinumDate);
  if (dateDiff !== 0) return dateDiff;
  return b.id.localeCompare(a.id);
}

interface NameStat {
  count: number;
  latestTime: number;
}

/**
 * Accumulator for one game (or one unlinked-name bucket). Both the pure row
 * adapter and the SQL loader fill the same shape so canonical naming, the
 * exact-name fallback and cover selection live in one place.
 */
interface IndexAccumulator {
  plateCount: number;
  totalVotes: number;
  latestTime: number;
  userIds: Set<string>;
  platformCounts: Map<string, number>;
  names: Map<string, NameStat>;
  cover: CoverCandidate | null;
}

function emptyAccumulator(): IndexAccumulator {
  return {
    plateCount: 0,
    totalVotes: 0,
    latestTime: 0,
    userIds: new Set<string>(),
    platformCounts: new Map<string, number>(),
    names: new Map<string, NameStat>(),
    cover: null,
  };
}

function cloneAccumulator(source: IndexAccumulator): IndexAccumulator {
  return {
    plateCount: source.plateCount,
    totalVotes: source.totalVotes,
    latestTime: source.latestTime,
    userIds: new Set(source.userIds),
    platformCounts: new Map(source.platformCounts),
    names: new Map(
      [...source.names].map(([name, stat]) => [name, { ...stat }]),
    ),
    cover: source.cover,
  };
}

function addNameStat(
  acc: IndexAccumulator,
  rawName: string,
  count: number,
  latestTime: number,
) {
  const name = rawName.trim();
  if (!name) return;
  const existing = acc.names.get(name);
  if (existing) {
    existing.count += count;
    existing.latestTime = Math.max(existing.latestTime, latestTime);
  } else {
    acc.names.set(name, { count, latestTime });
  }
}

function addCover(acc: IndexAccumulator, candidate: CoverCandidate) {
  if (!acc.cover || compareCover(candidate, acc.cover) < 0) {
    acc.cover = candidate;
  }
}

function mergeInto(target: IndexAccumulator, source: IndexAccumulator) {
  target.plateCount += source.plateCount;
  target.totalVotes += source.totalVotes;
  target.latestTime = Math.max(target.latestTime, source.latestTime);
  for (const userId of source.userIds) target.userIds.add(userId);
  for (const [platform, count] of source.platformCounts) {
    target.platformCounts.set(
      platform,
      (target.platformCounts.get(platform) ?? 0) + count,
    );
  }
  for (const [name, stat] of source.names) {
    addNameStat(target, name, stat.count, stat.latestTime);
  }
  if (source.cover) addCover(target, source.cover);
}

/**
 * Canonical title for a game: the spelling used by the most linked plates.
 * Ties go to the group with the most recently created plate, then to the
 * alphabetically first spelling (same rules as `pickCanonicalGameName`).
 */
function pickCanonicalName(names: Map<string, NameStat>): string | null {
  let winner: { name: string; stat: NameStat } | null = null;
  for (const [name, stat] of names) {
    if (
      !winner ||
      stat.count > winner.stat.count ||
      (stat.count === winner.stat.count &&
        stat.latestTime > winner.stat.latestTime) ||
      (stat.count === winner.stat.count &&
        stat.latestTime === winner.stat.latestTime &&
        name.localeCompare(winner.name) < 0)
    ) {
      winner = { name, stat };
    }
  }
  return winner?.name ?? null;
}

function finalizeIndex(
  games: Map<number, IndexAccumulator>,
  unlinkedByKey: Map<string, IndexAccumulator>,
): GameIndexEntry[] {
  const entries: GameIndexEntry[] = [];

  for (const [gameId, linkedAcc] of games) {
    const name = pickCanonicalName(linkedAcc.names);
    if (!name) continue;

    const acc = cloneAccumulator(linkedAcc);
    const unlinkedMatch = unlinkedByKey.get(name.trim().toLowerCase());
    if (unlinkedMatch) mergeInto(acc, unlinkedMatch);

    const terms = new Set<string>();
    for (const rawName of acc.names.keys()) {
      const term = normalizeGameName(rawName);
      if (term) terms.add(term);
    }

    entries.push({
      gameId,
      name,
      plateCount: acc.plateCount,
      hunterCount: acc.userIds.size,
      totalVotes: acc.totalVotes,
      platforms: sortPlatformCounts(acc.platformCounts),
      latestAt: new Date(acc.latestTime),
      cover: acc.cover
        ? {
            id: acc.cover.id,
            imageUrl: acc.cover.imageUrl,
            width: acc.cover.width,
            height: acc.cover.height,
          }
        : null,
      searchTerms: [...terms].sort(),
    });
  }

  return entries;
}

/**
 * Group published plates into one entry per linked game id. Pure and
 * deterministic so the aggregation can be unit-tested without Postgres.
 */
export function buildGameIndex(rows: GameIndexPlateRow[]): GameIndexEntry[] {
  const games = new Map<number, IndexAccumulator>();
  const unlinked = new Map<string, IndexAccumulator>();

  for (const row of rows) {
    let acc: IndexAccumulator;
    if (row.gameId === null) {
      const key = row.gameName.trim().toLowerCase();
      acc = unlinked.get(key) ?? emptyAccumulator();
      unlinked.set(key, acc);
    } else {
      acc = games.get(row.gameId) ?? emptyAccumulator();
      games.set(row.gameId, acc);
    }

    const createdAt = toTime(row.createdAt);
    acc.plateCount += 1;
    acc.totalVotes += row.votes;
    acc.latestTime = Math.max(acc.latestTime, createdAt);
    acc.userIds.add(row.userId);
    acc.platformCounts.set(
      row.platform,
      (acc.platformCounts.get(row.platform) ?? 0) + 1,
    );
    addNameStat(acc, row.gameName, 1, createdAt);
    if (!row.isSpoiler) {
      addCover(acc, {
        id: row.id,
        imageUrl: row.imageUrl,
        width: row.width,
        height: row.height,
        votes: row.votes,
        platinumDate: row.platinumDate,
      });
    }
  }

  return finalizeIndex(games, unlinked);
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

interface LinkedStatsRow {
  gameId: number;
  plateCount: number;
  totalVotes: number;
  latestAt: Date | string;
}

interface LinkedPlatformRow {
  gameId: number;
  platform: string;
  count: number;
}

interface LinkedUserRow {
  gameId: number;
  userId: string;
}

interface LinkedNameRow {
  gameId: number;
  gameName: string;
  count: number;
  latestAt: Date | string;
}

interface LinkedCoverRow {
  gameId: number;
  id: string;
  imageUrl: string;
  width: number;
  height: number;
  votes: number;
  platinumDate: Date | string;
}

interface UnlinkedStatsRow {
  gameName: string;
  plateCount: number;
  totalVotes: number;
  latestAt: Date | string;
}

interface UnlinkedPlatformRow {
  gameName: string;
  platform: string;
  count: number;
}

interface UnlinkedUserRow {
  gameName: string;
  userId: string;
}

interface UnlinkedCoverRow {
  gameName: string;
  id: string;
  imageUrl: string;
  width: number;
  height: number;
  votes: number;
  platinumDate: Date | string;
}

/**
 * Aggregate published plates in Postgres (one compact row per group instead
 * of loading every plate) and assemble the same entries the pure row adapter
 * builds. Unlinked plates stay grouped by exact raw name until JS trims and
 * lowercases them, preserving the exact-name fallback rules.
 */
export async function computeGameIndexEntries(): Promise<GameIndexEntry[]> {
  const [
    linkedStats,
    linkedPlatforms,
    linkedUsers,
    linkedNames,
    linkedCovers,
    unlinkedStats,
    unlinkedPlatforms,
    unlinkedUsers,
    unlinkedCovers,
  ] = await Promise.all([
    prisma.$queryRaw<LinkedStatsRow[]>`
      SELECT "gameId",
             COUNT(*)::int AS "plateCount",
             COALESCE(SUM("votes"), 0)::int AS "totalVotes",
             MAX("createdAt") AS "latestAt"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED' AND "gameId" IS NOT NULL
      GROUP BY "gameId"
    `,
    prisma.$queryRaw<LinkedPlatformRow[]>`
      SELECT "gameId", "platform", COUNT(*)::int AS "count"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED' AND "gameId" IS NOT NULL
      GROUP BY "gameId", "platform"
    `,
    prisma.$queryRaw<LinkedUserRow[]>`
      SELECT DISTINCT "gameId", "userId"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED' AND "gameId" IS NOT NULL
    `,
    prisma.$queryRaw<LinkedNameRow[]>`
      SELECT "gameId", "gameName",
             COUNT(*)::int AS "count",
             MAX("createdAt") AS "latestAt"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED' AND "gameId" IS NOT NULL
      GROUP BY "gameId", "gameName"
    `,
    prisma.$queryRaw<LinkedCoverRow[]>`
      SELECT DISTINCT ON ("gameId")
             "gameId", "id", "imageUrl", "width", "height", "votes",
             "platinumDate"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND "gameId" IS NOT NULL
        AND "isSpoiler" = false
      ORDER BY "gameId", "votes" DESC, "platinumDate" DESC, "id" DESC
    `,
    prisma.$queryRaw<UnlinkedStatsRow[]>`
      SELECT "gameName",
             COUNT(*)::int AS "plateCount",
             COALESCE(SUM("votes"), 0)::int AS "totalVotes",
             MAX("createdAt") AS "latestAt"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED' AND "gameId" IS NULL
      GROUP BY "gameName"
    `,
    prisma.$queryRaw<UnlinkedPlatformRow[]>`
      SELECT "gameName", "platform", COUNT(*)::int AS "count"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED' AND "gameId" IS NULL
      GROUP BY "gameName", "platform"
    `,
    prisma.$queryRaw<UnlinkedUserRow[]>`
      SELECT DISTINCT "gameName", "userId"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED' AND "gameId" IS NULL
    `,
    prisma.$queryRaw<UnlinkedCoverRow[]>`
      SELECT DISTINCT ON ("gameName")
             "gameName", "id", "imageUrl", "width", "height", "votes",
             "platinumDate"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND "gameId" IS NULL
        AND "isSpoiler" = false
      ORDER BY "gameName", "votes" DESC, "platinumDate" DESC, "id" DESC
    `,
  ]);

  const games = new Map<number, IndexAccumulator>();
  const linkedAcc = (gameId: number): IndexAccumulator => {
    let acc = games.get(gameId);
    if (!acc) {
      acc = emptyAccumulator();
      games.set(gameId, acc);
    }
    return acc;
  };

  for (const row of linkedStats) {
    const acc = linkedAcc(Number(row.gameId));
    acc.plateCount = Number(row.plateCount);
    acc.totalVotes = Number(row.totalVotes);
    acc.latestTime = toTime(row.latestAt);
  }
  for (const row of linkedPlatforms) {
    const acc = linkedAcc(Number(row.gameId));
    acc.platformCounts.set(row.platform, Number(row.count));
  }
  for (const row of linkedUsers) {
    linkedAcc(Number(row.gameId)).userIds.add(row.userId);
  }
  for (const row of linkedNames) {
    const acc = linkedAcc(Number(row.gameId));
    const latestTime = toTime(row.latestAt);
    addNameStat(acc, row.gameName, Number(row.count), latestTime);
    // The game's newest activity includes every spelling, not only the
    // canonical one (stats.latestAt already does this, but names can carry
    // rows whose plate was the max in its own spelling).
    acc.latestTime = Math.max(acc.latestTime, latestTime);
  }
  for (const row of linkedCovers) {
    addCover(linkedAcc(Number(row.gameId)), {
      id: row.id,
      imageUrl: row.imageUrl,
      width: row.width,
      height: row.height,
      votes: row.votes,
      platinumDate: row.platinumDate,
    });
  }

  const unlinked = new Map<string, IndexAccumulator>();
  const unlinkedAcc = (rawName: string): IndexAccumulator => {
    const key = rawName.trim().toLowerCase();
    let acc = unlinked.get(key);
    if (!acc) {
      acc = emptyAccumulator();
      unlinked.set(key, acc);
    }
    return acc;
  };

  for (const row of unlinkedStats) {
    const acc = unlinkedAcc(row.gameName);
    const latestTime = toTime(row.latestAt);
    acc.plateCount += Number(row.plateCount);
    acc.totalVotes += Number(row.totalVotes);
    acc.latestTime = Math.max(acc.latestTime, latestTime);
    addNameStat(acc, row.gameName, Number(row.plateCount), latestTime);
  }
  for (const row of unlinkedPlatforms) {
    const acc = unlinkedAcc(row.gameName);
    acc.platformCounts.set(
      row.platform,
      (acc.platformCounts.get(row.platform) ?? 0) + Number(row.count),
    );
  }
  for (const row of unlinkedUsers) {
    unlinkedAcc(row.gameName).userIds.add(row.userId);
  }
  for (const row of unlinkedCovers) {
    addCover(unlinkedAcc(row.gameName), {
      id: row.id,
      imageUrl: row.imageUrl,
      width: row.width,
      height: row.height,
      votes: row.votes,
      platinumDate: row.platinumDate,
    });
  }

  return finalizeIndex(games, unlinked);
}

/** Cached, aggregated entries for every public game. */
export async function getGameIndexEntries(): Promise<GameIndexEntry[]> {
  // Tests (vitest) run outside Next's request context: hit Postgres directly
  // so the real SQL aggregation is exercised without the data cache.
  if (process.env.NODE_ENV === 'test') return computeGameIndexEntries();

  const { loadCachedGameIndexEntries } = await import('@/lib/game-index-cache');
  return loadCachedGameIndexEntries();
}

/** Aggregate the public games index (cached) and apply the query params. */
export async function getGameIndex(
  params: GameIndexParams,
): Promise<GameIndexResult> {
  return queryGameIndex(await getGameIndexEntries(), params);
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
