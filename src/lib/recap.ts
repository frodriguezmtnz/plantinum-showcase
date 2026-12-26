import { getCurrentPeriod, getYearBounds } from '@/lib/period';

export { getYearBounds };

/** Earliest year a hunter could have a published platinum on the board. */
export const MIN_RECAP_YEAR = 2006;

/** Cap the "Platinums earned in {year}" grid to avoid a massive render. */
export const MAX_RECAP_GRID_LIMIT = 12;

export interface RecapMonthCount {
  /** "YYYY-MM" period key on the Europe/Madrid calendar. */
  key: string;
  count: number;
}

export interface RecapPlatformCount {
  platform: string;
  count: number;
}

export interface RecapPodium {
  period: string;
  rank: number;
  gameName: string;
  votes: number;
  /** Frozen snapshot link; null when the plate was deleted after the month closed. */
  platinumId: string | null;
}

export interface RecapComparison {
  kind: 'first-year' | 'change';
  previousYear: number;
  /** Platinums earned this year minus the previous year's (0 for first year). */
  delta: number;
  /** Honest, ready-to-render line: "+3 platinums vs 2025" or "First year on the board". */
  label: string;
}

export interface RecapStats {
  year: number;
  /** All twelve months of the year in calendar order, zero-filled. */
  months: RecapMonthCount[];
  totalPlatinums: number;
  activeMonths: number;
  /** Consecutive active months inside this year only. */
  longestStreak: number;
  /** Month with the most platinums (earliest wins ties); null when there are none. */
  bestMonth: RecapMonthCount | null;
  /** Platinums per active month, 0 when no month was active. */
  averagePerActiveMonth: number;
  platforms: RecapPlatformCount[];
  votesReceived: number;
  comparison: RecapComparison;
  podiums: RecapPodium[];
}

export interface RecapBuildInput {
  year: number;
  /** Monthly counts for the year (sparse input is fine; missing months become 0). */
  months: { key: string; count: number }[];
  platforms: { platform: string; count: number }[];
  votesReceived: number;
  podiums: RecapPodium[];
  /** Previous year's platinum count when that year had any public activity. */
  previousYear: { year: number; platinums: number } | null;
}

const RECAP_YEAR_PATTERN = /^\d{4}$/;
const PLATFORM_ORDER = ['PS5', 'PS4', 'PS3'];

/** Highest year accepted right now on the Europe/Madrid clock. */
export function maxRecapYear(now: Date = new Date()): number {
  return Number(getCurrentPeriod(now).slice(0, 4));
}

/**
 * Validate the `[year]` route segment. Only plain four-digit years between
 * 2006 and the current Europe/Madrid year are accepted; anything else 404s.
 */
export function parseRecapYear(
  raw: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!raw || !RECAP_YEAR_PATTERN.test(raw)) return null;
  const year = Number(raw);
  if (year < MIN_RECAP_YEAR || year > maxRecapYear(now)) return null;
  return year;
}

/**
 * Public canonical path for a hunter's yearly recap. Shared by the page,
 * internal links and the sitemap so the URL shape stays in one place.
 */
export function recapPath(username: string, year: number): string {
  return `/u/${encodeURIComponent(username)}/recap/${year}`;
}

/** The twelve "YYYY-MM" keys of a calendar year, in order. */
export function getRecapYearMonths(year: number): RecapMonthCount[] {
  return Array.from({ length: 12 }, (_, index) => ({
    key: `${year}-${String(index + 1).padStart(2, '0')}`,
    count: 0,
  }));
}

function comparePlatforms(a: RecapPlatformCount, b: RecapPlatformCount): number {
  const aIndex = PLATFORM_ORDER.indexOf(a.platform);
  const bIndex = PLATFORM_ORDER.indexOf(b.platform);
  if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
  if (aIndex !== -1) return -1;
  if (bIndex !== -1) return 1;
  return a.platform.localeCompare(b.platform);
}

function buildComparison(
  year: number,
  totalPlatinums: number,
  previousYear: { year: number; platinums: number } | null,
): RecapComparison {
  if (!previousYear) {
    return {
      kind: 'first-year',
      previousYear: year - 1,
      delta: 0,
      label: 'First year on the board',
    };
  }

  const delta = totalPlatinums - previousYear.platinums;
  if (delta > 0) {
    return {
      kind: 'change',
      previousYear: previousYear.year,
      delta,
      label: `+${delta} platinum${delta === 1 ? '' : 's'} vs ${previousYear.year}`,
    };
  }
  if (delta < 0) {
    const drop = Math.abs(delta);
    return {
      kind: 'change',
      previousYear: previousYear.year,
      delta,
      label: `-${drop} platinum${drop === 1 ? '' : 's'} vs ${previousYear.year}`,
    };
  }
  return {
    kind: 'change',
    previousYear: previousYear.year,
    delta: 0,
    label:
      totalPlatinums > 0
        ? `Same platinum count as ${previousYear.year}`
        : `No platinums in ${year} or ${previousYear.year}`,
  };
}

/**
 * Pure recap aggregation. Everything the yearly page shows is derived here
 * from real counts, so the rules (zero-filled months, streaks inside the year,
 * comparison copy) stay unit-testable without a database.
 */
export function buildRecap(input: RecapBuildInput): RecapStats {
  const { year } = input;
  const countsByKey = new Map<string, number>();
  for (const month of input.months) {
    if (month.key.startsWith(`${year}-`)) {
      countsByKey.set(month.key, (countsByKey.get(month.key) ?? 0) + month.count);
    }
  }

  const months = getRecapYearMonths(year).map((month) => ({
    key: month.key,
    count: countsByKey.get(month.key) ?? 0,
  }));

  const totalPlatinums = months.reduce((sum, month) => sum + month.count, 0);
  const activeMonths = months.filter((month) => month.count > 0).length;

  const streak = months.reduce(
    (state, month) => {
      const current = month.count > 0 ? state.current + 1 : 0;
      return {
        current,
        best: Math.max(state.best, current),
      };
    },
    { current: 0, best: 0 },
  );

  const bestMonth = months.reduce<RecapMonthCount | null>((best, month) => {
    if (month.count === 0) return best;
    if (!best || month.count > best.count) return month;
    return best;
  }, null);

  const platformCounts = new Map<string, number>();
  for (const row of input.platforms) {
    if (row.count > 0) {
      platformCounts.set(row.platform, (platformCounts.get(row.platform) ?? 0) + row.count);
    }
  }
  const platforms = [...platformCounts.entries()]
    .map(([platform, count]) => ({ platform, count }))
    .sort(comparePlatforms);

  const podiums = [...input.podiums].sort((a, b) =>
    a.period === b.period ? a.rank - b.rank : a.period.localeCompare(b.period),
  );

  return {
    year,
    months,
    totalPlatinums,
    activeMonths,
    longestStreak: streak.best,
    bestMonth,
    averagePerActiveMonth:
      activeMonths > 0 ? totalPlatinums / activeMonths : 0,
    platforms,
    votesReceived: input.votesReceived,
    comparison: buildComparison(year, totalPlatinums, input.previousYear),
    podiums,
  };
}
