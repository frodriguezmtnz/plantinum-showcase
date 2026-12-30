import { prisma } from '@/lib/prisma';
import { getCurrentPeriod } from '@/lib/period';
import { generatedAvatarUrl } from '@/lib/generated-avatar';

/**
 * Per-period history, built on the immutable `Vote` ledger.
 *
 * `Platinum.monthlyVotes` / `monthlyVotesMonth` are only a cache of the latest
 * period; the `Vote` table keeps a `period` on every row, which makes it the
 * real source of a month's standings. When a month closes we freeze those
 * standings into `MonthlyResult` so later edits, un-votes or deletions cannot
 * rewrite history.
 */

export interface ArchivedEntry {
  /** Stable key for lists — the platinum id the row still points at. */
  id: string;
  platinumId: string;
  gameName: string;
  imageUrl: string;
  imageHint: string;
  width: number;
  height: number;
  platform: string;
  isSpoiler: boolean;
  username: string;
  avatarUrl: string;
  votes: number;
  rank: number;
}

export interface ClosedRanking {
  period: string;
  entries: ArchivedEntry[];
}

interface RankingRow {
  period: string;
  rank: number;
  votes: number;
  platinumId: string;
  gameName: string;
  imageUrl: string;
  imageHint: string;
  width: number;
  height: number;
  platform: string;
  isSpoiler: boolean;
  username: string;
  avatarUrl: string;
}

/** The final standings of a single period, aggregated from the live votes. */
async function buildPeriodRanking(period: string): Promise<RankingRow[]> {
  const grouped = await prisma.vote.groupBy({
    by: ['platinumId'],
    where: { period },
    _count: { platinumId: true },
  });

  if (grouped.length === 0) return [];

  const ordered = [...grouped].sort((a, b) => {
    const diff = b._count.platinumId - a._count.platinumId;
    return diff !== 0 ? diff : a.platinumId.localeCompare(b.platinumId);
  });

  const platinums = await prisma.platinum.findMany({
    where: {
      moderationStatus: 'PUBLISHED',
      id: { in: ordered.map((row) => row.platinumId) },
    },
    include: { user: true },
  });
  const byId = new Map(platinums.map((platinum) => [platinum.id, platinum]));

  const rows: RankingRow[] = [];
  for (const group of ordered) {
    const platinum = byId.get(group.platinumId);
    // A deleted plate cascades its votes away, but never guess if one is missing.
    if (!platinum) continue;
    rows.push({
      period,
      rank: rows.length + 1,
      votes: group._count.platinumId,
      platinumId: platinum.id,
      gameName: platinum.gameName,
      imageUrl: platinum.imageUrl,
      imageHint: platinum.imageHint,
      width: platinum.width,
      height: platinum.height,
      platform: platinum.platform,
      isSpoiler: platinum.isSpoiler,
      username: platinum.user.username ?? 'Unknown',
      avatarUrl:
        platinum.user.image ??
        generatedAvatarUrl(platinum.user.username ?? platinum.user.id),
    });
  }
  return rows;
}

/**
 * Freeze every closed period that still lacks a snapshot. Idempotent: the
 * `@@unique([period, rank])` plus `skipDuplicates` make concurrent callers safe.
 * Best-effort callers should swallow failures — this must never block a vote.
 */
export async function ensureSnapshots(now: Date = new Date()): Promise<number> {
  const current = getCurrentPeriod(now);

  const [votePeriods, snapshotPeriods] = await Promise.all([
    prisma.vote.findMany({
      where: { period: { lt: current } },
      distinct: ['period'],
      select: { period: true },
    }),
    prisma.monthlyResult.findMany({
      distinct: ['period'],
      select: { period: true },
    }),
  ]);

  const frozen = new Set(snapshotPeriods.map((row) => row.period));
  const pending = votePeriods
    .map((row) => row.period)
    .filter((period) => !frozen.has(period));

  let created = 0;
  for (const period of pending) {
    const rows = await buildPeriodRanking(period);
    if (rows.length === 0) continue;
    const result = await prisma.monthlyResult.createMany({
      data: rows,
      skipDuplicates: true,
    });
    created += result.count;
  }
  return created;
}

/**
 * Freeze a single closed period when it has no snapshot yet. The fast path is
 * one lookup; a missing snapshot is built from the live ledger and inserted
 * with `skipDuplicates`, so concurrent callers (first vote of the month, the
 * daily cron, a lazy archive read) never duplicate rows. Current or future
 * periods are never frozen.
 */
export async function ensureSnapshotForPeriod(period: string): Promise<number> {
  if (period >= getCurrentPeriod()) return 0;

  const existing = await prisma.monthlyResult.findFirst({
    where: { period },
    select: { id: true },
  });
  if (existing) return 0;

  const rows = await buildPeriodRanking(period);
  if (rows.length === 0) return 0;

  const result = await prisma.monthlyResult.createMany({
    data: rows,
    skipDuplicates: true,
  });
  return result.count;
}

function toArchivedEntry(row: RankingRow): ArchivedEntry {
  return { id: row.platinumId, ...row };
}

/**
 * Every closed period worth archiving, newest first: frozen snapshots plus
 * closed months that already have votes even if their snapshot is not written
 * yet. Right after the calendar flips the archive lists the month that just
 * closed instead of hiding it until someone votes.
 */
export async function getArchivedPeriods(
  now: Date = new Date(),
): Promise<string[]> {
  const current = getCurrentPeriod(now);
  const [votePeriods, snapshotPeriods] = await Promise.all([
    prisma.vote.findMany({
      where: { period: { lt: current } },
      distinct: ['period'],
      select: { period: true },
    }),
    prisma.monthlyResult.findMany({
      distinct: ['period'],
      select: { period: true },
    }),
  ]);

  const periods = new Set<string>();
  for (const row of votePeriods) {
    if (row.period < current) periods.add(row.period);
  }
  for (const row of snapshotPeriods) periods.add(row.period);
  return [...periods].sort((a, b) => b.localeCompare(a));
}

/** The frozen standings of a given period, falling back to live votes. */
export async function getArchivedRanking(
  period: string,
  limit = 12,
): Promise<ClosedRanking> {
  // Lazy self-heal: a closed month read for the first time gets frozen now,
  // so history cannot be rewritten by later un-votes even if the cron and the
  // first vote of the new month never ran.
  await ensureSnapshotForPeriod(period);

  const frozen = await prisma.monthlyResult.findMany({
    where: { period },
    orderBy: { rank: 'asc' },
    take: limit,
  });

  if (frozen.length > 0) {
    return {
      period,
      // A plate deleted after the month closed loses its image too, so rows
      // without a live platinum are not displayable — skip them, keep the
      // rest at their frozen ranks.
      entries: frozen
        .filter((row) => row.platinumId !== null)
        .map((row) =>
          toArchivedEntry({
            period: row.period,
            rank: row.rank,
            votes: row.votes,
            platinumId: row.platinumId!,
            gameName: row.gameName,
            imageUrl: row.imageUrl,
            imageHint: row.imageHint,
            width: row.width,
            height: row.height,
            platform: row.platform,
            isSpoiler: row.isSpoiler,
            username: row.username,
            avatarUrl: row.avatarUrl,
          }),
        ),
    };
  }

  const live = (await buildPeriodRanking(period)).slice(0, limit);
  return { period, entries: live.map(toArchivedEntry) };
}

/**
 * The most recent closed month that actually saw votes, or null when the
 * community has no completed race yet. Used to keep the home populated at the
 * start of a fresh month without ever inventing a standing.
 */
export async function getLatestClosedRanking(
  limit = 12,
  now: Date = new Date(),
): Promise<ClosedRanking | null> {
  const current = getCurrentPeriod(now);
  const periods = await prisma.vote.findMany({
    where: { period: { lt: current } },
    distinct: ['period'],
    select: { period: true },
    orderBy: { period: 'desc' },
  });

  const latest = periods[0]?.period;
  if (!latest) return null;
  return getArchivedRanking(latest, limit);
}
