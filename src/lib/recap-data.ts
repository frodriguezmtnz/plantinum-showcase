import { prisma } from '@/lib/prisma';
import type { Platinum } from '@/lib/data';
import {
  buildRecap,
  getYearBounds,
  MAX_RECAP_GRID_LIMIT,
  MIN_RECAP_YEAR,
  maxRecapYear,
  type RecapPodium,
  type RecapStats,
} from '@/lib/recap';
import { getCurrentPeriod } from '@/lib/period';
import { ensureSnapshots } from '@/lib/history';

/**
 * Data layer for the public yearly recap. Kept out of `data.ts` so the recap
 * stays an isolated feature (no writes, no migration, no auth dependency).
 *
 * Rules, shared by the page and the tests:
 * - Only PUBLISHED platinums count, for everyone (including the owner): the
 *   recap is a public, shareable page and hidden/under-review plates must not
 *   leak through its numbers.
 * - Platinums "of the year" = `platinumDate` inside the Europe/Madrid year
 *   boundary [1 Jan 00:00, next 1 Jan 00:00).
 * - Votes "of the year" = `Vote.period` rows whose "YYYY-MM" period belongs to
 *   the year, on any published plate of the hunter (older plates that kept
 *   collecting votes count, and can be the top plate of the year).
 * - Podiums = frozen `MonthlyResult` rows (rank <= 3) for the year whose
 *   snapshot username matches the current handle or any reserved old handle
 *   (`UsernameHistory`), compared case-insensitively. Handles are reserved
 *   forever, so old handles cannot collide with another account.
 */

export type RecapUser = {
  id: string;
  username: string;
};

interface RecapPlatinumRecord {
  id: string;
  hash: string;
  title: string | null;
  gameName: string;
  gameId: number | null;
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
  moderationStatus: string;
}

const PLATINUM_RECAP_SELECT = {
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
  moderationStatus: true,
} as const;

const currentPeriod = () => getCurrentPeriod();

function toPlatinumView(plate: RecapPlatinumRecord): Platinum {
  return {
    id: plate.id,
    hash: plate.hash,
    title: plate.title,
    gameName: plate.gameName,
    gameId: plate.gameId,
    platform: plate.platform as Platinum['platform'],
    platinumDate: plate.platinumDate.toISOString(),
    isSpoiler: plate.isSpoiler,
    userId: plate.userId,
    votes: plate.votes,
    monthlyVotes:
      plate.monthlyVotesMonth === currentPeriod() ? plate.monthlyVotes : 0,
    imageUrl: plate.imageUrl,
    imageHint: plate.imageHint,
    width: plate.width,
    height: plate.height,
    moderationStatus: plate.moderationStatus as Platinum['moderationStatus'],
  };
}

interface ActiveYearRow {
  year: number;
  plates: number;
}

interface VoteYearRow extends Omit<RecapPlatinumRecord, 'platinumDate'> {
  /** ISO instant read as text so pg never parses it in the server's timezone. */
  platinumDate: string;
  yearVotes: number;
}

interface PodiumRow {
  period: string;
  rank: number;
  gameName: string;
  votes: number;
  platinumId: string | null;
}

export interface RecapTopPlate {
  platinum: Platinum;
  votesInYear: number;
  /** Europe/Madrid "YYYY-MM" of the plate's `platinumDate` (may be an older year). */
  earnedMonth: string;
}

export interface RecapData {
  year: number;
  stats: RecapStats;
  months: { key: string; count: number }[];
  platforms: { platform: string; count: number }[];
  totalPlatinums: number;
  votesReceived: number;
  topPlate: RecapTopPlate | null;
  grid: {
    items: Platinum[];
    total: number;
  };
  podiums: RecapPodium[];
  previousYear: { year: number; platinums: number } | null;
  /** Every year with public activity, newest first. */
  availableYears: number[];
}

/**
 * One UNION query returning every year the hunter has public activity in
 * (published platinums earned, votes received on published platinums, or
 * podium finishes), together with how many platinums were earned each year.
 * `plates` is reused for the year-over-year comparison; years are clamped to
 * the same 2006..current window the route accepts.
 */
async function getActiveYears(
  userId: string,
  username: string,
  now: Date,
): Promise<ActiveYearRow[]> {
  const currentYear = maxRecapYear(now);
  return prisma.$queryRaw<ActiveYearRow[]>`
    WITH plate_years AS (
      SELECT
        EXTRACT(
          YEAR FROM ("platinumDate" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Madrid'
        )::int AS year,
        count(*)::int AS plates
      FROM "Platinum"
      WHERE "userId" = ${userId}
        AND "moderationStatus" = 'PUBLISHED'
      GROUP BY 1
    ),
    vote_years AS (
      SELECT SUBSTRING(v."period" FROM 1 FOR 4)::int AS year
      FROM "Vote" v
      JOIN "Platinum" p ON p."id" = v."platinumId"
      WHERE p."userId" = ${userId}
        AND p."moderationStatus" = 'PUBLISHED'
        AND v."period" ~ '^[0-9]{4}-[0-9]{2}$'
      GROUP BY 1
    ),
    handles AS (
      SELECT lower(${username}) AS handle
      UNION
      SELECT "usernameLower" AS handle
      FROM "UsernameHistory"
      WHERE "userId" = ${userId}
    ),
    podium_years AS (
      SELECT SUBSTRING(mr."period" FROM 1 FOR 4)::int AS year
      FROM "MonthlyResult" mr
      WHERE mr."rank" <= 3
        AND mr."period" ~ '^[0-9]{4}-[0-9]{2}$'
        AND lower(mr."username") IN (SELECT handle FROM handles)
      GROUP BY 1
    ),
    all_years AS (
      SELECT year, plates FROM plate_years
      UNION ALL
      SELECT year, 0 AS plates FROM vote_years
      UNION ALL
      SELECT year, 0 AS plates FROM podium_years
    )
    SELECT year, SUM(plates)::int AS plates
    FROM all_years
    WHERE year >= ${MIN_RECAP_YEAR} AND year <= ${currentYear}
    GROUP BY year
    ORDER BY year DESC
  `;
}

/** Years with public recap activity for a hunter (profile entry link, nav). */
export async function getAvailableRecapYears(
  userId: string,
  username: string,
  now: Date = new Date(),
): Promise<number[]> {
  const rows = await getActiveYears(userId, username, now);
  return rows.map((row) => row.year);
}

export interface PublicRecapEntry {
  username: string;
  year: number;
  lastModified: Date;
}

interface PublicRecapRow {
  username: string;
  year: number;
  /** ISO text read as-is so pg never applies the server's timezone. */
  lastModified: string;
}

/**
 * Indexable recap pages for the sitemap. Mirrors the route's thin-content
 * guard (`year < maxRecapYear && at least one PUBLISHED platinum earned`):
 * only closed Europe/Madrid years with published plates, for accounts that
 * still have a username for the canonical URL. The open current year and
 * years with only votes or podiums stay noindex and stay out of here.
 */
export async function getPublicRecapEntries(
  now: Date = new Date(),
): Promise<PublicRecapEntry[]> {
  const currentYear = maxRecapYear(now);
  const rows = await prisma.$queryRaw<PublicRecapRow[]>`
    WITH plate_years AS (
      SELECT
        u."username" AS username,
        EXTRACT(
          YEAR FROM (p."platinumDate" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Madrid'
        )::int AS year,
        to_char(
          MAX(p."platinumDate"),
          'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
        ) AS "lastModified"
      FROM "Platinum" p
      JOIN "User" u ON u."id" = p."userId"
      WHERE p."moderationStatus" = 'PUBLISHED'
        AND u."username" IS NOT NULL
      GROUP BY u."username", 2
    )
    SELECT username, year, "lastModified"
    FROM plate_years
    WHERE year >= ${MIN_RECAP_YEAR} AND year < ${currentYear}
    ORDER BY username ASC, year DESC
  `;
  return rows.map((row) => ({
    username: row.username,
    year: row.year,
    lastModified: new Date(row.lastModified),
  }));
}

/**
 * Full recap for one hunter and year. Returns null when the year has no public
 * activity (no published platinums earned, no votes received, no podiums) so
 * the route can 404 without inventing an empty page.
 *
 * Four queries total, all in parallel: the year's published plates, the vote
 * totals per plate for the year's Vote.period rows, the podium snapshot rows,
 * and the active-years roll-up (available years + comparison baseline).
 */
export async function getUserRecap(
  user: RecapUser,
  year: number,
  now: Date = new Date(),
): Promise<RecapData | null> {
  const { start, end } = getYearBounds(year);

  // Closed months are frozen lazily: a recap rendered right after the year
  // flips must include the last closed month's podium even if nobody has voted
  // yet and the cron has not run. Best-effort — a read must never fail here.
  try {
    await ensureSnapshots(now);
  } catch (error) {
    console.warn('[recap-data] could not ensure closed-month snapshots', error);
  }

  const [plateRows, voteRows, podiumRows, activeYearRows] = await Promise.all([
    prisma.platinum.findMany({
      where: {
        userId: user.id,
        moderationStatus: 'PUBLISHED',
        platinumDate: { gte: start, lt: end },
      },
      select: PLATINUM_RECAP_SELECT,
      orderBy: [{ platinumDate: 'desc' }, { id: 'desc' }],
    }),
    prisma.$queryRaw<VoteYearRow[]>`
      SELECT
        p."id",
        p."hash",
        p."title",
        p."gameName",
        p."gameId",
        p."platform",
        to_char(p."platinumDate", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "platinumDate",
        p."isSpoiler",
        p."userId",
        p."votes",
        p."monthlyVotes",
        p."monthlyVotesMonth",
        p."imageUrl",
        p."imageHint",
        p."width",
        p."height",
        p."moderationStatus",
        count(*)::int AS "yearVotes"
      FROM "Vote" v
      JOIN "Platinum" p ON p."id" = v."platinumId"
      WHERE p."userId" = ${user.id}
        AND p."moderationStatus" = 'PUBLISHED'
        AND v."period" LIKE ${`${year}-%`}
      GROUP BY p."id"
      ORDER BY "yearVotes" DESC, p."platinumDate" DESC, p."id" DESC
    `,
    prisma.$queryRaw<PodiumRow[]>`
      WITH handles AS (
        SELECT lower(${user.username}) AS handle
        UNION
        SELECT "usernameLower" AS handle
        FROM "UsernameHistory"
        WHERE "userId" = ${user.id}
      )
      SELECT mr."period", mr."rank", mr."gameName", mr."votes", mr."platinumId"
      FROM "MonthlyResult" mr
      WHERE mr."period" LIKE ${`${year}-%`}
        AND mr."rank" <= 3
        AND lower(mr."username") IN (SELECT handle FROM handles)
      ORDER BY mr."period" ASC, mr."rank" ASC
    `,
    getActiveYears(user.id, user.username, now),
  ]);

  const availableYears = activeYearRows.map((row) => row.year);
  if (!availableYears.includes(year)) return null;

  const yearVotesById = new Map(voteRows.map((row) => [row.id, row.yearVotes]));
  const votesReceived = voteRows.reduce((sum, row) => sum + row.yearVotes, 0);

  // Monthly pace on the Europe/Madrid calendar, matching getProfileSummary.
  const monthCounts = new Map<string, number>();
  const platformCounts = new Map<string, number>();
  for (const plate of plateRows) {
    const monthKey = getCurrentPeriod(plate.platinumDate);
    monthCounts.set(monthKey, (monthCounts.get(monthKey) ?? 0) + 1);
    platformCounts.set(
      plate.platform,
      (platformCounts.get(plate.platform) ?? 0) + 1,
    );
  }

  // Grid: earned this year, best voted in this year's ledger first.
  const orderedPlates = [...plateRows].sort((a, b) => {
    const voteDiff =
      (yearVotesById.get(b.id) ?? 0) - (yearVotesById.get(a.id) ?? 0);
    if (voteDiff !== 0) return voteDiff;
    const dateDiff = b.platinumDate.getTime() - a.platinumDate.getTime();
    if (dateDiff !== 0) return dateDiff;
    return b.id.localeCompare(a.id);
  });

  const topVoteRow = voteRows[0] ?? null;
  const topVoteDate = topVoteRow ? new Date(topVoteRow.platinumDate) : null;
  const topPlate: RecapTopPlate | null =
    topVoteRow && topVoteDate
      ? {
          platinum: toPlatinumView({ ...topVoteRow, platinumDate: topVoteDate }),
          votesInYear: topVoteRow.yearVotes,
          earnedMonth: getCurrentPeriod(topVoteDate),
        }
      : null;

  const previousYearRow = activeYearRows.find(
    (row) => row.year === year - 1,
  );
  const previousYear = previousYearRow
    ? { year: year - 1, platinums: previousYearRow.plates }
    : null;

  const podiums: RecapPodium[] = podiumRows.map((row) => ({
    period: row.period,
    rank: row.rank,
    gameName: row.gameName,
    votes: row.votes,
    platinumId: row.platinumId,
  }));

  const months = [...monthCounts.entries()].map(([key, count]) => ({
    key,
    count,
  }));
  const platforms = [...platformCounts.entries()].map(([platform, count]) => ({
    platform,
    count,
  }));

  const stats = buildRecap({
    year,
    months,
    platforms,
    votesReceived,
    podiums,
    previousYear,
  });

  return {
    year,
    stats,
    months: stats.months,
    platforms: stats.platforms,
    totalPlatinums: stats.totalPlatinums,
    votesReceived: stats.votesReceived,
    topPlate,
    grid: {
      items: orderedPlates.slice(0, MAX_RECAP_GRID_LIMIT).map(toPlatinumView),
      total: orderedPlates.length,
    },
    podiums: stats.podiums,
    previousYear,
    availableYears,
  };
}
