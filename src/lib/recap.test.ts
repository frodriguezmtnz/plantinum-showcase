import { describe, expect, it } from 'vitest';
import {
  buildRecap,
  getRecapYearMonths,
  getYearBounds,
  maxRecapYear,
  parseRecapYear,
  recapPath,
  type RecapBuildInput,
} from '@/lib/recap';

const NOW = new Date('2026-12-25T12:00:00Z');

function input(overrides: Partial<RecapBuildInput> = {}): RecapBuildInput {
  return {
    year: 2026,
    months: [],
    platforms: [],
    votesReceived: 0,
    podiums: [],
    previousYear: null,
    ...overrides,
  };
}

describe('parseRecapYear', () => {
  it('accepts four-digit years inside 2006..current Madrid year', () => {
    expect(parseRecapYear('2006', NOW)).toBe(2006);
    expect(parseRecapYear('2026', NOW)).toBe(2026);
  });

  it('rejects malformed values, out-of-range years and future years', () => {
    for (const raw of [
      null,
      undefined,
      '',
      '2026 ',
      ' 2026',
      '26',
      '2026.0',
      'abcd',
      '-2026',
      '../2026',
      '2026-01',
    ]) {
      expect(parseRecapYear(raw, NOW)).toBeNull();
    }
    expect(parseRecapYear('2005', NOW)).toBeNull();
    expect(parseRecapYear('2027', NOW)).toBeNull();
  });

  it('rolls the upper bound at Madrid midnight, not UTC midnight', () => {
    expect(maxRecapYear(new Date('2026-12-31T22:59:59Z'))).toBe(2026);
    expect(parseRecapYear('2027', new Date('2026-12-31T22:59:59Z'))).toBeNull();
    expect(maxRecapYear(new Date('2026-12-31T23:00:00Z'))).toBe(2027);
    expect(parseRecapYear('2027', new Date('2026-12-31T23:00:00Z'))).toBe(2027);
  });
});

describe('recapPath', () => {
  it('builds and encodes the canonical recap path', () => {
    expect(recapPath('hunter', 2026)).toBe('/u/hunter/recap/2026');
    expect(recapPath('a b/ü?', 2017)).toBe('/u/a%20b%2F%C3%BC%3F/recap/2017');
  });
});

describe('getYearBounds', () => {
  it('puts a plate on the Madrid New Year boundary in the right year', () => {
    const bounds = getYearBounds(2026);
    const atStart = new Date('2025-12-31T23:00:00.000Z');
    const beforeStart = new Date('2025-12-31T22:59:59.999Z');
    const beforeEnd = new Date('2026-12-31T22:59:59.999Z');
    const atEnd = new Date('2026-12-31T23:00:00.000Z');

    expect(bounds.start.toISOString()).toBe(atStart.toISOString());
    expect(bounds.end.toISOString()).toBe(atEnd.toISOString());
    expect(atStart.getTime() >= bounds.start.getTime()).toBe(true);
    expect(beforeStart.getTime() < bounds.start.getTime()).toBe(true);
    expect(beforeEnd.getTime() < bounds.end.getTime()).toBe(true);
    expect(atEnd.getTime() >= bounds.end.getTime()).toBe(true);
  });

  it('handles a leap year', () => {
    const leap = getYearBounds(2028);
    expect(leap.start.toISOString()).toBe('2027-12-31T23:00:00.000Z');
    expect(leap.end.toISOString()).toBe('2028-12-31T23:00:00.000Z');
    expect(leap.end.getTime() - leap.start.getTime()).toBe(
      366 * 24 * 60 * 60 * 1000,
    );
  });
});

describe('getRecapYearMonths', () => {
  it('returns all twelve YYYY-MM keys in order with zero counts', () => {
    const months = getRecapYearMonths(2026);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ key: '2026-01', count: 0 });
    expect(months[11]).toEqual({ key: '2026-12', count: 0 });
  });
});

describe('buildRecap', () => {
  it('zero-fills the year and ignores months from other years', () => {
    const stats = buildRecap(
      input({
        months: [
          { key: '2026-03', count: 2 },
          { key: '2025-12', count: 5 },
        ],
      }),
    );

    expect(stats.months).toHaveLength(12);
    expect(stats.months.map((month) => month.key)).toEqual(
      getRecapYearMonths(2026).map((month) => month.key),
    );
    expect(stats.months[2]).toEqual({ key: '2026-03', count: 2 });
    expect(stats.totalPlatinums).toBe(2);
  });

  it('computes active months, streak, best month and average', () => {
    const stats = buildRecap(
      input({
        months: [
          { key: '2026-01', count: 1 },
          { key: '2026-02', count: 1 },
          { key: '2026-03', count: 2 },
          { key: '2026-04', count: 2 },
          { key: '2026-05', count: 2 },
          { key: '2026-07', count: 1 },
        ],
        votesReceived: 14,
        podiums: [
          {
            period: '2026-07',
            rank: 2,
            gameName: 'Second Place',
            votes: 6,
            platinumId: 'plate-b',
          },
          {
            period: '2026-03',
            rank: 1,
            gameName: 'First Place',
            votes: 9,
            platinumId: null,
          },
        ],
      }),
    );

    expect(stats.totalPlatinums).toBe(9);
    expect(stats.activeMonths).toBe(6);
    expect(stats.longestStreak).toBe(5);
    expect(stats.bestMonth).toEqual({ key: '2026-03', count: 2 });
    expect(stats.averagePerActiveMonth).toBe(1.5);
    expect(stats.votesReceived).toBe(14);
    // Podiums are sorted chronologically, then by rank.
    expect(stats.podiums.map((podium) => podium.period)).toEqual([
      '2026-03',
      '2026-07',
    ]);
  });

  it('breaks best-month ties with the earliest month', () => {
    const stats = buildRecap(
      input({
        months: [
          { key: '2026-04', count: 3 },
          { key: '2026-02', count: 3 },
          { key: '2026-06', count: 1 },
        ],
      }),
    );
    expect(stats.bestMonth).toEqual({ key: '2026-02', count: 3 });
  });

  it('keeps streaks inside the evaluated year', () => {
    const stats = buildRecap(
      input({
        months: [
          { key: '2025-12', count: 1 },
          { key: '2026-11', count: 1 },
          { key: '2026-12', count: 1 },
        ],
      }),
    );
    expect(stats.totalPlatinums).toBe(2);
    expect(stats.longestStreak).toBe(2);
    expect(stats.activeMonths).toBe(2);
  });

  it('returns neutral values when there are no platinums', () => {
    const stats = buildRecap(
      input({ previousYear: { year: 2025, platinums: 4 } }),
    );
    expect(stats.totalPlatinums).toBe(0);
    expect(stats.activeMonths).toBe(0);
    expect(stats.longestStreak).toBe(0);
    expect(stats.bestMonth).toBeNull();
    expect(stats.averagePerActiveMonth).toBe(0);
  });

  it('sorts platforms PS5, PS4, PS3 then alphabetical and drops zeros', () => {
    const stats = buildRecap(
      input({
        platforms: [
          { platform: 'Xbox', count: 1 },
          { platform: 'PS4', count: 2 },
          { platform: 'PS5', count: 3 },
          { platform: 'PS3', count: 0 },
          { platform: 'Arcade', count: 1 },
        ],
      }),
    );
    expect(stats.platforms).toEqual([
      { platform: 'PS5', count: 3 },
      { platform: 'PS4', count: 2 },
      { platform: 'Arcade', count: 1 },
      { platform: 'Xbox', count: 1 },
    ]);
  });

  it('writes an honest year-over-year comparison from real counts', () => {
    const firstYear = buildRecap(input());
    expect(firstYear.comparison).toEqual({
      kind: 'first-year',
      previousYear: 2025,
      delta: 0,
      label: 'First year on the board',
    });

    const up = buildRecap(
      input({
        months: [{ key: '2026-05', count: 5 }],
        previousYear: { year: 2025, platinums: 2 },
      }),
    );
    expect(up.comparison.kind).toBe('change');
    expect(up.comparison.delta).toBe(3);
    expect(up.comparison.label).toBe('+3 platinums vs 2025');

    const upOne = buildRecap(
      input({
        months: [{ key: '2026-05', count: 2 }],
        previousYear: { year: 2025, platinums: 1 },
      }),
    );
    expect(upOne.comparison.label).toBe('+1 platinum vs 2025');

    const down = buildRecap(
      input({
        months: [{ key: '2026-05', count: 1 }],
        previousYear: { year: 2025, platinums: 3 },
      }),
    );
    expect(down.comparison.delta).toBe(-2);
    expect(down.comparison.label).toBe('-2 platinums vs 2025');

    const same = buildRecap(
      input({
        months: [{ key: '2026-05', count: 2 }],
        previousYear: { year: 2025, platinums: 2 },
      }),
    );
    expect(same.comparison.delta).toBe(0);
    expect(same.comparison.label).toBe('Same platinum count as 2025');

    const bothZero = buildRecap(
      input({
        votesReceived: 3,
        previousYear: { year: 2025, platinums: 0 },
      }),
    );
    expect(bothZero.comparison.label).toBe('No platinums in 2026 or 2025');
  });
});
