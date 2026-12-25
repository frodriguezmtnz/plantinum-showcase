const PERIOD_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
});

// Period labels are plain "YYYY-MM" strings parsed on the UTC calendar, so the
// month name must be read on the same clock or it can slip a month at the edge.
const PERIOD_LABEL_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

const PERIOD_SHORT_LABEL_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
});

// Calendar day on the same Madrid clock the voting periods use.
const MADRID_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const MADRID_MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Madrid',
  month: 'long',
  year: 'numeric',
});

const PERIOD_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** True for a well-formed "YYYY-MM" period key. */
export function isPeriodKey(value: string): boolean {
  return PERIOD_KEY_PATTERN.test(value);
}

/**
 * Neighbours of a period inside a newest-first list (as returned by
 * `getArchivedPeriods`). Months without a snapshot are skipped on purpose.
 */
export function getArchiveNeighbors(
  periods: string[],
  period: string,
): { newer: string | null; older: string | null } {
  const index = periods.indexOf(period);
  if (index === -1) return { newer: null, older: null };
  return {
    newer: index > 0 ? periods[index - 1]! : null,
    older: index < periods.length - 1 ? periods[index + 1]! : null,
  };
}

export function getCurrentPeriod(date: Date = new Date()): string {
  const parts = PERIOD_FORMATTER.formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return `${year}-${month}`;
}

const MADRID_WALL_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Offset of Europe/Madrid from UTC at a given instant, in milliseconds. */
function madridOffsetMs(instant: Date): number {
  const parts = MADRID_WALL_FORMATTER.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - instant.getTime();
}

/** The UTC instant of 00:00 on the first day of a Madrid calendar month. */
function madridMonthStartUtc(year: number, month: number): Date {
  const wallClock = Date.UTC(year, month - 1, 1);
  let instant = new Date(wallClock - madridOffsetMs(new Date(wallClock)));
  // Re-evaluate once: the offset at the resolved instant can differ around a
  // DST transition (Madrid changes at 02:00, but keep this generic).
  const refined = wallClock - madridOffsetMs(instant);
  if (refined !== instant.getTime()) instant = new Date(refined);
  return instant;
}

/**
 * UTC range [start, end) covering the current Europe/Madrid calendar month.
 * SQL filters on `createdAt` can use it directly without loading rows.
 */
export function getPeriodBounds(date: Date = new Date()): {
  start: Date;
  end: Date;
} {
  const parts = PERIOD_FORMATTER.formatToParts(date);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    start: madridMonthStartUtc(year, month),
    end: madridMonthStartUtc(nextYear, nextMonth),
  };
}

/**
 * UTC range [start, end) covering a full Europe/Madrid calendar year:
 * 1 January 00:00 Madrid time through 1 January 00:00 the next year. Madrid
 * starts every year on winter time (UTC+1), so the bounds are DST-safe even
 * though DST changes inside the range.
 */
export function getYearBounds(year: number): {
  start: Date;
  end: Date;
} {
  return {
    start: madridMonthStartUtc(year, 1),
    end: madridMonthStartUtc(year + 1, 1),
  };
}

/** Move a "YYYY-MM" period by whole months (negative goes back). */
export function shiftPeriod(period: string, delta: number): string {
  const [year, month] = period.split('-').map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1 + delta, 1));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/** The calendar month before the given date, on the Europe/Madrid clock. */
export function getPreviousPeriod(date: Date = new Date()): string {
  return shiftPeriod(getCurrentPeriod(date), -1);
}

/**
 * Days left in the current month on the Europe/Madrid clock, matching the
 * period boundary used by voting and the Hall of Fame countdown.
 */
export function daysUntilMonthEnd(now: Date = new Date()): number {
  const parts = MADRID_DATE_FORMATTER.formatToParts(now);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return daysInMonth - day;
}

/** "December 2026" for the current Madrid month. */
export function monthYearLabel(now: Date = new Date()): string {
  return MADRID_MONTH_YEAR_FORMATTER.format(now);
}

/** "2026-09" → "September 2026". */
export function formatPeriodLabel(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return PERIOD_LABEL_FORMATTER.format(new Date(Date.UTC(year!, month! - 1, 1)));
}

/** "2026-09" → "Sep". */
export function formatPeriodShortLabel(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return PERIOD_SHORT_LABEL_FORMATTER.format(
    new Date(Date.UTC(year!, month! - 1, 1)),
  );
}

/** The countdown line shown next to the live race. */
export function closeCopy(daysLeft: number): string {
  if (daysLeft <= 0) return 'polls close today';
  if (daysLeft === 1) return 'polls close tomorrow';
  return `polls close in ${daysLeft} days`;
}
