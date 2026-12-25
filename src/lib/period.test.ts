import { describe, expect, it } from 'vitest';
import {
  closeCopy,
  daysUntilMonthEnd,
  formatPeriodLabel,
  formatPeriodShortLabel,
  getArchiveNeighbors,
  getCurrentPeriod,
  getPeriodBounds,
  getPreviousPeriod,
  getYearBounds,
  isPeriodKey,
  monthYearLabel,
  shiftPeriod,
} from '@/lib/period';

describe('getCurrentPeriod', () => {
  it('formats a mid-month date as YYYY-MM', () => {
    expect(getCurrentPeriod(new Date('2026-09-15T12:00:00Z'))).toBe('2026-09');
  });

  it('rolls to the next month at Madrid midnight (winter, UTC+1)', () => {
    expect(getCurrentPeriod(new Date('2026-01-31T22:59:59Z'))).toBe('2026-01');
    expect(getCurrentPeriod(new Date('2026-01-31T23:00:00Z'))).toBe('2026-02');
  });

  it('rolls to the next month at Madrid midnight (summer, UTC+2)', () => {
    expect(getCurrentPeriod(new Date('2026-05-31T21:59:59Z'))).toBe('2026-05');
    expect(getCurrentPeriod(new Date('2026-05-31T22:00:00Z'))).toBe('2026-06');
  });

  it('rolls over the year boundary', () => {
    expect(getCurrentPeriod(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01');
  });

  it('zero-pads single-digit months', () => {
    expect(getCurrentPeriod(new Date('2026-03-01T12:00:00Z'))).toBe('2026-03');
  });
});

describe('isPeriodKey', () => {
  it('accepts well-formed YYYY-MM keys', () => {
    expect(isPeriodKey('2026-01')).toBe(true);
    expect(isPeriodKey('2026-12')).toBe(true);
  });

  it('rejects malformed or out-of-range months', () => {
    expect(isPeriodKey('2026-00')).toBe(false);
    expect(isPeriodKey('2026-13')).toBe(false);
    expect(isPeriodKey('2026-1')).toBe(false);
    expect(isPeriodKey('26-01')).toBe(false);
    expect(isPeriodKey('2026-01-01')).toBe(false);
    expect(isPeriodKey('../2026-01')).toBe(false);
  });
});

describe('getArchiveNeighbors', () => {
  const periods = ['2026-11', '2026-10', '2026-08'];

  it('returns the adjacent snapshots, skipping missing months', () => {
    expect(getArchiveNeighbors(periods, '2026-10')).toEqual({
      newer: '2026-11',
      older: '2026-08',
    });
  });

  it('returns null at both ends of the archive', () => {
    expect(getArchiveNeighbors(periods, '2026-11')).toEqual({
      newer: null,
      older: '2026-10',
    });
    expect(getArchiveNeighbors(periods, '2026-08')).toEqual({
      newer: '2026-10',
      older: null,
    });
  });

  it('returns nulls when the period is not archived', () => {
    expect(getArchiveNeighbors(periods, '2026-09')).toEqual({
      newer: null,
      older: null,
    });
  });
});

describe('shiftPeriod', () => {
  it('steps back a month', () => {
    expect(shiftPeriod('2026-10', -1)).toBe('2026-09');
  });

  it('steps forward across a year boundary', () => {
    expect(shiftPeriod('2026-12', 1)).toBe('2027-01');
  });

  it('steps back across a year boundary', () => {
    expect(shiftPeriod('2026-01', -1)).toBe('2025-12');
  });

  it('skips multiple months at once', () => {
    expect(shiftPeriod('2026-03', -5)).toBe('2025-10');
  });
});

describe('getPreviousPeriod', () => {
  it('returns the Madrid month before the date', () => {
    expect(getPreviousPeriod(new Date('2026-10-15T12:00:00Z'))).toBe('2026-09');
  });

  it('rolls back across the year boundary on the Madrid clock', () => {
    expect(getPreviousPeriod(new Date('2026-01-01T00:30:00Z'))).toBe('2025-12');
  });
});

describe('formatPeriodLabel', () => {
  it('renders a readable month and year', () => {
    expect(formatPeriodLabel('2026-09')).toBe('September 2026');
  });

  it('does not slip a month on the first of the month', () => {
    expect(formatPeriodLabel('2026-01')).toBe('January 2026');
  });
});

describe('formatPeriodShortLabel', () => {
  it('renders a short month', () => {
    expect(formatPeriodShortLabel('2026-09')).toBe('Sep');
  });

  it('does not slip a month on the first of the month', () => {
    expect(formatPeriodShortLabel('2026-01')).toBe('Jan');
  });
});

describe('daysUntilMonthEnd', () => {
  it('counts the remaining days mid-month', () => {
    expect(daysUntilMonthEnd(new Date('2026-12-15T12:00:00Z'))).toBe(16);
  });

  it('uses the Madrid calendar when UTC is still on the previous month', () => {
    expect(daysUntilMonthEnd(new Date('2026-11-30T23:30:00Z'))).toBe(30);
    expect(daysUntilMonthEnd(new Date('2026-12-31T23:30:00Z'))).toBe(30);
  });

  it('handles leap-year February', () => {
    expect(daysUntilMonthEnd(new Date('2028-02-10T12:00:00Z'))).toBe(19);
  });
});

describe('monthYearLabel', () => {
  it('formats the Madrid month and year', () => {
    expect(monthYearLabel(new Date('2026-12-15T12:00:00Z'))).toBe('December 2026');
  });

  it('rolls over at Madrid midnight, not UTC midnight', () => {
    expect(monthYearLabel(new Date('2026-11-30T23:30:00Z'))).toBe('December 2026');
    expect(monthYearLabel(new Date('2026-12-31T23:30:00Z'))).toBe('January 2027');
  });
});

describe('getPeriodBounds', () => {
  it('bounds a winter month in UTC (Madrid is UTC+1)', () => {
    const { start, end } = getPeriodBounds(new Date('2026-01-15T12:00:00Z'));
    expect(start.toISOString()).toBe('2025-12-31T23:00:00.000Z');
    expect(end.toISOString()).toBe('2026-01-31T23:00:00.000Z');
  });

  it('bounds a summer month in UTC (Madrid is UTC+2)', () => {
    const { start, end } = getPeriodBounds(new Date('2026-07-15T12:00:00Z'));
    expect(start.toISOString()).toBe('2026-06-30T22:00:00.000Z');
    expect(end.toISOString()).toBe('2026-07-31T22:00:00.000Z');
  });

  it('handles the DST switch months (March and October)', () => {
    const march = getPeriodBounds(new Date('2026-03-15T12:00:00Z'));
    expect(march.start.toISOString()).toBe('2026-02-28T23:00:00.000Z');
    expect(march.end.toISOString()).toBe('2026-03-31T22:00:00.000Z');

    const october = getPeriodBounds(new Date('2026-10-15T12:00:00Z'));
    expect(october.start.toISOString()).toBe('2026-09-30T22:00:00.000Z');
    expect(october.end.toISOString()).toBe('2026-10-31T23:00:00.000Z');
  });

  it('rolls the end over the year boundary', () => {
    const { start, end } = getPeriodBounds(new Date('2026-12-31T22:30:00Z'));
    expect(start.toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T23:00:00.000Z');
  });

  it('agrees with getCurrentPeriod at the Madrid month edge', () => {
    const justBefore = new Date('2026-01-31T22:59:59Z');
    const justAfter = new Date('2026-01-31T23:00:00Z');
    expect(getCurrentPeriod(justBefore)).toBe('2026-01');
    expect(getCurrentPeriod(justAfter)).toBe('2026-02');
    expect(getPeriodBounds(justBefore).end.toISOString()).toBe(justAfter.toISOString());
    expect(getPeriodBounds(justAfter).start.toISOString()).toBe(justAfter.toISOString());
  });
});

describe('getYearBounds', () => {
  it('bounds a winter year in UTC (Madrid is UTC+1 at both edges)', () => {
    const { start, end } = getYearBounds(2026);
    expect(start.toISOString()).toBe('2025-12-31T23:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T23:00:00.000Z');
  });

  it('spans 365 days in a common year and 366 in a leap year across DST switches', () => {
    const common = getYearBounds(2026);
    expect(common.end.getTime() - common.start.getTime()).toBe(
      365 * 24 * 60 * 60 * 1000,
    );

    const leap = getYearBounds(2028);
    expect(leap.start.toISOString()).toBe('2027-12-31T23:00:00.000Z');
    expect(leap.end.toISOString()).toBe('2028-12-31T23:00:00.000Z');
    expect(leap.end.getTime() - leap.start.getTime()).toBe(
      366 * 24 * 60 * 60 * 1000,
    );
  });

  it('agrees with getCurrentPeriod at the Madrid year edge', () => {
    const justBefore = new Date('2026-12-31T22:59:59.999Z');
    const justAfter = new Date('2026-12-31T23:00:00.000Z');

    expect(getCurrentPeriod(justBefore)).toBe('2026-12');
    expect(getCurrentPeriod(justAfter)).toBe('2027-01');
    expect(getYearBounds(2026).end.toISOString()).toBe(justAfter.toISOString());
    expect(getYearBounds(2027).start.toISOString()).toBe(
      justAfter.toISOString(),
    );
  });
});

describe('closeCopy', () => {
  it('reads as today at the wire', () => {
    expect(closeCopy(0)).toBe('polls close today');
    expect(closeCopy(-2)).toBe('polls close today');
  });

  it('reads as tomorrow at one day', () => {
    expect(closeCopy(1)).toBe('polls close tomorrow');
  });

  it('counts the remaining days', () => {
    expect(closeCopy(2)).toBe('polls close in 2 days');
    expect(closeCopy(30)).toBe('polls close in 30 days');
  });
});
