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
import { getCurrentPeriod, shiftPeriod } from '@/lib/period';

/** RAWG ids are small positive integers; anything else is not a game page. */
export const MAX_GAME_ID = 2_000_000_000;

export const GAME_PAGE_LATEST_LIMIT = 24;
export const GAME_PAGE_TOP_LIMIT = 6;
export const GAME_PAGE_HUNTER_LIMIT = 8;
export const GAME_PAGE_OTHER_LIMIT = 5;
export const GAME_ACTIVITY_MONTHS = 12;

const PUBLISHED_ONLY = { moderationStatus: 'PUBLISHED' as const };

const PLATFORM_ORDER = ['PS5', 'PS4', 'PS3'];

/**
 * RAWG game ids are parsed from the route segment. Only plain positive
 * integers inside the sane id range are accepted; decimals, signs, exponents
 * and out-of-range values fall through to a 404.
 */
export function parseGameId(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_GAME_ID) {
    return null;
  }
  return parsed;
}

export function gamePath(gameId: number): string {
  return `/games/${gameId}`;
}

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
  gameName: string;
  votes: number;
  createdAt: Date | string;
}

export interface OtherGameEntry {
  gameId: number;
  name: string;
  plateCount: number;
  totalVotes: number;
}

/**
 * Other public games for the sidebar, ranked by published plate count then
 * votes. Only linked game ids have a game page, so unlinked rows are skipped.
 */
export function pickOtherGames(
  rows: OtherGameRow[],
  excludeGameId: number,
  limit: number = GAME_PAGE_OTHER_LIMIT,
): OtherGameEntry[] {
  const byGame = new Map<number, OtherGameRow[]>();
  for (const row of rows) {
    if (row.gameId === null || row.gameId === excludeGameId) continue;
    const group = byGame.get(row.gameId);
    if (group) group.push(row);
    else byGame.set(row.gameId, [row]);
  }

  const entries: OtherGameEntry[] = [];
  for (const [gameId, gameRows] of byGame) {
    const name = pickCanonicalGameName(
      gameRows.map((row) => ({
        gameName: row.gameName,
        createdAt: row.createdAt,
      })),
    );
    if (!name) continue;
    entries.push({
      gameId,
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
  gameId: number;
  name: string;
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
 * Aggregated public page for one RAWG game id. The game identity is the
 * linked id plus an exact case-insensitive name fallback for unlinked plates
 * (only when `gameId` is null, so two different games with the same title can
 * never merge). Everything is computed from PUBLISHED plates only.
 */
export async function getGamePage(
  gameId: number,
  currentUserId?: string,
  now: Date = new Date(),
): Promise<GamePageData | null> {
  const linkedRows = await prisma.platinum.findMany({
    where: { ...PUBLISHED_ONLY, gameId },
    select: { gameName: true, createdAt: true },
  });
  if (linkedRows.length === 0) return null;

  const name = pickCanonicalGameName(linkedRows);
  if (!name) return null;

  const where = {
    ...PUBLISHED_ONLY,
    OR: [
      { gameId },
      { gameId: null, gameName: { equals: name, mode: 'insensitive' as const } },
    ],
  };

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
    gameId,
    name,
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
 * Cheap enough at this scale: one lightweight query over linked plates.
 */
export async function getOtherGames(
  excludeGameId: number,
  limit: number = GAME_PAGE_OTHER_LIMIT,
): Promise<OtherGameEntry[]> {
  const rows = await prisma.platinum.findMany({
    where: { ...PUBLISHED_ONLY, gameId: { not: null } },
    select: { gameId: true, gameName: true, votes: true, createdAt: true },
  });
  return pickOtherGames(rows, excludeGameId, limit);
}

export interface PublicGameEntry {
  gameId: number;
  lastModified: Date | null;
}

/**
 * Game ids that have at least one published plate, with the newest plate
 * creation time as a cheap `lastModified` for the sitemap. Games whose plates
 * are all hidden/under review are not public pages and stay out.
 */
export async function getPublicGameIds(): Promise<PublicGameEntry[]> {
  const rows = await prisma.platinum.groupBy({
    by: ['gameId'],
    where: { ...PUBLISHED_ONLY, gameId: { not: null } },
    _max: { createdAt: true },
    orderBy: { gameId: 'asc' },
  });

  return rows.flatMap((row) =>
    row.gameId === null
      ? []
      : [{ gameId: row.gameId, lastModified: row._max.createdAt ?? null }],
  );
}

/**
 * schema.org CollectionPage for a game: the game itself (name only, no
 * invented ratings) plus the ordered list of featured plates.
 */
export function buildGamePageJsonLd(options: {
  name: string;
  pageUrl: string;
  plates: { id: string; title: string | null; gameName: string }[];
  platinumUrl: (id: string) => string;
}): JsonLdData {
  const { name, pageUrl, plates, platinumUrl } = options;
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${name} platinums`,
    url: pageUrl,
    mainEntity: {
      '@type': 'VideoGame',
      name,
    },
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
