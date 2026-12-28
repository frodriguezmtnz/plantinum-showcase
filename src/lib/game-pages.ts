import { prisma } from '@/lib/prisma';
import {
  attachVoteStatus,
  getUsersByIds,
  toUserView,
  type PlatinumPageItem,
  type PlatinumRecord,
  type User,
} from '@/lib/data';
import type { JsonLdData } from '@/lib/json-ld';
import type { Prisma } from '@/generated/prisma/client';
import { getCurrentPeriod, shiftPeriod } from '@/lib/period';
import {
  gamePath,
  linkedGameKey,
  parseGameSegment,
  type GameRef,
} from '@/lib/game-ref';
import {
  getCachedIgdbGameBySlug,
  getCachedIgdbGamesByIds,
  getIgdbGameById,
  resolveIgdbSlug,
  type IgdbGameView,
} from '@/lib/igdb-games';

export {
  MAX_GAME_ID,
  gamePath,
  parseGameId,
  parseGameSegment,
  parseIgdbSlug,
  type GameRef,
} from '@/lib/game-ref';

export const GAME_PAGE_LATEST_LIMIT = 24;
export const GAME_PAGE_TOP_LIMIT = 6;
export const GAME_PAGE_HUNTER_LIMIT = 8;
export const GAME_PAGE_OTHER_LIMIT = 5;
export const GAME_ACTIVITY_MONTHS = 12;

const PUBLISHED_ONLY = { moderationStatus: 'PUBLISHED' as const };

const PLATFORM_ORDER = ['PS5', 'PS4', 'PS3'];

export interface GameNameRow {
  gameName: string;
  createdAt: Date | string;
}

/**
 * Canonical title for a game: the spelling used by the most linked plates.
 * Ties go to the group with the most recently created plate, so the newest
 * naming wins without inventing a title that no plate uses.
 */
export function pickCanonicalGameName(rows: GameNameRow[]): string | null {
  if (rows.length === 0) return null;

  const groups = new Map<string, { count: number; latestTime: number }>();

  for (const row of rows) {
    const name = row.gameName.trim();
    if (!name) continue;
    const time =
      typeof row.createdAt === 'string'
        ? Date.parse(row.createdAt)
        : row.createdAt.getTime();
    const existing = groups.get(name);
    if (!existing) {
      groups.set(name, { count: 1, latestTime: time });
      continue;
    }
    existing.count += 1;
    if (time > existing.latestTime) existing.latestTime = time;
  }

  let winner: { name: string; count: number; latestTime: number } | null = null;
  for (const [name, group] of groups) {
    if (
      !winner ||
      group.count > winner.count ||
      (group.count === winner.count && group.latestTime > winner.latestTime) ||
      (group.count === winner.count &&
        group.latestTime === winner.latestTime &&
        name.localeCompare(winner.name) < 0)
    ) {
      winner = { name, ...group };
    }
  }

  return winner?.name ?? null;
}

export interface PlatformCount {
  platform: string;
  count: number;
}

/** Sort platform counts: biggest first, PS5/PS4/PS3 order as tie-break. */
export function sortPlatformCounts(
  counts: Iterable<[string, number]>,
): PlatformCount[] {
  return [...counts]
    .map(([platform, count]) => ({ platform, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const aIndex = PLATFORM_ORDER.indexOf(a.platform);
      const bIndex = PLATFORM_ORDER.indexOf(b.platform);
      if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
      if (aIndex !== -1) return -1;
      if (bIndex !== -1) return 1;
      return a.platform.localeCompare(b.platform);
    });
}

/** Platform split, biggest first with the site's PS5/PS4/PS3 order as tie-break. */
export function computePlatformBreakdown(
  rows: { platform: string }[],
): PlatformCount[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    counts.set(row.platform, (counts.get(row.platform) ?? 0) + 1);
  }
  return sortPlatformCounts(counts);
}

export interface HunterRankRow {
  userId: string;
  plateCount: number;
  votes: number;
}

/** Top hunters for one game by votes earned across their plates, deterministic ties. */
export function rankGameHunters(
  rows: HunterRankRow[],
  limit: number = GAME_PAGE_HUNTER_LIMIT,
): HunterRankRow[] {
  return [...rows]
    .sort((a, b) => {
      if (b.votes !== a.votes) return b.votes - a.votes;
      if (b.plateCount !== a.plateCount) return b.plateCount - a.plateCount;
      return a.userId.localeCompare(b.userId);
    })
    .slice(0, Math.max(0, limit));
}

export interface GameHunter extends HunterRankRow {
  user: User;
}

export interface GameActivityMonth {
  key: string;
  count: number;
}

const ACTIVITY_PERIOD_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
});

function activityPeriodKey(value: Date | string): string | null {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return ACTIVITY_PERIOD_FORMATTER.format(date);
}

/**
 * Zero-filled monthly counts for the last 12 Europe/Madrid periods
 * (oldest first), mirroring the profile pace window. `platinumDate` is the
 * day the hunter earned the platinum, which is what the board celebrates.
 */
export function buildGameActivity(
  dates: (Date | string)[],
  now: Date = new Date(),
): GameActivityMonth[] {
  const current = getCurrentPeriod(now);
  const months: GameActivityMonth[] = Array.from(
    { length: GAME_ACTIVITY_MONTHS },
    (_, index) => ({
      key: shiftPeriod(current, index - (GAME_ACTIVITY_MONTHS - 1)),
      count: 0,
    }),
  );
  const byKey = new Map(months.map((month) => [month.key, month]));

  for (const date of dates) {
    const key = activityPeriodKey(date);
    if (!key) continue;
    const bucket = byKey.get(key);
    if (bucket) bucket.count += 1;
  }

  return months;
}

export interface OtherGameRow {
  gameId: number | null;
  igdbId?: number | null;
  gameName: string;
  votes: number;
  createdAt: Date | string;
}

export interface OtherGameEntry {
  ref: GameRef;
  name: string;
  plateCount: number;
  totalVotes: number;
}

/**
 * Other public games for the sidebar, ranked by published plate count then
 * votes. IGDB-linked plates use their IGDB slug and name; RAWG-linked ones
 * keep their numeric id. Unlinked rows are skipped (they have no game page),
 * as are IGDB groups whose cached metadata is missing.
 */
export function pickOtherGames(
  rows: OtherGameRow[],
  exclude: GameRef | number,
  limit: number = GAME_PAGE_OTHER_LIMIT,
  igdbGames: Map<number, IgdbGameView> = new Map(),
): OtherGameEntry[] {
  const excludeKey =
    typeof exclude === 'number'
      ? `rawg:${exclude}`
      : exclude.source === 'rawg'
        ? `rawg:${exclude.gameId}`
        : null;
  const excludeIgdbSlug = typeof exclude === 'number' ? null : exclude.source === 'igdb' ? exclude.slug : null;

  const byGame = new Map<string, OtherGameRow[]>();
  for (const row of rows) {
    const key = linkedGameKey(row);
    if (key === null || (excludeKey !== null && key === excludeKey)) continue;
    const group = byGame.get(key);
    if (group) group.push(row);
    else byGame.set(key, [row]);
  }

  const entries: OtherGameEntry[] = [];
  for (const [key, gameRows] of byGame) {
    const plateName = pickCanonicalGameName(
      gameRows.map((row) => ({
        gameName: row.gameName,
        createdAt: row.createdAt,
      })),
    );
    if (!plateName) continue;

    let ref: GameRef;
    let name = plateName;
    if (key.startsWith('igdb:')) {
      const igdbId = Number(key.slice('igdb:'.length));
      const meta = igdbGames.get(igdbId);
      if (!meta) continue;
      if (excludeIgdbSlug !== null && meta.slug === excludeIgdbSlug) continue;
      ref = { source: 'igdb', slug: meta.slug };
      name = meta.name;
    } else {
      const gameId = Number(key.slice('rawg:'.length));
      ref = { source: 'rawg', gameId };
    }

    entries.push({
      ref,
      name,
      plateCount: gameRows.length,
      totalVotes: gameRows.reduce((sum, row) => sum + row.votes, 0),
    });
  }

  return entries
    .sort((a, b) => {
      if (b.plateCount !== a.plateCount) return b.plateCount - a.plateCount;
      if (b.totalVotes !== a.totalVotes) return b.totalVotes - a.totalVotes;
      return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    })
    .slice(0, Math.max(0, limit));
}

export interface GamePageData {
  /** Canonical reference of the page (IGDB slug or RAWG numeric id). */
  ref: GameRef;
  /** RAWG id for legacy pages; null on IGDB pages. */
  gameId: number | null;
  /** IGDB id for IGDB pages; null on legacy RAWG pages. */
  igdbId: number | null;
  name: string;
  /** IGDB metadata (slug, cover, backdrop) on IGDB pages; null on RAWG ones. */
  igdb: IgdbGameView | null;
  plateCount: number;
  hunterCount: number;
  totalVotes: number;
  averageVotes: number;
  firstSharedAt: Date | null;
  latestSharedAt: Date | null;
  activity: GameActivityMonth[];
  platforms: PlatformCount[];
  topHunters: GameHunter[];
  topPlates: PlatinumPageItem[];
  latestPlates: PlatinumPageItem[];
}

/** Only the columns the card, vote state and author mapping need. */
const GAME_PLATE_SELECT = {
  id: true,
  hash: true,
  title: true,
  gameName: true,
  gameId: true,
  igdbId: true,
  platform: true,
  platinumDate: true,
  isSpoiler: true,
  userId: true,
  votes: true,
  monthlyVotes: true,
  monthlyVotesMonth: true,
  imageUrl: true,
  imageHint: true,
  width: true,
  height: true,
  comment: true,
  moderationStatus: true,
} as const;

/**
 * Aggregated public page for one game (IGDB slug or legacy RAWG id). The game
 * identity is the linked id plus an exact case-insensitive name fallback for
 * completely unlinked plates (`gameId` and `igdbId` null), so two different
 * games with the same title can never merge. IGDB wins when a plate carries
 * both ids. Everything is computed from PUBLISHED plates only.
 */
export async function getGamePage(
  game: GameRef | number,
  currentUserId?: string,
  now: Date = new Date(),
): Promise<GamePageData | null> {
  const ref: GameRef =
    typeof game === 'number' ? { source: 'rawg', gameId: game } : game;

  let linkedRows: { gameName: string; createdAt: Date }[];
  let where: Prisma.PlatinumWhereInput;
  let name: string;
  let igdb: IgdbGameView | null = null;
  let gameId: number | null = null;
  let igdbId: number | null = null;

  if (ref.source === 'rawg') {
    gameId = ref.gameId;
    linkedRows = await prisma.platinum.findMany({
      where: { ...PUBLISHED_ONLY, gameId, igdbId: null },
      select: { gameName: true, createdAt: true },
    });
    if (linkedRows.length === 0) return null;

    const canonical = pickCanonicalGameName(linkedRows);
    if (!canonical) return null;
    name = canonical;
    where = {
      ...PUBLISHED_ONLY,
      OR: [
        { gameId, igdbId: null },
        {
          gameId: null,
          igdbId: null,
          gameName: { equals: canonical, mode: 'insensitive' as const },
        },
      ],
    };
  } else {
    igdb = await getCachedIgdbGameBySlug(ref.slug);
    if (!igdb) return null;
    igdbId = igdb.id;
    linkedRows = await prisma.platinum.findMany({
      where: { ...PUBLISHED_ONLY, igdbId: igdb.id },
      select: { gameName: true, createdAt: true },
    });
    if (linkedRows.length === 0) return null;

    name = igdb.name;
    const plateName = pickCanonicalGameName(linkedRows);
    const fallbackNames = [plateName, igdb.name].filter(
      (value): value is string => Boolean(value),
    );
    const unlinkedMatches = [...new Set(fallbackNames)].map((candidate) => ({
      gameId: null,
      igdbId: null,
      gameName: { equals: candidate, mode: 'insensitive' as const },
    }));
    where = {
      ...PUBLISHED_ONLY,
      OR: [{ igdbId: igdb.id }, ...unlinkedMatches],
    };
  }

  const [
    totals,
    platformGroups,
    hunterGroups,
    topRecords,
    latestRecords,
    activityRows,
  ] = await Promise.all([
    prisma.platinum.aggregate({
      where,
      _count: { _all: true },
      _sum: { votes: true },
    }),
    prisma.platinum.groupBy({
      by: ['platform'],
      where,
      _count: { _all: true },
    }),
    prisma.platinum.groupBy({
      by: ['userId'],
      where,
      _count: { _all: true },
      _sum: { votes: true },
    }),
    prisma.platinum.findMany({
      where,
      orderBy: [{ votes: 'desc' }, { platinumDate: 'desc' }, { id: 'desc' }],
      take: GAME_PAGE_TOP_LIMIT,
      select: GAME_PLATE_SELECT,
    }),
    prisma.platinum.findMany({
      where,
      orderBy: [{ platinumDate: 'desc' }, { id: 'desc' }],
      take: GAME_PAGE_LATEST_LIMIT,
      select: GAME_PLATE_SELECT,
    }),
    prisma.platinum.findMany({
      where,
      select: { platinumDate: true, createdAt: true },
    }),
  ]);

  const rankRows = rankGameHunters(
    hunterGroups.map((row) => ({
      userId: row.userId,
      plateCount: row._count._all,
      votes: row._sum.votes ?? 0,
    })),
  );

  // Top and latest rails overlap; fetch viewer vote state once for the union.
  const recordById = new Map<string, PlatinumRecord>();
  for (const record of [...topRecords, ...latestRecords]) {
    if (!recordById.has(record.id)) recordById.set(record.id, record);
  }
  const records = [...recordById.values()];

  const [platinumViews, users] = await Promise.all([
    attachVoteStatus(records, currentUserId),
    getUsersByIds([
      ...rankRows.map((row) => row.userId),
      ...records.map((record) => record.userId),
    ]),
  ]);

  const viewById = new Map(platinumViews.map((plate) => [plate.id, plate]));
  const userById = new Map(users.map((user) => [user.id, user]));
  const fallbackUser = (userId: string) =>
    userById.get(userId) ??
    toUserView({ id: userId, username: null, image: null });

  const toItem = (record: (typeof topRecords)[number]): PlatinumPageItem => ({
    platinum: viewById.get(record.id)!,
    user: fallbackUser(record.userId),
  });

  const topHunters: GameHunter[] = rankRows.map((row) => ({
    ...row,
    user: fallbackUser(row.userId),
  }));

  const plateCount = totals._count._all;
  const totalVotes = totals._sum.votes ?? 0;
  const averageVotes =
    plateCount > 0 ? Math.round((totalVotes / plateCount) * 10) / 10 : 0;

  let firstSharedAt: Date | null = null;
  let latestSharedAt: Date | null = null;
  for (const row of activityRows) {
    const time = row.createdAt.getTime();
    if (firstSharedAt === null || time < firstSharedAt.getTime()) {
      firstSharedAt = row.createdAt;
    }
    if (latestSharedAt === null || time > latestSharedAt.getTime()) {
      latestSharedAt = row.createdAt;
    }
  }

  return {
    ref,
    gameId,
    igdbId,
    name,
    igdb,
    plateCount,
    hunterCount: hunterGroups.length,
    totalVotes,
    averageVotes,
    firstSharedAt,
    latestSharedAt,
    activity: buildGameActivity(
      activityRows.map((row) => row.platinumDate),
      now,
    ),
    platforms: computePlatformBreakdown(
      platformGroups.flatMap((row) =>
        Array.from({ length: row._count._all }, () => ({
          platform: row.platform,
        })),
      ),
    ),
    topHunters,
    topPlates: topRecords.map(toItem),
    latestPlates: latestRecords.map(toItem),
  };
}

/**
 * Other public games for the sidebar, from our own published plates only.
 * Cheap enough at this scale: one lightweight query over linked plates plus
 * cached IGDB metadata for slug/name.
 */
export async function getOtherGames(
  exclude: GameRef | number,
  limit: number = GAME_PAGE_OTHER_LIMIT,
): Promise<OtherGameEntry[]> {
  const rows = await prisma.platinum.findMany({
    where: {
      ...PUBLISHED_ONLY,
      OR: [{ igdbId: { not: null } }, { gameId: { not: null } }],
    },
    select: {
      gameId: true,
      igdbId: true,
      gameName: true,
      votes: true,
      createdAt: true,
    },
  });
  const igdbIds = rows
    .map((row) => row.igdbId)
    .filter((id): id is number => id !== null);
  const igdbGames = await getCachedIgdbGamesByIds(igdbIds);
  return pickOtherGames(rows, exclude, limit, igdbGames);
}

export interface PublicGameEntry {
  ref: GameRef;
  lastModified: Date | null;
}

/**
 * Game pages that have at least one published plate, with the newest plate
 * creation time as a cheap `lastModified` for the sitemap. IGDB groups win
 * over RAWG when a plate carries both ids; IGDB groups without cached slug
 * are skipped since they have no resolvable URL.
 */
export async function getPublicGameEntries(): Promise<PublicGameEntry[]> {
  const [igdbRows, rawgRows] = await Promise.all([
    prisma.platinum.groupBy({
      by: ['igdbId'],
      where: { ...PUBLISHED_ONLY, igdbId: { not: null } },
      _max: { createdAt: true },
    }),
    prisma.platinum.groupBy({
      by: ['gameId'],
      where: { ...PUBLISHED_ONLY, gameId: { not: null }, igdbId: null },
      _max: { createdAt: true },
    }),
  ]);

  const igdbIds = igdbRows
    .map((row) => row.igdbId)
    .filter((id): id is number => id !== null);
  const igdbGames = await getCachedIgdbGamesByIds(igdbIds);

  const entries: PublicGameEntry[] = [];
  for (const row of igdbRows) {
    if (row.igdbId === null) continue;
    const meta = igdbGames.get(row.igdbId);
    if (!meta) continue;
    entries.push({
      ref: { source: 'igdb', slug: meta.slug },
      lastModified: row._max.createdAt ?? null,
    });
  }
  for (const row of rawgRows) {
    if (row.gameId === null) continue;
    entries.push({
      ref: { source: 'rawg', gameId: row.gameId },
      lastModified: row._max.createdAt ?? null,
    });
  }
  return entries.sort((a, b) =>
    gamePath(a.ref).localeCompare(gamePath(b.ref)),
  );
}

export type GameSegmentResolution =
  | { kind: 'rawg'; ref: GameRef }
  | {
      kind: 'igdb';
      ref: GameRef;
      game: IgdbGameView;
      /** False when the requested slug was an old alias (301 to ref). */
      canonical: boolean;
    }
  | { kind: 'missing' };

/**
 * A legacy numeric RAWG page whose published plates were all migrated to one
 * IGDB game redirects to that game's slug page. Returns null while any
 * published plate still belongs to the RAWG page (mixed state keeps both) or
 * when the legacy id is not mapped to a single cached IGDB game.
 */
async function resolveRawgGameRedirect(
  gameId: number,
): Promise<IgdbGameView | null> {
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

/**
 * Resolve the `/games/[game]` segment: numeric ids stay RAWG pages unless all
 * their plates were migrated to IGDB (then 301 to the IGDB slug); slugs are
 * resolved against the IGDB cache (refreshing, aliasing or asking IGDB once
 * for a never-seen game).
 */
export async function resolveGameSegment(
  raw: string,
): Promise<GameSegmentResolution> {
  const parsed = parseGameSegment(raw);
  if (!parsed) return { kind: 'missing' };
  if (parsed.source === 'rawg') {
    const migrated = await resolveRawgGameRedirect(parsed.gameId);
    if (migrated) {
      return {
        kind: 'igdb',
        ref: { source: 'igdb', slug: migrated.slug },
        game: migrated,
        canonical: false,
      };
    }
    return { kind: 'rawg', ref: parsed };
  }

  const resolved = await resolveIgdbSlug(parsed.slug);
  if (resolved.status === 'missing') return { kind: 'missing' };
  return {
    kind: 'igdb',
    ref: { source: 'igdb', slug: resolved.game.slug },
    game: resolved.game,
    canonical: resolved.status === 'ok',
  };
}

/**
 * schema.org CollectionPage for a game: the game itself (name, and optional
 * IGDB cover/release/platforms — no invented ratings) plus the ordered list of
 * featured plates.
 */
export function buildGamePageJsonLd(options: {
  name: string;
  pageUrl: string;
  plates: { id: string; title: string | null; gameName: string }[];
  platinumUrl: (id: string) => string;
  image?: string | null;
  releaseDate?: string | null;
  platforms?: string[];
}): JsonLdData {
  const { name, pageUrl, plates, platinumUrl } = options;
  const mainEntity: Record<string, unknown> = {
    '@type': 'VideoGame',
    name,
  };
  if (options.image) mainEntity.image = options.image;
  if (options.releaseDate) mainEntity.datePublished = options.releaseDate;
  if (options.platforms && options.platforms.length > 0) {
    mainEntity.gamePlatform = options.platforms;
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${name} platinums`,
    url: pageUrl,
    mainEntity,
    hasPart: {
      '@type': 'ItemList',
      itemListElement: plates.map((plate, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: platinumUrl(plate.id),
        name: plate.title ?? plate.gameName,
      })),
    },
  };
}
