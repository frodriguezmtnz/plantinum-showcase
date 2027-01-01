/**
 * Game index aggregations (`/games`).
 *
 * Plate stats and covers come from our own published platinums; IGDB only
 * adds the cached poster/backdrop and public slug for games linked to it. A
 * game exists in the index when at least one published plate carries a linked
 * id (IGDB wins over RAWG when both are present); completely unlinked plates
 * join by exact case-insensitive name, mirroring `game-pages.ts`.
 */

import { prisma } from '@/lib/prisma';
import {
  sortPlatformCounts,
  type GameRef,
  type PlatformCount,
} from '@/lib/game-pages';
import { linkedGameKey } from '@/lib/game-ref';
import { igdbBackdropUrl, igdbCoverUrl } from '@/lib/igdb';
import { getIgdbGameById } from '@/lib/igdb-games';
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
  igdbId?: number | null;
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

/** Cached IGDB metadata the index needs for one game. */
export interface GameIndexIgdbMeta {
  id: number;
  slug: string;
  name: string;
  coverUrl: string | null;
  backdropUrl: string | null;
}

export interface GameIndexEntry {
  /** Canonical page reference (IGDB slug or legacy RAWG numeric id). */
  ref: GameRef;
  /** RAWG id for legacy entries; null when linked to IGDB. */
  gameId: number | null;
  igdbId: number | null;
  name: string;
  /** IGDB poster/backdrop for linked games; null for RAWG-only entries. */
  igdbCoverUrl: string | null;
  igdbBackdropUrl: string | null;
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
  games: Map<string, IndexAccumulator>,
  unlinkedByKey: Map<string, IndexAccumulator>,
  igdbGames: Map<number, GameIndexIgdbMeta> = new Map(),
): GameIndexEntry[] {
  const entries: GameIndexEntry[] = [];

  for (const [key, linkedAcc] of games) {
    const isIgdb = key.startsWith('igdb:');
    const numericId = Number(key.slice(key.indexOf(':') + 1));
    if (!Number.isInteger(numericId) || numericId <= 0) continue;

    const plateName = pickCanonicalName(linkedAcc.names);
    if (!plateName) continue;

    const meta = isIgdb ? igdbGames.get(numericId) : undefined;
    // An IGDB group without cached metadata has no slug: no page to link to.
    if (isIgdb && !meta) continue;

    const name = meta ? meta.name : plateName;

    const acc = cloneAccumulator(linkedAcc);
    const fallbackKeys = new Set<string>([
      plateName.trim().toLowerCase(),
      ...(meta ? [meta.name.trim().toLowerCase()] : []),
    ]);
    for (const fallbackKey of fallbackKeys) {
      const unlinkedMatch = unlinkedByKey.get(fallbackKey);
      if (unlinkedMatch) mergeInto(acc, unlinkedMatch);
    }

    const terms = new Set<string>();
    for (const rawName of acc.names.keys()) {
      const term = normalizeGameName(rawName);
      if (term) terms.add(term);
    }
    const displayTerm = normalizeGameName(name);
    if (displayTerm) terms.add(displayTerm);

    entries.push({
      ref: isIgdb
        ? { source: 'igdb', slug: meta!.slug }
        : { source: 'rawg', gameId: numericId },
      gameId: isIgdb ? null : numericId,
      igdbId: isIgdb ? numericId : null,
      name,
      igdbCoverUrl: meta?.coverUrl ?? null,
      igdbBackdropUrl: meta?.backdropUrl ?? null,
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
 * Group published plates into one entry per linked game (IGDB id winning
 * over RAWG id). Pure and deterministic so the aggregation can be
 * unit-tested without Postgres.
 */
export function buildGameIndex(
  rows: GameIndexPlateRow[],
  igdbGames: Map<number, GameIndexIgdbMeta> = new Map(),
): GameIndexEntry[] {
  const games = new Map<string, IndexAccumulator>();
  const unlinked = new Map<string, IndexAccumulator>();

  for (const row of rows) {
    let acc: IndexAccumulator;
    const key = linkedGameKey(row);
    if (key === null) {
      const nameKey = row.gameName.trim().toLowerCase();
      acc = unlinked.get(nameKey) ?? emptyAccumulator();
      unlinked.set(nameKey, acc);
    } else {
      acc = games.get(key) ?? emptyAccumulator();
      games.set(key, acc);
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

  return finalizeIndex(games, unlinked, igdbGames);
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
  hasNext: boolean;
}

function filterAndSortGameIndex(
  entries: GameIndexEntry[],
  params: GameIndexParams,
): { entry: GameIndexEntry; rank: number }[] {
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
  return filtered;
}

/**
 * Apply search, platform filter, sort and single-page pagination to built
 * entries (used by the "Load more" action). Search ignores accents/case/edition
 * suffixes and ranks prefix matches first.
 */
export function queryGameIndex(
  entries: GameIndexEntry[],
  params: GameIndexParams,
): GameIndexResult {
  const filtered = filterAndSortGameIndex(entries, params);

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
    hasNext: page < totalPages,
  };
}

/**
 * First `page` pages accumulated (used by /games so reloading or opening a
 * shared `?page=N` link renders the same list the visitor loaded with clicks).
 */
export function queryGameIndexCumulative(
  entries: GameIndexEntry[],
  params: GameIndexParams,
): GameIndexResult {
  const filtered = filterAndSortGameIndex(entries, params);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / GAME_INDEX_PAGE_SIZE));
  const page = Math.min(Math.max(1, params.page), totalPages);
  const items = filtered
    .slice(0, page * GAME_INDEX_PAGE_SIZE)
    .map((item) => item.entry);

  return {
    items,
    total,
    page,
    pageSize: GAME_INDEX_PAGE_SIZE,
    totalPages,
    hasNext: page < totalPages,
  };
}

// Linked groups are keyed by canonical identity: `igdb:<id>` when igdbId is
// set (IGDB wins), otherwise `rawg:<id>`. The SQL builds the same key.

interface LinkedStatsRow {
  key: string;
  plateCount: number;
  totalVotes: number;
  latestAt: Date | string;
}

interface LinkedPlatformRow {
  key: string;
  platform: string;
  count: number;
}

interface LinkedUserRow {
  key: string;
  userId: string;
}

interface LinkedNameRow {
  key: string;
  gameName: string;
  count: number;
  latestAt: Date | string;
}

interface LinkedCoverRow {
  key: string;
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
      SELECT CASE WHEN "igdbId" IS NOT NULL
                  THEN 'igdb:' || "igdbId"::text
                  ELSE 'rawg:' || "gameId"::text END AS "key",
             COUNT(*)::int AS "plateCount",
             COALESCE(SUM("votes"), 0)::int AS "totalVotes",
             MAX("createdAt") AS "latestAt"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND ("igdbId" IS NOT NULL OR "gameId" IS NOT NULL)
      GROUP BY 1
    `,
    prisma.$queryRaw<LinkedPlatformRow[]>`
      SELECT CASE WHEN "igdbId" IS NOT NULL
                  THEN 'igdb:' || "igdbId"::text
                  ELSE 'rawg:' || "gameId"::text END AS "key",
             "platform", COUNT(*)::int AS "count"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND ("igdbId" IS NOT NULL OR "gameId" IS NOT NULL)
      GROUP BY 1, "platform"
    `,
    prisma.$queryRaw<LinkedUserRow[]>`
      SELECT DISTINCT CASE WHEN "igdbId" IS NOT NULL
                           THEN 'igdb:' || "igdbId"::text
                           ELSE 'rawg:' || "gameId"::text END AS "key",
                      "userId"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND ("igdbId" IS NOT NULL OR "gameId" IS NOT NULL)
    `,
    prisma.$queryRaw<LinkedNameRow[]>`
      SELECT CASE WHEN "igdbId" IS NOT NULL
                  THEN 'igdb:' || "igdbId"::text
                  ELSE 'rawg:' || "gameId"::text END AS "key",
             "gameName",
             COUNT(*)::int AS "count",
             MAX("createdAt") AS "latestAt"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND ("igdbId" IS NOT NULL OR "gameId" IS NOT NULL)
      GROUP BY 1, "gameName"
    `,
    prisma.$queryRaw<LinkedCoverRow[]>`
      SELECT DISTINCT ON (
               CASE WHEN "igdbId" IS NOT NULL
                    THEN 'igdb:' || "igdbId"::text
                    ELSE 'rawg:' || "gameId"::text END
             )
             CASE WHEN "igdbId" IS NOT NULL
                  THEN 'igdb:' || "igdbId"::text
                  ELSE 'rawg:' || "gameId"::text END AS "key",
             "id", "imageUrl", "width", "height", "votes", "platinumDate"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND ("igdbId" IS NOT NULL OR "gameId" IS NOT NULL)
        AND "isSpoiler" = false
      ORDER BY 1, "votes" DESC, "platinumDate" DESC, "id" DESC
    `,
    prisma.$queryRaw<UnlinkedStatsRow[]>`
      SELECT "gameName",
             COUNT(*)::int AS "plateCount",
             COALESCE(SUM("votes"), 0)::int AS "totalVotes",
             MAX("createdAt") AS "latestAt"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND "gameId" IS NULL AND "igdbId" IS NULL
      GROUP BY "gameName"
    `,
    prisma.$queryRaw<UnlinkedPlatformRow[]>`
      SELECT "gameName", "platform", COUNT(*)::int AS "count"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND "gameId" IS NULL AND "igdbId" IS NULL
      GROUP BY "gameName", "platform"
    `,
    prisma.$queryRaw<UnlinkedUserRow[]>`
      SELECT DISTINCT "gameName", "userId"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND "gameId" IS NULL AND "igdbId" IS NULL
    `,
    prisma.$queryRaw<UnlinkedCoverRow[]>`
      SELECT DISTINCT ON ("gameName")
             "gameName", "id", "imageUrl", "width", "height", "votes",
             "platinumDate"
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
        AND "gameId" IS NULL AND "igdbId" IS NULL
        AND "isSpoiler" = false
      ORDER BY "gameName", "votes" DESC, "platinumDate" DESC, "id" DESC
    `,
  ]);

  const games = new Map<string, IndexAccumulator>();
  const linkedAcc = (key: string): IndexAccumulator => {
    let acc = games.get(key);
    if (!acc) {
      acc = emptyAccumulator();
      games.set(key, acc);
    }
    return acc;
  };

  for (const row of linkedStats) {
    const acc = linkedAcc(row.key);
    acc.plateCount = Number(row.plateCount);
    acc.totalVotes = Number(row.totalVotes);
    acc.latestTime = toTime(row.latestAt);
  }
  for (const row of linkedPlatforms) {
    const acc = linkedAcc(row.key);
    acc.platformCounts.set(row.platform, Number(row.count));
  }
  for (const row of linkedUsers) {
    linkedAcc(row.key).userIds.add(row.userId);
  }
  for (const row of linkedNames) {
    const acc = linkedAcc(row.key);
    const latestTime = toTime(row.latestAt);
    addNameStat(acc, row.gameName, Number(row.count), latestTime);
    // The game's newest activity includes every spelling, not only the
    // canonical one (stats.latestAt already does this, but names can carry
    // rows whose plate was the max in its own spelling).
    acc.latestTime = Math.max(acc.latestTime, latestTime);
  }
  for (const row of linkedCovers) {
    addCover(linkedAcc(row.key), {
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

  const igdbIds = [...games.keys()]
    .filter((key) => key.startsWith('igdb:'))
    .map((key) => Number(key.slice('igdb:'.length)))
    .filter((id) => Number.isInteger(id) && id > 0);
  const igdbGames = new Map<number, GameIndexIgdbMeta>();
  if (igdbIds.length > 0) {
    const rows = await prisma.igdbGame.findMany({
      where: { id: { in: igdbIds } },
      select: {
        id: true,
        slug: true,
        name: true,
        coverImageId: true,
        backdropImageId: true,
      },
    });
    for (const row of rows) {
      igdbGames.set(row.id, {
        id: row.id,
        slug: row.slug,
        name: row.name,
        coverUrl: igdbCoverUrl(row.coverImageId),
        backdropUrl: igdbBackdropUrl(row.backdropImageId),
      });
    }
  }

  // A plate can carry an igdbId whose metadata row was never cached (IGDB was
  // down at upload time). Resolve those best-effort before finalizing so a
  // transient upstream failure never hides an otherwise valid game from
  // `/games`; groups still missing meta stay out (there is no slug to link).
  const missingIgdbIds = igdbIds.filter((id) => !igdbGames.has(id));
  if (missingIgdbIds.length > 0) {
    const resolved = await Promise.all(
      missingIgdbIds.map(async (id) => ({ id, view: await getIgdbGameById(id) })),
    );
    for (const { id, view } of resolved) {
      if (!view) continue;
      igdbGames.set(id, {
        id: view.id,
        slug: view.slug,
        name: view.name,
        coverUrl: view.coverUrl,
        backdropUrl: view.backdropUrl,
      });
    }
  }

  return finalizeIndex(games, unlinked, igdbGames);
}

/** Cached, aggregated entries for every public game. */
export async function getGameIndexEntries(): Promise<GameIndexEntry[]> {
  // Tests (vitest) run outside Next's request context: hit Postgres directly
  // so the real SQL aggregation is exercised without the data cache.
  if (process.env.NODE_ENV === 'test') return computeGameIndexEntries();

  const { loadCachedGameIndexEntries } = await import('@/lib/game-index-cache');
  return loadCachedGameIndexEntries();
}

/** Aggregate the public games index (cached) and return one page. */
export async function getGameIndex(
  params: GameIndexParams,
): Promise<GameIndexResult> {
  return queryGameIndex(await getGameIndexEntries(), params);
}

/** Aggregate the public games index (cached), accumulating pages 1..N. */
export async function getGameIndexCumulative(
  params: GameIndexParams,
): Promise<GameIndexResult> {
  return queryGameIndexCumulative(await getGameIndexEntries(), params);
}

export function buildGameIndexJsonLd(options: {
  pageUrl: string;
  entries: { ref: GameRef; name: string }[];
  gameUrl: (ref: GameRef) => string;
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
        url: options.gameUrl(entry.ref),
        name: entry.name,
      })),
    },
  };
}
