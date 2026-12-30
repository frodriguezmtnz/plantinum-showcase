import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Postgres integration suite for the yearly recap data layer. Runs only when
 * TEST_DATABASE_URL is set (CI service DB), uses fixed far-past years plus a
 * per-run stamp so it never touches real rows, and cleans everything up.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('recap-data.ts — Postgres integration', () => {
  let recapData: typeof import('@/lib/recap-data');
  let prisma: (typeof import('@/lib/prisma'))['prisma'];

  const stamp = Date.now();
  const testYear = 2017;
  const prevYear = 2016;
  const nextYear = 2018;
  const hiddenOnlyYear = 2015;
  const emptyYear = 2014;

  const u = {
    alice: `it-recap-${stamp}-alice`,
    bob: `it-recap-${stamp}-bob`,
    carol: `it-recap-${stamp}-carol`,
    dave: `it-recap-${stamp}-dave`,
    erin: `it-recap-${stamp}-erin`,
  };
  const erinUsername = `it_recap_erin_${stamp}`;
  const aliceUsername = `it_recap_alice_${stamp}`;
  const oldAliceUsername = `it_recap_old_${stamp}`;
  const bobUsername = `it_recap_bob_${stamp}`;
  const carolUsername = `it_recap_carol_${stamp}`;
  const otherUsername = `it_recap_other_${stamp}`;
  const ancientYear = 2005;

  const p = {
    a: `it-recap-${stamp}-plate-a`,
    b: `it-recap-${stamp}-plate-b`,
    old: `it-recap-${stamp}-plate-old`,
    prev: `it-recap-${stamp}-plate-prev`,
    hidden: `it-recap-${stamp}-plate-hidden`,
    hiddenOnly: `it-recap-${stamp}-plate-hidden-only`,
    boundaryJan: `it-recap-${stamp}-plate-boundary-jan`,
    boundaryNext: `it-recap-${stamp}-plate-boundary-next`,
    bob: `it-recap-${stamp}-plate-bob`,
    ancient: `it-recap-${stamp}-plate-ancient`,
    dave: `it-recap-${stamp}-plate-dave`,
    erin: `it-recap-${stamp}-plate-erin`,
  };

  const snapshotPeriods = [
    `${testYear}-02`,
    `${testYear}-07`,
    `${testYear}-09`,
    `${testYear}-10`,
    `${prevYear}-12`,
    // Vote periods already frozen (by someone else) so the lazy self-heal in
    // getUserRecap does not invent extra podiums for the fixture users.
    `${testYear}-01`,
    `${testYear}-05`,
    `${prevYear}-11`,
  ];
  const selfHealYear = 2019;
  const selfHealPeriod = `${selfHealYear}-06`;

  const plate = (
    id: string,
    userId: string,
    gameName: string,
    platform: string,
    platinumDate: string,
    overrides: {
      votes?: number;
      moderationStatus?: 'PUBLISHED' | 'HIDDEN';
    } = {},
  ) => ({
    id,
    userId,
    gameName,
    platform,
    hash: `hash-${id}`,
    imageUrl: `/api/images/${id}`,
    imageHint: 'test',
    width: 1600,
    height: 900,
    votes: overrides.votes ?? 0,
    platinumDate: new Date(platinumDate),
    moderationStatus: overrides.moderationStatus ?? 'PUBLISHED',
  });

  const snapshot = (
    period: string,
    rank: number,
    username: string,
    gameName: string,
    votes: number,
    platinumId: string | null,
  ) => ({
    period,
    rank,
    votes,
    platinumId,
    gameName,
    imageUrl: `/api/images/${gameName}`,
    imageHint: 'test',
    width: 1600,
    height: 900,
    platform: 'PS5',
    isSpoiler: false,
    username,
    avatarUrl: '/api/generated-avatars/x?v=1',
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    recapData = await import('@/lib/recap-data');
    prisma = (await import('@/lib/prisma')).prisma;

    await prisma.user.createMany({
      data: [
        {
          id: u.alice,
          email: `it-recap-alice-${stamp}@test.local`,
          username: aliceUsername,
        },
        {
          id: u.bob,
          email: `it-recap-bob-${stamp}@test.local`,
          username: bobUsername,
        },
        {
          id: u.carol,
          email: `it-recap-carol-${stamp}@test.local`,
          username: carolUsername,
        },
        {
          // Account without a handle never produces a canonical recap URL.
          id: u.dave,
          email: `it-recap-dave-${stamp}@test.local`,
        },
        {
          id: u.erin,
          email: `it-recap-erin-${stamp}@test.local`,
          username: erinUsername,
        },
      ],
    });

    await prisma.usernameHistory.create({
      data: {
        username: oldAliceUsername,
        usernameLower: oldAliceUsername.toLowerCase(),
        userId: u.alice,
      },
    });

    await prisma.platinum.createMany({
      data: [
        // 2017 plates: two in March, one at the Madrid New Year boundary (Jan).
        plate(p.a, u.alice, 'Recap Plate A', 'PS5', `${testYear}-03-15T10:00:00Z`, {
          // Inflated cache: the recap must count Vote.period rows, not this.
          votes: 99,
        }),
        plate(p.b, u.alice, 'Recap Plate B', 'PS4', `${testYear}-03-20T10:00:00Z`),
        plate(
          p.boundaryJan,
          u.alice,
          'Recap Boundary Jan',
          'PS5',
          `${prevYear}-12-31T23:30:00Z`,
        ),
        // Prev year plates (comparison baseline: 2).
        plate(p.old, u.alice, 'Recap Old Plate', 'PS5', `${prevYear}-06-01T10:00:00Z`, {
          votes: 7,
        }),
        plate(p.prev, u.alice, 'Recap Prev Plate', 'PS4', `${prevYear}-08-01T10:00:00Z`),
        // Dec 31 23:30 UTC is already Jan 1 in Madrid -> next year.
        plate(
          p.boundaryNext,
          u.alice,
          'Recap Boundary Next',
          'PS5',
          `${testYear}-12-31T23:30:00Z`,
        ),
        // Hidden plates never count, even for the owner.
        plate(p.hidden, u.alice, 'Recap Hidden Plate', 'PS5', `${testYear}-04-01T10:00:00Z`, {
          moderationStatus: 'HIDDEN',
        }),
        plate(
          p.hiddenOnly,
          u.alice,
          'Recap Hidden Only',
          'PS5',
          `${hiddenOnlyYear}-05-01T10:00:00Z`,
          { moderationStatus: 'HIDDEN' },
        ),
        // Bob only has activity in 2017 (first year on the board).
        plate(p.bob, u.bob, 'Recap Bob Plate', 'PS5', `${testYear}-05-01T10:00:00Z`),
        // Before the recap window: never an indexable recap.
        plate(p.ancient, u.alice, 'Recap Ancient Plate', 'PS3', `${ancientYear}-05-01T10:00:00Z`),
        // Published plate from a user without username: sitemap excludes it.
        plate(p.dave, u.dave, 'Recap Dave Plate', 'PS5', `${testYear}-05-02T10:00:00Z`),
        // Closed year with votes but no snapshot: pinned by the lazy self-heal.
        plate(p.erin, u.erin, 'Recap Erin Plate', 'PS5', `${selfHealYear}-03-01T10:00:00Z`),
      ],
    });

    await prisma.vote.createMany({
      data: [
        // 2017 votes received on Alice's published plates: pA 1, pOld 2.
        { userId: u.bob, platinumId: p.a, period: `${testYear}-05` },
        { userId: u.bob, platinumId: p.old, period: `${testYear}-01` },
        { userId: u.carol, platinumId: p.old, period: `${testYear}-02` },
        // Hidden plate vote must not count.
        { userId: u.carol, platinumId: p.hidden, period: `${testYear}-06` },
        // Older period on a published plate: counts only in prevYear.
        { userId: u.bob, platinumId: p.prev, period: `${prevYear}-11` },
        // Unsnapshotted vote in a closed year (self-heal test).
        { userId: u.bob, platinumId: p.erin, period: selfHealPeriod },
      ],
    });

    await prisma.monthlyResult.createMany({
      data: [
        // Current handle, stored uppercase, still matches case-insensitively.
        snapshot(
          `${testYear}-02`,
          1,
          aliceUsername.toUpperCase(),
          'Recap Plate A',
          8,
          p.a,
        ),
        // Old reserved handle matched through UsernameHistory.
        snapshot(
          `${testYear}-07`,
          2,
          oldAliceUsername,
          'Recap Old Plate',
          5,
          null,
        ),
        // Someone else's podium is not Alice's.
        snapshot(
          `${testYear}-09`,
          1,
          otherUsername,
          'Someone Else',
          4,
          null,
        ),
        // Rank 4 is not a podium.
        snapshot(
          `${testYear}-10`,
          4,
          aliceUsername,
          'Recap Rank Four',
          3,
          null,
        ),
        // Prev-year podium (comparison year activity, not in 2017 list).
        snapshot(
          `${prevYear}-12`,
          1,
          oldAliceUsername,
          'Recap Prev Podium',
          6,
          p.prev,
        ),
        // Vote periods of the fixture already frozen by someone else: the lazy
        // self-heal sees them and never derives extra podiums from the votes.
        snapshot(`${testYear}-01`, 1, otherUsername, 'Other Jan Podium', 1, null),
        snapshot(`${testYear}-05`, 1, otherUsername, 'Other May Podium', 1, null),
        snapshot(`${prevYear}-11`, 1, otherUsername, 'Other Nov Podium', 1, null),
      ],
    });
  });

  afterAll(async () => {
    await prisma.monthlyResult.deleteMany({
      where: { period: { in: [...snapshotPeriods, selfHealPeriod] } },
    });
    await prisma.usernameHistory.deleteMany({ where: { userId: u.alice } });
    await prisma.vote.deleteMany({
      where: { platinumId: { in: Object.values(p) } },
    });
    await prisma.platinum.deleteMany({
      where: { userId: { in: [u.alice, u.bob, u.carol, u.erin] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [u.alice, u.bob, u.carol, u.dave, u.erin] } },
    });
    await prisma.$disconnect();
  });

  it('lists active years newest first, clamped to 2006..current year', async () => {
    const years = await recapData.getAvailableRecapYears(u.alice, aliceUsername);
    expect(years).toEqual([nextYear, testYear, prevYear]);
    // A year with only hidden plates is not active.
    expect(years).not.toContain(hiddenOnlyYear);
  });

  it('self-heals a closed year podium on the first recap read', async () => {
    expect(
      await prisma.monthlyResult.count({ where: { period: selfHealPeriod } }),
    ).toBe(0);

    const recap = await recapData.getUserRecap(
      { id: u.erin, username: erinUsername },
      selfHealYear,
    );
    expect(recap).not.toBeNull();
    expect(recap?.podiums).toEqual([
      {
        period: selfHealPeriod,
        rank: 1,
        gameName: 'Recap Erin Plate',
        votes: 1,
        platinumId: p.erin,
      },
    ]);
    expect(recap?.votesReceived).toBe(1);
    expect(
      await prisma.monthlyResult.count({ where: { period: selfHealPeriod } }),
    ).toBe(1);
  });

  it('computes the year recap from published plates and Vote.period rows', async () => {
    const recap = await recapData.getUserRecap(
      { id: u.alice, username: aliceUsername },
      testYear,
    );
    expect(recap).not.toBeNull();
    if (!recap) return;

    // Platinums earned in 2017: pA, pB and the Madrid-boundary January plate.
    // The hidden plate and the Dec 31 23:30 UTC plate (Jan 2018 Madrid) are out.
    expect(recap.stats.totalPlatinums).toBe(3);
    expect(recap.grid.total).toBe(3);
    expect(recap.grid.items.map((item) => item.id)).toEqual([
      p.a,
      p.b,
      p.boundaryJan,
    ]);
    expect(recap.months).toHaveLength(12);
    expect(recap.months[0]).toEqual({ key: `${testYear}-01`, count: 1 });
    expect(recap.months[2]).toEqual({ key: `${testYear}-03`, count: 2 });
    expect(recap.months.reduce((sum, month) => sum + month.count, 0)).toBe(3);
    expect(recap.platforms).toEqual([
      { platform: 'PS5', count: 2 },
      { platform: 'PS4', count: 1 },
    ]);

    // Votes come from Vote.period (pA 1 + pOld 2 = 3), not Platinum.votes (99)
    // and never from the hidden plate.
    expect(recap.votesReceived).toBe(3);
    // Old plate still collecting votes in 2017 is the top plate of the year.
    expect(recap.topPlate?.platinum.id).toBe(p.old);
    expect(recap.topPlate?.votesInYear).toBe(2);
    expect(recap.topPlate?.earnedMonth).toBe(`${prevYear}-06`);

    expect(recap.stats.activeMonths).toBe(2);
    expect(recap.stats.longestStreak).toBe(1);
    expect(recap.stats.bestMonth).toEqual({ key: `${testYear}-03`, count: 2 });
    expect(recap.stats.averagePerActiveMonth).toBe(1.5);
    expect(recap.previousYear).toEqual({ year: prevYear, platinums: 2 });
    expect(recap.stats.comparison.label).toBe(`+1 platinum vs ${prevYear}`);
    expect(recap.availableYears).toEqual([nextYear, testYear, prevYear]);
  });

  it('matches podiums by current handle and old handles from UsernameHistory', async () => {
    const recap = await recapData.getUserRecap(
      { id: u.alice, username: aliceUsername },
      testYear,
    );
    expect(recap?.podiums).toEqual([
      {
        period: `${testYear}-02`,
        rank: 1,
        gameName: 'Recap Plate A',
        votes: 8,
        platinumId: p.a,
      },
      {
        period: `${testYear}-07`,
        rank: 2,
        gameName: 'Recap Old Plate',
        votes: 5,
        platinumId: null,
      },
    ]);
  });

  it('assigns the Madrid New Year boundary plate to the Madrid year', async () => {
    const next = await recapData.getUserRecap(
      { id: u.alice, username: aliceUsername },
      nextYear,
    );
    expect(next?.stats.totalPlatinums).toBe(1);
    expect(next?.grid.items.map((item) => item.id)).toEqual([p.boundaryNext]);
    expect(next?.months[0]).toEqual({ key: `${nextYear}-01`, count: 1 });
    expect(next?.votesReceived).toBe(0);
    expect(next?.topPlate).toBeNull();
  });

  it('computes the previous year independently for the comparison', async () => {
    const prev = await recapData.getUserRecap(
      { id: u.alice, username: aliceUsername },
      prevYear,
    );
    expect(prev?.stats.totalPlatinums).toBe(2);
    expect(prev?.votesReceived).toBe(1);
    expect(prev?.topPlate?.platinum.id).toBe(p.prev);
    expect(prev?.podiums).toEqual([
      {
        period: `${prevYear}-12`,
        rank: 1,
        gameName: 'Recap Prev Podium',
        votes: 6,
        platinumId: p.prev,
      },
    ]);
  });

  it('returns null for years without public activity', async () => {
    expect(
      await recapData.getUserRecap(
        { id: u.alice, username: aliceUsername },
        emptyYear,
      ),
    ).toBeNull();
    // Hidden-only activity is not a recap year either.
    expect(
      await recapData.getUserRecap(
        { id: u.alice, username: aliceUsername },
        hiddenOnlyYear,
      ),
    ).toBeNull();
  });

  it('lists indexable recap entries for the sitemap from closed Madrid years', async () => {
    const entries = await recapData.getPublicRecapEntries(
      new Date('2026-12-25T12:00:00Z'),
    );
    const ours = entries.filter(
      (entry) =>
        entry.username === aliceUsername ||
        entry.username === bobUsername ||
        entry.username === carolUsername,
    );

    expect(ours).toEqual([
      {
        username: aliceUsername,
        year: nextYear,
        // Boundary plate: Dec 31 23:30 UTC is Jan 1 in Madrid (next year).
        lastModified: new Date(`${testYear}-12-31T23:30:00Z`),
      },
      {
        username: aliceUsername,
        year: testYear,
        lastModified: new Date(`${testYear}-03-20T10:00:00Z`),
      },
      {
        username: aliceUsername,
        year: prevYear,
        lastModified: new Date(`${prevYear}-08-01T10:00:00Z`),
      },
      {
        username: bobUsername,
        year: testYear,
        lastModified: new Date(`${testYear}-05-01T10:00:00Z`),
      },
    ]);
    // Hidden-only, pre-2006 and handle-less accounts never appear.
    expect(ours.some((entry) => entry.year === hiddenOnlyYear)).toBe(false);
    expect(ours.some((entry) => entry.year === ancientYear)).toBe(false);
    expect(ours.some((entry) => entry.username === carolUsername)).toBe(false);
    expect(entries.some((entry) => entry.username === aliceUsername && entry.year === emptyYear)).toBe(false);
  });

  it('rolls the current recap year at Madrid midnight for the sitemap', async () => {
    const aliceYears = async (now: Date) =>
      (await recapData.getPublicRecapEntries(now))
        .filter((entry) => entry.username === aliceUsername)
        .map((entry) => entry.year);

    // 2018-12-31 22:59 UTC is still 2018 in Madrid: 2018 stays open (noindex).
    expect(
      await aliceYears(new Date(`${nextYear}-12-31T22:59:00Z`)),
    ).not.toContain(nextYear);
    // 2018-12-31 23:30 UTC is already 2019 in Madrid: 2018 is closed and listed.
    expect(
      await aliceYears(new Date(`${nextYear}-12-31T23:30:00Z`)),
    ).toContain(nextYear);
  });

  it('reports a first year on the board when the previous year was empty', async () => {
    const recap = await recapData.getUserRecap(
      { id: u.bob, username: bobUsername },
      testYear,
    );
    expect(recap?.stats.totalPlatinums).toBe(1);
    expect(recap?.votesReceived).toBe(0);
    expect(recap?.previousYear).toBeNull();
    expect(recap?.stats.comparison.kind).toBe('first-year');
    expect(recap?.stats.comparison.label).toBe('First year on the board');
    expect(recap?.availableYears).toEqual([testYear]);
  });
});
