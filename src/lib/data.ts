import { prisma } from "@/lib/prisma";
import { sanitizeBio } from "@/lib/bio";
import { generatedAvatarUrl } from "@/lib/generated-avatar";
import {
  legacyProfileLink,
  toProfileLinkView,
  type ProfileLinkView,
} from "@/lib/profile-links";
import { getCurrentPeriod, getPeriodBounds, shiftPeriod } from "@/lib/period";
import { aheadOfPercent } from "@/lib/standing";
import {
  PROFILE_PAGE_SIZE,
  type ProfilePlatformFilter,
  type ProfileSort,
} from "@/lib/profile-gallery";
import type { ReportReason, ReviewReason } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { PLATINUM_PLATFORMS } from "@/lib/schemas";
import { recoverStaleScreening } from "@/lib/screening-recovery";
import { sanitizeSearchQuery } from "@/lib/search-query";

export type ModerationStatus = 'PUBLISHED' | 'UNDER_REVIEW' | 'HIDDEN';

/** Only these plates show up in public lists; owners see their own otherwise. */
const PUBLISHED_ONLY = { moderationStatus: 'PUBLISHED' as const };

export interface Platinum {
  id: string;
  hash: string;
  /** Hunter's own headline; older plates have none and fall back to gameName. */
  title: string | null;
  gameName: string;
  gameId?: number | null;
  igdbId?: number | null;
  platform: 'PS3' | 'PS4' | 'PS5';
  platinumDate: string;
  isSpoiler: boolean;
  userId: string;
  votes: number;
  monthlyVotes: number;
  imageUrl: string;
  imageHint: string;
  width: number;
  height: number;
  comment?: string | null;
  hasVoted?: boolean;
  moderationStatus: ModerationStatus;
}

export interface User {
  id: string;
  username: string;
  avatarUrl: string;
}

export interface PlatinumRecord {
  id: string;
  hash: string;
  title: string | null;
  gameName: string;
  gameId?: number | null;
  igdbId?: number | null;
  platform: string;
  platinumDate: Date;
  isSpoiler: boolean;
  userId: string;
  votes: number;
  monthlyVotes: number;
  monthlyVotesMonth: string | null;
  imageUrl: string;
  imageHint: string;
  width: number;
  height: number;
  comment?: string | null;
  moderationStatus: string;
}

interface UserRecord {
  id: string;
  username: string | null;
  image: string | null;
}

/**
 * Only the columns the user view needs. Listing them keeps board reads from
 * devolving into `SELECT *`, so an unrelated new column (e.g. an auth-only
 * field) can never break the home again if a migration is pending.
 */
const USER_VIEW_SELECT = { id: true, username: true, image: true } as const;

const toPlatinumView = (p: PlatinumRecord, hasVoted = false): Platinum => ({
  id: p.id,
  hash: p.hash,
  title: p.title,
  gameName: p.gameName,
  gameId: p.gameId ?? null,
  igdbId: p.igdbId ?? null,
  platform: p.platform as 'PS3' | 'PS4' | 'PS5',
  platinumDate: p.platinumDate.toISOString(),
  isSpoiler: p.isSpoiler,
  userId: p.userId,
  votes: p.votes,
  monthlyVotes: p.monthlyVotesMonth === getCurrentPeriod() ? p.monthlyVotes : 0,
  imageUrl: p.imageUrl,
  imageHint: p.imageHint,
  width: p.width,
  height: p.height,
  comment: p.comment,
  hasVoted,
  moderationStatus: p.moderationStatus as ModerationStatus,
});

export const toUserView = (u: UserRecord): User => ({
  id: u.id,
  username: u.username ?? 'Unknown',
  avatarUrl: u.image ?? generatedAvatarUrl(u.username ?? u.id),
});

export async function attachVoteStatus(
  platinums: PlatinumRecord[],
  currentUserId?: string,
): Promise<Platinum[]> {
  if (!currentUserId || platinums.length === 0) {
    return platinums.map((p) => toPlatinumView(p, false));
  }

  const votes = await prisma.vote.findMany({
    where: {
      userId: currentUserId,
      platinumId: { in: platinums.map((p) => p.id) },
    },
    select: { platinumId: true },
  });

  const votedIds = new Set(votes.map((vote) => vote.platinumId));

  return platinums.map((p) => toPlatinumView(p, votedIds.has(p.id)));
}

// Data access functions
export async function getUsers(): Promise<User[]> {
  const users = await prisma.user.findMany({ select: USER_VIEW_SELECT });
  return users.map((u) => toUserView(u));
}

/** Targeted lookup for name/avatar mapping on boards — never loads the table. */
export async function getUsersByIds(ids: string[]): Promise<User[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: USER_VIEW_SELECT,
  });
  return users.map((u) => toUserView(u));
}

export async function getUserById(id: string): Promise<User | undefined> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return undefined;
  return toUserView(user);
}

export async function getUserByUsername(username: string): Promise<User | undefined> {
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) return undefined;
  return toUserView(user);
}

export interface UserProfile {
  user: User;
  /** True when the account uploaded an avatar (avatarUrl otherwise falls back). */
  hasAvatar: boolean;
  bio: string | null;
  /** Legacy single link; prefer `links` and keep this for the fallback only. */
  psnProfileUrl: string | null;
  links: ProfileLinkView[];
  createdAt: string;
}

/** Owner view used by the profile header/tabs (adds the About-tab fields). */
export async function getUserProfileByUsername(
  username: string,
): Promise<UserProfile | undefined> {
  const user = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      image: true,
      bio: true,
      psnProfileUrl: true,
      createdAt: true,
      profileLinks: {
        orderBy: { createdAt: "asc" },
        select: { provider: true, handle: true, url: true },
      },
    },
  });
  if (!user) return undefined;

  const rows = user.profileLinks
    .map((row) => toProfileLinkView(row))
    .filter((link): link is ProfileLinkView => link !== null);

  // Accounts created before ProfileLink keep working until they save again.
  const links =
    rows.length > 0
      ? rows
      : [legacyProfileLink(user.psnProfileUrl)].filter(
          (link): link is ProfileLinkView => link !== null,
        );

  return {
    user: toUserView(user),
    hasAvatar: Boolean(user.image),
    // Legacy rows may predate the write-side rejection: never render markup.
    bio: user.bio ? sanitizeBio(user.bio) : null,
    psnProfileUrl: user.psnProfileUrl,
    links,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function getPlatinums(): Promise<Platinum[]> {
  const platinums = await prisma.platinum.findMany({ where: { ...PUBLISHED_ONLY } });
  return platinums.map((p) => toPlatinumView(p));
}

export interface PlatinumPageItem {
  platinum: Platinum;
  user: User;
}

export interface PlatinumPageResult {
  items: PlatinumPageItem[];
  hasMore: boolean;
}

export const PLATINUMS_PAGE_SIZE = 24;

/** Deep-paging ceiling: no list exposes more than this many rows of offset. */
const MAX_PAGE_OFFSET = 10_000;

/**
 * Server Action arguments arrive as client-controlled JSON, so page inputs are
 * sanitized before they reach Prisma: a non-integer or negative offset would
 * throw a Prisma validation error (500) and a huge one forces deep paging,
 * while an unknown platform filter would just query garbage.
 */
function sanitizePageOffset(offset: number | undefined): number {
  if (typeof offset !== 'number' || !Number.isFinite(offset)) return 0;
  return Math.min(Math.max(Math.trunc(offset), 0), MAX_PAGE_OFFSET);
}

function sanitizePlatformFilter(platform: string | undefined): string {
  if (!platform) return 'all';
  return platform === 'all' || PLATINUM_PLATFORMS.includes(platform as never)
    ? platform
    : 'all';
}

/** Shared sort for the gallery-style lists (Explore and the follow feed). */
function platinumListOrderBy(
  sort: string,
): Prisma.PlatinumOrderByWithRelationInput[] {
  if (sort === 'most-voted') {
    return [{ votes: 'desc' }, { platinumDate: 'desc' }];
  }
  if (sort === 'least-voted') {
    return [{ votes: 'asc' }, { platinumDate: 'desc' }];
  }
  return [{ platinumDate: 'desc' }];
}

export async function getPlatinumsPage(options: {
  q?: string;
  platform?: string;
  sort?: string;
  offset?: number;
  limit?: number;
  currentUserId?: string;
}): Promise<PlatinumPageResult> {
  const {
    q = '',
    sort = 'recent',
    limit = PLATINUMS_PAGE_SIZE,
    currentUserId,
  } = options;
  const platform = sanitizePlatformFilter(options.platform);
  const offset = sanitizePageOffset(options.offset);

  const search = sanitizeSearchQuery(q);

  const where = {
    ...PUBLISHED_ONLY,
    ...(platform !== 'all' ? { platform } : {}),
    ...(search
      ? { gameName: { contains: search, mode: 'insensitive' as const } }
      : {}),
  };

  const platinums = await prisma.platinum.findMany({
    where,
    orderBy: platinumListOrderBy(sort),
    skip: offset,
    take: limit + 1,
    include: { user: { select: USER_VIEW_SELECT } },
  });

  const hasMore = platinums.length > limit;
  const visible = platinums.slice(0, limit);
  const views = await attachVoteStatus(visible, currentUserId);

  return {
    items: views.map((platinum, index) => ({
      platinum,
      user: toUserView(visible[index]!.user),
    })),
    hasMore,
  };
}

/**
 * Gallery plates limited to the hunters `followerId` follows. Same filters and
 * sort as Explore, so the feed is just another source over the same board.
 */
export async function getFollowingFeedPage(options: {
  followerId: string;
  q?: string;
  platform?: string;
  sort?: string;
  offset?: number;
  limit?: number;
  currentUserId?: string;
}): Promise<PlatinumPageResult> {
  const {
    followerId,
    q = '',
    sort = 'recent',
    limit = PLATINUMS_PAGE_SIZE,
    currentUserId,
  } = options;
  const platform = sanitizePlatformFilter(options.platform);
  const offset = sanitizePageOffset(options.offset);

  const search = sanitizeSearchQuery(q);

  const where = {
    ...PUBLISHED_ONLY,
    // The plate's author is followed by the viewer.
    user: { followers: { some: { followerId } } },
    ...(platform !== 'all' ? { platform } : {}),
    ...(search
      ? { gameName: { contains: search, mode: 'insensitive' as const } }
      : {}),
  };

  const platinums = await prisma.platinum.findMany({
    where,
    orderBy: platinumListOrderBy(sort),
    skip: offset,
    take: limit + 1,
    include: { user: { select: USER_VIEW_SELECT } },
  });

  const hasMore = platinums.length > limit;
  const visible = platinums.slice(0, limit);
  const views = await attachVoteStatus(visible, currentUserId);

  return {
    items: views.map((platinum, index) => ({
      platinum,
      user: toUserView(visible[index]!.user),
    })),
    hasMore,
  };
}

export async function getPlatinumById(
  id: string,
  currentUserId?: string,
  options: { includeUnpublished?: boolean } = {},
): Promise<Platinum | undefined> {
  const platinum = await prisma.platinum.findUnique({ where: { id } });
  if (!platinum) return undefined;

  // A plate that is not PUBLISHED is only reachable by its owner (or a
  // moderator, who passes includeUnpublished) — never by a public URL.
  if (platinum.moderationStatus !== 'PUBLISHED' && !options.includeUnpublished) {
    if (platinum.userId !== currentUserId) return undefined;
  }

  const [view] = await attachVoteStatus([platinum], currentUserId);
  return view;
}

/**
 * Other published plates for the same game, best-voted first. The linked id
 * is the stable identity (IGDB wins over RAWG when both are present); plates
 * with no linked id still match on an exact, case-insensitive title and never
 * cross-link two different games that happen to share a title.
 */
export async function getPlatinumsForSameGame(
  {
    gameId,
    igdbId,
    gameName,
  }: { gameId?: number | null; igdbId?: number | null; gameName: string },
  excludeId: string,
  currentUserId?: string,
  limit = 6,
): Promise<Platinum[]> {
  const nameMatch = {
    gameName: { equals: gameName.trim(), mode: 'insensitive' as const },
  };
  const unlinkedMatch = { gameId: null, igdbId: null, ...nameMatch };

  const linkedMatch = igdbId
    ? { OR: [{ igdbId }, unlinkedMatch] }
    : gameId
      ? { OR: [{ gameId, igdbId: null }, unlinkedMatch] }
      : nameMatch;

  const platinums = await prisma.platinum.findMany({
    where: {
      ...PUBLISHED_ONLY,
      id: { not: excludeId },
      ...linkedMatch,
    },
    orderBy: [{ votes: 'desc' }, { platinumDate: 'desc' }, { id: 'desc' }],
    take: limit,
  });
  return attachVoteStatus(platinums, currentUserId);
}

export async function getPlatinumsByUserId(
  userId: string,
  currentUserId?: string,
): Promise<Platinum[]> {
  // The owner sees their whole shelf (with a status chip); everyone else only
  // the published ones.
  const where =
    userId === currentUserId ? { userId } : { userId, ...PUBLISHED_ONLY };
  const platinums = await prisma.platinum.findMany({
    where,
    orderBy: [{ platinumDate: 'desc' }, { id: 'desc' }],
  });
  return attachVoteStatus(platinums, currentUserId);
}

export interface ProfileSummary {
  totalPlatinums: number;
  totalVotes: number;
  activeMonths: number;
  months: { key: string; count: number }[];
  platforms: { platform: string; count: number }[];
  topVoted: { id: string; gameName: string; votes: number }[];
}

export interface ProfileGalleryResult {
  items: Platinum[];
  total: number;
  hasMore: boolean;
}

const PROFILE_PLATFORM_ORDER = ['PS5', 'PS4', 'PS3'];

/** Totals, monthly pace, platform split and top-voted plates for a profile. */
export async function getProfileSummary(
  userId: string,
  currentUserId?: string,
): Promise<ProfileSummary> {
  const isOwner = userId === currentUserId;
  const where = {
    userId,
    ...(isOwner ? {} : PUBLISHED_ONLY),
  };

  const currentPeriod = getCurrentPeriod();
  const periods = Array.from({ length: 12 }, (_, index) =>
    shiftPeriod(currentPeriod, index - 11),
  );
  const [startYear, startMonth] = periods[0]!.split('-').map(Number);

  const [totals, monthlyRows, platformRows, topVoted] = await Promise.all([
    prisma.platinum.aggregate({
      where,
      _count: { _all: true },
      _sum: { votes: true },
    }),
    prisma.$queryRaw<{ month: string; count: number }[]>`
      SELECT
        to_char(
          date_trunc(
            'month',
            ("platinumDate" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Madrid'
          ),
          'YYYY-MM'
        ) AS month,
        count(*)::int AS count
      FROM "Platinum"
      WHERE "userId" = ${userId}
        AND (${isOwner}::boolean OR "moderationStatus" = 'PUBLISHED')
        AND date_trunc(
          'month',
          ("platinumDate" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Madrid'
        ) >= make_date(${startYear!}, ${startMonth!}, 1)
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.platinum.groupBy({
      by: ['platform'],
      where,
      _count: { _all: true },
    }),
    prisma.platinum.findMany({
      where: { ...where, votes: { gt: 0 } },
      orderBy: [{ votes: 'desc' }, { platinumDate: 'desc' }, { id: 'desc' }],
      take: 5,
      select: { id: true, gameName: true, votes: true },
    }),
  ]);

  const counts = new Map(monthlyRows.map((row) => [row.month, row.count]));
  const months = periods.map((key) => ({ key, count: counts.get(key) ?? 0 }));
  const platforms = platformRows
    .map((row) => ({ platform: row.platform, count: row._count._all }))
    .sort((a, b) => {
      const aIndex = PROFILE_PLATFORM_ORDER.indexOf(a.platform);
      const bIndex = PROFILE_PLATFORM_ORDER.indexOf(b.platform);
      if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
      if (aIndex !== -1) return -1;
      if (bIndex !== -1) return 1;
      return a.platform.localeCompare(b.platform);
    });

  return {
    totalPlatinums: totals._count._all,
    totalVotes: totals._sum.votes ?? 0,
    activeMonths: months.filter((month) => month.count > 0).length,
    months,
    platforms,
    topVoted,
  };
}

/** How this hunter compares with everyone else publishing plates. */
export interface ProfileStanding {
  hunters: number;
  aheadOfPlates: number | null;
  aheadOfVotes: number | null;
  hasHuntersBehind: boolean;
}

/**
 * Percentile standing over published plates only. One grouped pass over the
 * board; the profile page asks for it on the Stats tab, next to the summary.
 */
export async function getProfileStanding(
  userId: string,
): Promise<ProfileStanding> {
  const [row] = await prisma.$queryRaw<
    {
      hunters: number;
      plates_below: number;
      votes_below: number;
    }[]
  >`
    WITH per_user AS (
      SELECT
        "userId" AS id,
        count(*)::int AS plates,
        coalesce(sum(votes), 0)::int AS votes
      FROM "Platinum"
      WHERE "moderationStatus" = 'PUBLISHED'
      GROUP BY 1
    ),
    me AS (
      SELECT
        coalesce((SELECT plates FROM per_user WHERE id = ${userId}), 0)::int AS plates,
        coalesce((SELECT votes FROM per_user WHERE id = ${userId}), 0)::int AS votes
    )
    SELECT
      (SELECT count(*)::int FROM per_user) AS hunters,
      (SELECT count(*)::int FROM per_user, me WHERE per_user.plates < me.plates) AS plates_below,
      (SELECT count(*)::int FROM per_user, me WHERE per_user.votes < me.votes) AS votes_below
  `;

  const hunters = row?.hunters ?? 0;
  const platesBelow = row?.plates_below ?? 0;
  const votesBelow = row?.votes_below ?? 0;

  return {
    hunters,
    aheadOfPlates: aheadOfPercent({ hunters, below: platesBelow }),
    aheadOfVotes: aheadOfPercent({ hunters, below: votesBelow }),
    hasHuntersBehind: platesBelow > 0,
  };
}

const PROFILE_ORDER_BY: Record<
  ProfileSort,
  Prisma.PlatinumOrderByWithRelationInput[]
> = {
  newest: [{ platinumDate: 'desc' }, { id: 'desc' }],
  oldest: [{ platinumDate: 'asc' }, { id: 'asc' }],
  'most-voted': [{ votes: 'desc' }, { platinumDate: 'desc' }, { id: 'desc' }],
  'least-voted': [{ votes: 'asc' }, { platinumDate: 'desc' }, { id: 'desc' }],
  'name-asc': [{ gameName: 'asc' }, { platinumDate: 'desc' }, { id: 'desc' }],
  'name-desc': [{ gameName: 'desc' }, { platinumDate: 'desc' }, { id: 'desc' }],
  'platform-asc': [
    { platform: 'asc' },
    { platinumDate: 'desc' },
    { id: 'desc' },
  ],
  'platform-desc': [
    { platform: 'desc' },
    { platinumDate: 'desc' },
    { id: 'desc' },
  ],
};

/** Offset window for a profile gallery, with filters and a stable sort. */
export async function getProfileGalleryItems(options: {
  userId: string;
  currentUserId?: string;
  platform?: ProfilePlatformFilter;
  sort?: ProfileSort;
  offset?: number;
  limit?: number;
}): Promise<ProfileGalleryResult> {
  const {
    userId,
    currentUserId,
    platform = 'all',
    sort = 'newest',
    limit = PROFILE_PAGE_SIZE,
  } = options;
  const offset = sanitizePageOffset(options.offset);

  const where = {
    userId,
    ...(userId === currentUserId ? {} : PUBLISHED_ONLY),
    ...(platform !== 'all' ? { platform } : {}),
  };

  const [total, platinums] = await Promise.all([
    prisma.platinum.count({ where }),
    prisma.platinum.findMany({
      where,
      orderBy: PROFILE_ORDER_BY[sort],
      skip: offset,
      take: limit + 1,
    }),
  ]);

  const hasMore = platinums.length > limit;
  const visible = platinums.slice(0, limit);

  return {
    items: await attachVoteStatus(visible, currentUserId),
    total,
    hasMore,
  };
}

/** Uploads created by the user in the current Europe/Madrid calendar month. */
export async function countUploadsInCurrentPeriod(userId: string): Promise<number> {
  const { start, end } = getPeriodBounds();
  return prisma.platinum.count({
    where: { userId, createdAt: { gte: start, lt: end } },
  });
}

export async function getHallOfFame(
  limit: number = 1,
  currentUserId?: string,
): Promise<Platinum[]> {
  const platinums = await prisma.platinum.findMany({
    where: {
      ...PUBLISHED_ONLY,
      monthlyVotesMonth: getCurrentPeriod(),
      monthlyVotes: { gt: 0 },
    },
    orderBy: [{ monthlyVotes: 'desc' }, { votes: 'desc' }],
    take: limit,
  });
  return attachVoteStatus(platinums, currentUserId);
}

export async function getTopPlatinums(
  limit: number = 5,
  currentUserId?: string,
): Promise<Platinum[]> {
  const hallOfFame = await prisma.platinum.findFirst({
    where: {
      ...PUBLISHED_ONLY,
      monthlyVotesMonth: getCurrentPeriod(),
      monthlyVotes: { gt: 0 },
    },
    orderBy: [{ monthlyVotes: 'desc' }, { votes: 'desc' }],
    select: { id: true },
  });

  const platinums = await prisma.platinum.findMany({
    where: {
      ...PUBLISHED_ONLY,
      monthlyVotesMonth: getCurrentPeriod(),
      monthlyVotes: { gt: 0 },
      ...(hallOfFame ? { id: { not: hallOfFame.id } } : {}),
    },
    orderBy: [{ monthlyVotes: 'desc' }, { votes: 'desc' }],
    take: limit,
  });
  return attachVoteStatus(platinums, currentUserId);
}

export async function getLatestPlatinums(
  limit: number = 8,
  currentUserId?: string,
): Promise<Platinum[]> {
  const platinums = await prisma.platinum.findMany({
    where: { ...PUBLISHED_ONLY },
    orderBy: { platinumDate: 'desc' },
    take: limit,
  });
  return attachVoteStatus(platinums, currentUserId);
}

/**
 * All-time most-voted plates, spoiler-free. Fills the home race row when the
 * current month is thin or empty so a fresh board never reads as an empty
 * shelf — the votes are real, the plates just come from earlier months.
 */
export async function getMostVotedPlatinums(
  limit: number = 8,
  excludeIds: string[] = [],
  currentUserId?: string,
): Promise<Platinum[]> {
  const platinums = await prisma.platinum.findMany({
    where: {
      ...PUBLISHED_ONLY,
      isSpoiler: false,
      votes: { gt: 0 },
      ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
    },
    orderBy: [{ votes: 'desc' }, { platinumDate: 'desc' }],
    take: limit,
  });
  return attachVoteStatus(platinums, currentUserId);
}

export async function getCommunityStats(): Promise<{
  platinums: number;
  votes: number;
  hunters: number;
  games: number;
}> {
  const [platinums, agg, hunters, games] = await Promise.all([
    prisma.platinum.count({ where: { ...PUBLISHED_ONLY } }),
    prisma.platinum.aggregate({ where: { ...PUBLISHED_ONLY }, _sum: { votes: true } }),
    prisma.user.count({ where: { platinums: { some: { ...PUBLISHED_ONLY } } } }),
    prisma.platinum.groupBy({ by: ['gameName'], where: { ...PUBLISHED_ONLY } }),
  ]);

  return {
    platinums,
    votes: agg._sum.votes ?? 0,
    hunters,
    games: games.length,
  };
}

export async function getMonthlyRaceStats(): Promise<{ plates: number; votes: number }> {  const [plates, agg] = await Promise.all([
    prisma.platinum.count({
      where: {
        ...PUBLISHED_ONLY,
        monthlyVotesMonth: getCurrentPeriod(),
        monthlyVotes: { gt: 0 },
      },
    }),
    prisma.platinum.aggregate({
      where: { ...PUBLISHED_ONLY, monthlyVotesMonth: getCurrentPeriod() },
      _sum: { monthlyVotes: true },
    }),
  ]);
  return { plates, votes: agg._sum.monthlyVotes ?? 0 };
}

export interface ModerationReportItem {
  id: string;
  reason: ReportReason;
  message: string | null;
  createdAt: string;
  platinumId: string;
  hash: string;
  gameName: string;
  imageUrl: string;
  isSpoiler: boolean;
  ownerUsername: string;
  reporterUsername: string;
}

export const MODERATION_PAGE_SIZE = 20;

export interface ModerationReportPage {
  items: ModerationReportItem[];
  total: number;
  hasMore: boolean;
}

/** Open reports for the moderation board, newest first, paginated/filterable. */
export async function getOpenReports(options: {
  reason?: ReportReason | 'all';
  offset?: number;
  limit?: number;
} = {}): Promise<ModerationReportPage> {
  const { reason = 'all', offset = 0, limit = MODERATION_PAGE_SIZE } = options;
  const where = {
    status: 'OPEN' as const,
    ...(reason !== 'all' ? { reason } : {}),
  };

  const [reports, total] = await Promise.all([
    prisma.report.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit + 1,
      include: {
        platinum: {
          select: {
            id: true,
            hash: true,
            gameName: true,
            imageUrl: true,
            isSpoiler: true,
            user: { select: { username: true } },
          },
        },
        user: { select: { username: true } },
      },
    }),
    prisma.report.count({ where }),
  ]);

  const hasMore = reports.length > limit;
  const items = reports.slice(0, limit).map((report) => ({
    id: report.id,
    reason: report.reason,
    message: report.message,
    createdAt: report.createdAt.toISOString(),
    platinumId: report.platinum.id,
    hash: report.platinum.hash,
    gameName: report.platinum.gameName,
    imageUrl: report.platinum.imageUrl,
    isSpoiler: report.platinum.isSpoiler,
    ownerUsername: report.platinum.user.username ?? 'Unknown',
    reporterUsername: report.user.username ?? 'Unknown',
  }));

  return { items, total, hasMore };
}

/** Whether the viewer already has an open report on this plate. */
export async function getOpenReportForUser(
  platinumId: string,
  userId?: string,
): Promise<boolean> {
  if (!userId) return false;
  const report = await prisma.report.findUnique({
    where: { userId_platinumId: { userId, platinumId } },
    select: { status: true },
  });
  return report?.status === 'OPEN';
}

export interface ModerationPlateItem {
  id: string;
  hash: string;
  gameName: string;
  imageUrl: string;
  isSpoiler: boolean;
  ownerUsername: string;
  reportCount: number;
  /** Why an UNDER_REVIEW plate is queued; null once moderation settles it. */
  reviewReason: ReviewReason | null;
}

export interface ModerationPlatePage {
  items: ModerationPlateItem[];
  total: number;
  hasMore: boolean;
}

export type HiddenPlatinumItem = ModerationPlateItem;
export type HiddenPlatinumPage = ModerationPlatePage;
export type UnderReviewPlatinumItem = ModerationPlateItem;

/** Narrow a moderation list by the cached AI label of the screenshot. */
export type ModerationVerdictFilter = 'all' | 'unsafe' | 'review' | 'safe';

/**
 * Split the UNDER_REVIEW queue by who owns the next step: `screening` is the
 * short window where the classifier is still running; `human` is everything a
 * moderator has to decide (AI asked for a look, the screener errored, or none
 * is configured). Legacy rows without a reason count as human work.
 */
export type ModerationQueueFilter = 'all' | 'human' | 'screening';

const HUMAN_QUEUE_REASONS: ReviewReason[] = [
  'AI_REVIEW',
  'AI_UNSAFE',
  'SCREEN_FAILED',
  'NO_SCREENING',
];

const VERDICT_FILTER_LABEL = {
  unsafe: 'UNSAFE',
  review: 'REVIEW',
  safe: 'SAFE',
} as const;

async function getPlatinumsByModerationStatus(
  status: ModerationStatus,
  options: {
    offset?: number;
    limit?: number;
    verdict?: ModerationVerdictFilter;
    queue?: ModerationQueueFilter;
  } = {},
): Promise<ModerationPlatePage> {
  const {
    offset = 0,
    limit = MODERATION_PAGE_SIZE,
    verdict = 'all',
    queue = 'all',
  } = options;

  let hashes: string[] | null = null;
  if (verdict !== 'all') {
    const rows = await prisma.imageVerdict.findMany({
      where: { label: VERDICT_FILTER_LABEL[verdict] },
      select: { hash: true },
    });
    hashes = rows.map((row) => row.hash);
    if (hashes.length === 0) {
      return { items: [], total: 0, hasMore: false };
    }
  }

  const where = {
    moderationStatus: status,
    ...(hashes ? { hash: { in: hashes } } : {}),
    ...(queue === 'screening'
      ? { reviewReason: 'SCREENING' as const }
      : queue === 'human'
        ? {
            OR: [
              { reviewReason: { in: HUMAN_QUEUE_REASONS } },
              { reviewReason: null },
            ],
          }
        : {}),
  };

  const [plates, total] = await Promise.all([
    prisma.platinum.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit + 1,
      include: {
        user: { select: { username: true } },
        _count: { select: { reports: true } },
      },
    }),
    prisma.platinum.count({ where }),
  ]);

  const hasMore = plates.length > limit;
  const items = plates.slice(0, limit).map((plate) => ({
    id: plate.id,
    hash: plate.hash,
    gameName: plate.gameName,
    imageUrl: plate.imageUrl,
    isSpoiler: plate.isSpoiler,
    ownerUsername: plate.user.username ?? 'Unknown',
    reportCount: plate._count.reports,
    reviewReason: plate.reviewReason,
  }));

  return { items, total, hasMore };
}

/** Plates currently taken down, newest first, paginated. */
export function getHiddenPlatinums(
  options: {
    offset?: number;
    limit?: number;
    verdict?: ModerationVerdictFilter;
  } = {},
): Promise<ModerationPlatePage> {
  return getPlatinumsByModerationStatus('HIDDEN', options);
}

/** Plates flagged by AI screening that still need a moderator decision. */
export async function getUnderReviewPlatinums(
  options: {
    offset?: number;
    limit?: number;
    verdict?: ModerationVerdictFilter;
    queue?: ModerationQueueFilter;
  } = {},
): Promise<ModerationPlatePage> {
  // A plate whose screening callback never settled would otherwise stay in
  // SCREENING and never reach the human queue.
  await recoverStaleScreening();
  return getPlatinumsByModerationStatus('UNDER_REVIEW', options);
}

export async function getMonthlyRanking(
  limit: number = 10,
  currentUserId?: string,
): Promise<Platinum[]> {
  const platinums = await prisma.platinum.findMany({
    where: {
      ...PUBLISHED_ONLY,
      monthlyVotesMonth: getCurrentPeriod(),
      monthlyVotes: { gt: 0 },
    },
    orderBy: [{ monthlyVotes: 'desc' }, { votes: 'desc' }],
    take: limit,
  });
  return attachVoteStatus(platinums, currentUserId);
}

/**
 * The same monthly race, but scoped to the hunters `viewerId` follows. Powers
 * the "My circle" tab in the Hall of Fame.
 */
export async function getFollowingMonthlyRanking(
  viewerId: string,
  limit: number = 10,
  currentUserId?: string,
): Promise<Platinum[]> {
  const platinums = await prisma.platinum.findMany({
    where: {
      ...PUBLISHED_ONLY,
      monthlyVotesMonth: getCurrentPeriod(),
      monthlyVotes: { gt: 0 },
      user: { followers: { some: { followerId: viewerId } } },
    },
    orderBy: [{ monthlyVotes: 'desc' }, { votes: 'desc' }],
    take: limit,
  });
  return attachVoteStatus(platinums, currentUserId);
}
