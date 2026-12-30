import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCurrentPeriod, getPeriodBounds } from '@/lib/period';

/**
 * Postgres integration suite for the data layer. It only runs when
 * TEST_DATABASE_URL is set (CI points it at the service DB after
 * `prisma migrate deploy`), so local `pnpm test` stays green without a DB.
 * Rows are prefixed with a per-run stamp and cleaned up in afterAll.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('data.ts — Postgres integration', () => {
  let data: typeof import('@/lib/data');
  let history: typeof import('@/lib/history');
  let prisma: (typeof import('@/lib/prisma'))['prisma'];

  const stamp = Date.now();
  const u = {
    alice: `it-${stamp}-alice`,
    bob: `it-${stamp}-bob`,
    carol: `it-${stamp}-carol`,
  };
  const p = {
    a: `it-${stamp}-plate-a`,
    b: `it-${stamp}-plate-b`,
    c: `it-${stamp}-plate-c`,
    d: `it-${stamp}-plate-d`,
    e: `it-${stamp}-plate-e`,
    f: `it-${stamp}-plate-f`, // hidden (moderation)
    g: `it-${stamp}-plate-g`, // under review, screener still running
    h: `it-${stamp}-plate-h`, // under review, waiting on a human
  };
  const period = getCurrentPeriod();
  // A far-past, test-only period: never collides with real history and is
  // always behind the current Madrid month, so it is a closed race.
  const closedPeriod = '2020-01';
  const archivePeriod = '2020-02';
  const lazyPeriod = '2020-03';

  const platinum = (
    id: string,
    userId: string,
    gameName: string,
    platform: string,
    votes: number,
    monthlyVotes: number,
    monthlyVotesMonth: string | null,
    platinumDate: string,
    createdAt?: string,
  ) => ({
    id,
    userId,
    gameName,
    platform,
    hash: `hash-${id}`,
    imageUrl: `https://example.test/${id}.avif`,
    imageHint: 'test',
    width: 1600,
    height: 900,
    votes,
    monthlyVotes,
    monthlyVotesMonth,
    platinumDate: new Date(platinumDate),
    createdAt: createdAt ? new Date(createdAt) : new Date(platinumDate),
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    data = await import('@/lib/data');
    history = await import('@/lib/history');
    prisma = (await import('@/lib/prisma')).prisma;

    await prisma.user.createMany({
      data: [
        {
          id: u.alice,
          email: `it-alice-${stamp}@test.local`,
          username: `it_alice_${stamp}`,
          bio: 'Trophy hunter',
          psnProfileUrl: 'https://psnprofiles.com/alice',
        },
        { id: u.bob, email: `it-bob-${stamp}@test.local`, username: `it_bob_${stamp}` },
        { id: u.carol, email: `it-carol-${stamp}@test.local`, username: `it_carol_${stamp}` },
      ],
    });
    await prisma.platinum.createMany({
      data: [
        platinum(p.a, u.alice, 'Bloodborne Integration', 'PS4', 7, 5, period, '2026-01-01'),
        platinum(p.b, u.bob, 'Cyberpunk Integration', 'PS5', 4, 3, period, '2026-02-01'),
        platinum(p.c, u.carol, 'Ghost of Yotei Integration', 'PS5', 120, 99, '2020-01', '2026-03-01'),
        platinum(p.d, u.alice, 'Astro Bot Integration', 'PS5', 0, 0, null, '2026-04-01'),
        platinum(p.e, u.alice, 'Hollow Knight Integration', 'PC', 0, 0, null, '2020-01-01', new Date().toISOString()),
        {
          ...platinum(p.f, u.alice, 'Hidden Integration', 'PS5', 9, 9, period, '2026-05-01'),
          moderationStatus: 'HIDDEN',
        },
      ],
    });
    await prisma.vote.createMany({
      data: [
        { userId: u.bob, platinumId: p.a, period },
        { userId: u.alice, platinumId: p.b, period },
        // A closed month: p.c wins with 2 votes, p.a and p.b tie at 1.
        { userId: u.alice, platinumId: p.c, period: closedPeriod },
        { userId: u.bob, platinumId: p.c, period: closedPeriod },
        { userId: u.carol, platinumId: p.a, period: closedPeriod },
        { userId: u.carol, platinumId: p.b, period: closedPeriod },
      ],
    });
  });

  afterAll(async () => {
    await prisma.report.deleteMany({ where: { platinumId: { in: Object.values(p) } } });
    await prisma.vote.deleteMany({ where: { platinumId: { in: Object.values(p) } } });
    // Snapshots have no FK, so the frozen rows for the test period are cleared
    // explicitly — this runs only against the dedicated test database.
    await prisma.monthlyResult.deleteMany({
      where: { period: { in: [closedPeriod, archivePeriod, lazyPeriod, period] } },
    });
    await prisma.platinum.deleteMany({ where: { id: { in: Object.values(p) } } });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(u) } } });
    await prisma.$disconnect();
  });

  it('ranks only the current period and by monthly votes', async () => {
    const ranked = await data.getMonthlyRanking(10);
    expect(ranked.map((x) => x.id)).toEqual([p.a, p.b]);
    expect(ranked[0]!.monthlyVotes).toBe(5);
  });

  it('flags the viewer\'s votes in the ranking', async () => {
    const ranked = await data.getMonthlyRanking(10, u.bob);
    expect(ranked.find((x) => x.id === p.a)?.hasVoted).toBe(true);
    expect(ranked.find((x) => x.id === p.b)?.hasVoted).toBe(false);
  });

  it('hides stale-period tallies behind zero monthly votes', async () => {
    const [view] = await data.getLatestPlatinums(100);
    const stale = (await data.getPlatinumsByUserId(u.carol))[0]!;
    expect(stale.monthlyVotes).toBe(0);
    expect(stale.votes).toBe(120);
    expect(view!.id).toBe(p.d);
  });

  it('keeps the hall of fame inside the current month', async () => {
    const fame = await data.getHallOfFame(3);
    expect(fame.map((x) => x.id)).toEqual([p.a, p.b]);
  });

  it('orders latest platinums by platinum date', async () => {
    const latest = await data.getLatestPlatinums(4);
    expect(latest.map((x) => x.id)).toEqual([p.d, p.c, p.b, p.a]);
  });

  it('paginates with hasMore and offset windows', async () => {
    const page1 = await data.getPlatinumsPage({ limit: 2 });
    expect(page1.items.map((x) => x.platinum.id)).toEqual([p.d, p.c]);
    expect(page1.hasMore).toBe(true);
    const page2 = await data.getPlatinumsPage({ limit: 2, offset: 2 });
    expect(page2.items.map((x) => x.platinum.id)).toEqual([p.b, p.a]);
    expect(page2.hasMore).toBe(true);
    const page3 = await data.getPlatinumsPage({ limit: 2, offset: 4 });
    expect(page3.items.map((x) => x.platinum.id)).toEqual([p.e]);
    expect(page3.hasMore).toBe(false);
  });

  it('attaches the owning user to each page item', async () => {
    const page = await data.getPlatinumsPage({ limit: 10 });
    const item = page.items.find((x) => x.platinum.id === p.a)!;
    expect(item.user.id).toBe(u.alice);
    expect(item.user.username).toBe(`it_alice_${stamp}`);
  });

  it('searches game names case-insensitively', async () => {
    const page = await data.getPlatinumsPage({ q: 'bloodborne' });
    expect(page.items.map((x) => x.platinum.id)).toEqual([p.a]);
  });

  it('filters by platform', async () => {
    const page = await data.getPlatinumsPage({ platform: 'PS4' });
    expect(page.items.map((x) => x.platinum.id)).toEqual([p.a]);
  });

  it('sorts by most-voted across all time', async () => {
    const page = await data.getPlatinumsPage({ sort: 'most-voted', limit: 4 });
    expect(page.items.map((x) => x.platinum.id)).toEqual([p.c, p.a, p.b, p.d]);
  });

  it('sums the monthly race board', async () => {
    const stats = await data.getMonthlyRaceStats();
    expect(stats).toEqual({ plates: 2, votes: 8 });
  });

  it('counts the community', async () => {
    const stats = await data.getCommunityStats();
    expect(stats.platinums).toBeGreaterThanOrEqual(4);
    expect(stats.votes).toBeGreaterThanOrEqual(131);
    expect(stats.hunters).toBeGreaterThanOrEqual(3);
    expect(stats.games).toBeGreaterThanOrEqual(4);
  });

  it('looks up a single platinum with viewer state', async () => {
    const asBob = await data.getPlatinumById(p.a, u.bob);
    expect(asBob?.hasVoted).toBe(true);
    const anon = await data.getPlatinumById(p.a);
    expect(anon?.hasVoted).toBe(false);
  });

  it('loads users by id without the whole table', async () => {
    const users = await data.getUsersByIds([u.alice, u.alice, u.bob]);
    expect(users.map((x) => x.id).sort()).toEqual([u.alice, u.bob].sort());
    expect(await data.getUsersByIds([])).toEqual([]);
  });

  it('exposes the About fields on the profile lookup', async () => {
    const profile = await data.getUserProfileByUsername(`it_alice_${stamp}`);
    expect(profile?.bio).toBe('Trophy hunter');
    expect(profile?.psnProfileUrl).toBe('https://psnprofiles.com/alice');
    expect(typeof profile?.createdAt).toBe('string');
    expect(
      await data.getUserProfileByUsername(`it-missing-${stamp}`),
    ).toBeUndefined();
  });

  it('resolves a user by username', async () => {
    const alice = await data.getUserByUsername(`it_alice_${stamp}`);
    expect(alice?.id).toBe(u.alice);
    expect(alice?.username).toBe(`it_alice_${stamp}`);
  });

  it('builds a profile summary from aggregates', async () => {
    const owner = await data.getProfileSummary(u.alice, u.alice);
    expect(owner.totalPlatinums).toBe(4);
    expect(owner.totalVotes).toBe(16);
    expect(owner.months).toHaveLength(12);
    expect(owner.months.at(-1)?.key).toBe(period);
    expect(owner.platforms).toEqual([
      { platform: 'PS5', count: 2 },
      { platform: 'PS4', count: 1 },
      { platform: 'PC', count: 1 },
    ]);
    expect(owner.topVoted.map((x) => x.id)).toEqual([p.f, p.a]);

    const visitor = await data.getProfileSummary(u.alice, u.bob);
    expect(visitor.totalPlatinums).toBe(3);
    expect(visitor.totalVotes).toBe(7);
    expect(visitor.platforms).toEqual([
      { platform: 'PS5', count: 1 },
      { platform: 'PS4', count: 1 },
      { platform: 'PC', count: 1 },
    ]);
    expect(visitor.topVoted.map((x) => x.id)).toEqual([p.a]);
  });

  it('returns an offset window with a stable newest-first order', async () => {
    const ownerPage1 = await data.getProfileGalleryItems({
      userId: u.alice,
      currentUserId: u.alice,
      limit: 2,
    });
    expect(ownerPage1.total).toBe(4);
    expect(ownerPage1.hasMore).toBe(true);
    expect(ownerPage1.items.map((x) => x.id)).toEqual([p.f, p.d]);

    const ownerPage2 = await data.getProfileGalleryItems({
      userId: u.alice,
      currentUserId: u.alice,
      limit: 2,
      offset: 2,
    });
    expect(ownerPage2.hasMore).toBe(false);
    expect(ownerPage2.items.map((x) => x.id)).toEqual([p.a, p.e]);

    const visitorPage1 = await data.getProfileGalleryItems({
      userId: u.alice,
      currentUserId: u.bob,
      limit: 2,
    });
    expect(visitorPage1.total).toBe(3);
    expect(visitorPage1.hasMore).toBe(true);
    expect(visitorPage1.items.map((x) => x.id)).toEqual([p.d, p.a]);
  });

  it('supports platform filtering in a profile gallery', async () => {
    const ps5 = await data.getProfileGalleryItems({
      userId: u.alice,
      currentUserId: u.alice,
      platform: 'PS5',
    });
    expect(ps5.total).toBe(2);
    expect(ps5.items.map((x) => x.id)).toEqual([p.f, p.d]);

    const visitorPs5 = await data.getProfileGalleryItems({
      userId: u.alice,
      currentUserId: u.bob,
      platform: 'PS5',
    });
    expect(visitorPs5.total).toBe(1);
    expect(visitorPs5.items.map((x) => x.id)).toEqual([p.d]);
  });

  it('sorts by votes and name in a profile gallery', async () => {
    const byVotesDesc = await data.getProfileGalleryItems({
      userId: u.alice,
      currentUserId: u.alice,
      sort: 'most-voted',
    });
    expect(byVotesDesc.items.map((x) => x.id)).toEqual([p.f, p.a, p.d, p.e]);

    const byNameAsc = await data.getProfileGalleryItems({
      userId: u.alice,
      currentUserId: u.alice,
      sort: 'name-asc',
    });
    expect(byNameAsc.items.map((x) => x.id)).toEqual([p.d, p.a, p.f, p.e]);
  });

  it('returns an empty window when offset is beyond total', async () => {
    const page = await data.getProfileGalleryItems({
      userId: u.alice,
      currentUserId: u.bob,
      offset: 100,
      limit: 5,
    });
    expect(page.items).toHaveLength(0);
    expect(page.hasMore).toBe(false);
  });

  it('counts uploads only inside the current period', async () => {
    expect(await data.countUploadsInCurrentPeriod(u.alice)).toBe(1);
    expect(await data.countUploadsInCurrentPeriod(u.bob)).toBe(0);
    expect(await data.countUploadsInCurrentPeriod(u.carol)).toBe(0);
  });

  it('excludes uploads just outside the Madrid month bounds', async () => {
    const { start, end } = getPeriodBounds();
    const outsideIds = [`${p.a}-before`, `${p.a}-next`];
    await prisma.platinum.createMany({
      data: [
        { ...platinum(outsideIds[0]!, u.alice, 'Before Period', 'PS5', 0, 0, null, '2026-01-01'), createdAt: new Date(start.getTime() - 1) },
        { ...platinum(outsideIds[1]!, u.alice, 'Next Period', 'PS5', 0, 0, null, '2026-01-01'), createdAt: end },
      ],
    });
    try {
      expect(await data.countUploadsInCurrentPeriod(u.alice)).toBe(1);
    } finally {
      await prisma.platinum.deleteMany({ where: { id: { in: outsideIds } } });
    }
  });

  it('reads the latest closed month from the live vote ledger', async () => {
    const closed = await history.getLatestClosedRanking(5);
    expect(closed?.period).toBe(closedPeriod);
    expect(closed?.entries.map((entry) => entry.id)).toEqual([p.c, p.a, p.b]);
    expect(closed?.entries[0]?.votes).toBe(2);
    expect(closed?.entries[0]?.username).toBe(`it_carol_${stamp}`);
  });

  it('freezes closed months idempotently', async () => {
    // Drop the snapshot the previous read self-healed so ensureSnapshots has
    // real work to do.
    await prisma.monthlyResult.deleteMany({ where: { period: closedPeriod } });
    const created = await history.ensureSnapshots();
    expect(created).toBeGreaterThanOrEqual(3);
    expect(await history.ensureSnapshots()).toBe(0);

    const frozen = await history.getArchivedRanking(closedPeriod, 5);
    expect(frozen.entries.map((entry) => entry.id)).toEqual([p.c, p.a, p.b]);

    const latest = await history.getLatestClosedRanking(5);
    expect(latest?.period).toBe(closedPeriod);
    expect(latest?.entries[0]?.id).toBe(p.c);
  });

  it('self-heals a closed month with votes on the first archive read', async () => {
    // Seeded here (not in beforeAll) so earlier ensureSnapshots() calls never
    // freeze it before this test.
    await prisma.vote.create({
      data: { userId: u.alice, platinumId: p.a, period: lazyPeriod },
    });
    expect(await prisma.monthlyResult.count({ where: { period: lazyPeriod } })).toBe(0);

    const periods = await history.getArchivedPeriods();
    expect(periods).toContain(lazyPeriod);
    expect([...periods].sort().reverse()).toEqual(periods);

    const ranking = await history.getArchivedRanking(lazyPeriod, 5);
    expect(ranking.entries.map((entry) => entry.id)).toEqual([p.a]);

    const rows = await prisma.monthlyResult.findMany({ where: { period: lazyPeriod } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.votes).toBe(1);

    // Idempotent: an existing snapshot is never rebuilt.
    expect(await history.ensureSnapshotForPeriod(lazyPeriod)).toBe(0);
    expect(await prisma.monthlyResult.count({ where: { period: lazyPeriod } })).toBe(1);
  });

  it('never freezes the open current period', async () => {
    expect(await history.ensureSnapshotForPeriod(period)).toBe(0);
    expect(await prisma.monthlyResult.count({ where: { period } })).toBe(0);
  });

  it('freezes the month that just closed with no votes in the new month', async () => {
    await prisma.monthlyResult.deleteMany({ where: { period: closedPeriod } });
    const created = await history.ensureSnapshots(new Date('2027-01-01T00:05:00.000Z'));
    expect(created).toBeGreaterThanOrEqual(3);

    const frozen = await prisma.monthlyResult.findMany({ where: { period: closedPeriod } });
    expect(frozen).toHaveLength(3);
  });

  it('lists frozen periods newest first and keeps ranks when a plate is gone', async () => {
    await history.ensureSnapshots();
    await prisma.monthlyResult.createMany({
      data: [
        {
          period: archivePeriod,
          rank: 1,
          votes: 9,
          platinumId: p.a,
          gameName: 'Alpha Archive',
          imageUrl: `https://example.test/${p.a}.avif`,
          imageHint: 'test',
          width: 1600,
          height: 900,
          platform: 'PS4',
          isSpoiler: false,
          username: `it_alice_${stamp}`,
          avatarUrl: '',
        },
        {
          period: archivePeriod,
          rank: 2,
          votes: 7,
          platinumId: null,
          gameName: 'Deleted Archive',
          imageUrl: 'https://example.test/deleted.avif',
          imageHint: 'test',
          width: 1600,
          height: 900,
          platform: 'PS5',
          isSpoiler: false,
          username: `it_bob_${stamp}`,
          avatarUrl: '',
        },
        {
          period: archivePeriod,
          rank: 3,
          votes: 5,
          platinumId: p.b,
          gameName: 'Spoiler Archive',
          imageUrl: `https://example.test/${p.b}.avif`,
          imageHint: 'test',
          width: 1600,
          height: 900,
          platform: 'PS5',
          isSpoiler: true,
          username: `it_carol_${stamp}`,
          avatarUrl: '',
        },
      ],
      skipDuplicates: true,
    });

    const periods = await history.getArchivedPeriods();
    expect([...periods].sort().reverse()).toEqual(periods);
    expect(periods).toContain(archivePeriod);
    expect(periods).toContain(closedPeriod);

    const ranking = await history.getArchivedRanking(archivePeriod, 10);
    expect(ranking.entries.map((entry) => ({ id: entry.id, rank: entry.rank }))).toEqual([
      { id: p.a, rank: 1 },
      { id: p.b, rank: 3 },
    ]);
    expect(ranking.entries[1]?.isSpoiler).toBe(true);
  });

  it('fills from the all-time most-voted, spoiler-free pool', async () => {
    const top = await data.getMostVotedPlatinums(3);
    expect(top.map((x) => x.id)).toEqual([p.c, p.a, p.b]);

    const filled = await data.getMostVotedPlatinums(8, [p.c]);
    expect(filled.map((x) => x.id)).toEqual([p.a, p.b]);
  });

  it('keeps non-published plates out of every public list', async () => {
    const page = await data.getPlatinumsPage({ limit: 50 });
    expect(page.items.map((x) => x.platinum.id)).not.toContain(p.f);

    const latest = await data.getLatestPlatinums(50);
    expect(latest.map((x) => x.id)).not.toContain(p.f);

    const top = await data.getMostVotedPlatinums(50);
    expect(top.map((x) => x.id)).not.toContain(p.f);
  });

  it('shows an unpublished plate only to its owner or a moderator', async () => {
    expect(await data.getPlatinumById(p.f, u.bob)).toBeUndefined();
    expect((await data.getPlatinumById(p.f, u.alice))?.id).toBe(p.f);
    expect(
      (await data.getPlatinumById(p.f, u.bob, { includeUnpublished: true }))?.id,
    ).toBe(p.f);
  });

  it('hides unpublished plates from other profiles but not the owner shelf', async () => {
    const owner = await data.getPlatinumsByUserId(u.alice, u.alice);
    expect(owner.map((x) => x.id)).toContain(p.f);

    const visitor = await data.getPlatinumsByUserId(u.alice, u.bob);
    expect(visitor.map((x) => x.id)).not.toContain(p.f);
  });

  it('enforces one report per user per plate and lists open reports', async () => {
    await prisma.report.create({
      data: { platinumId: p.f, userId: u.bob, reason: 'SEXUAL', message: 'nope' },
    });

    await expect(
      prisma.report.create({
        data: { platinumId: p.f, userId: u.bob, reason: 'SPAM' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    const open = (await data.getOpenReports()).items;
    const mine = open.find((row) => row.platinumId === p.f);
    expect(mine?.reason).toBe('SEXUAL');
    expect(mine?.ownerUsername).toBe(`it_alice_${stamp}`);
    expect(mine?.reporterUsername).toBe(`it_bob_${stamp}`);

    await prisma.report.createMany({
      data: [
        { platinumId: p.a, userId: u.carol, reason: 'SPAM' },
        { platinumId: p.b, userId: u.carol, reason: 'SPAM' },
      ],
    });

    const spam = await data.getOpenReports({ reason: 'SPAM' });
    expect(spam.total).toBe(2);
    expect(spam.items.every((row) => row.reason === 'SPAM')).toBe(true);

    const firstPage = await data.getOpenReports({ limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.total).toBeGreaterThanOrEqual(3);
    expect(firstPage.hasMore).toBe(true);
  });

  it('treats only an OPEN report as blocking a new one', async () => {
    await prisma.report.create({
      data: { platinumId: p.e, userId: u.bob, reason: 'SPAM' },
    });

    expect(await data.getOpenReportForUser(p.e, u.bob)).toBe(true);
    expect(await data.getOpenReportForUser(p.e)).toBe(false);

    await prisma.report.update({
      where: { userId_platinumId: { userId: u.bob, platinumId: p.e } },
      data: { status: 'DISMISSED' },
    });

    expect(await data.getOpenReportForUser(p.e, u.bob)).toBe(false);
  });

  it('splits the under-review queue between the screener and humans', async () => {
    await prisma.platinum.createMany({
      data: [
        {
          // Fresh SCREENING row: older than the stale window it would be
          // recovered into the human queue by getUnderReviewPlatinums.
          ...platinum(
            p.g,
            u.alice,
            'Screening Integration',
            'PS5',
            0,
            0,
            null,
            '2026-06-01',
            new Date().toISOString(),
          ),
          moderationStatus: 'UNDER_REVIEW',
          reviewReason: 'SCREENING',
        },
        {
          ...platinum(p.h, u.bob, 'Human Queue Integration', 'PS5', 0, 0, null, '2026-06-02'),
          moderationStatus: 'UNDER_REVIEW',
          reviewReason: 'AI_REVIEW',
        },
      ],
    });

    const human = await data.getUnderReviewPlatinums({ queue: 'human' });
    expect(human.items.map((x) => x.id)).toContain(p.h);
    expect(human.items.map((x) => x.id)).not.toContain(p.g);
    expect(human.items.find((x) => x.id === p.h)?.reviewReason).toBe('AI_REVIEW');

    const screening = await data.getUnderReviewPlatinums({ queue: 'screening' });
    expect(screening.items.map((x) => x.id)).toContain(p.g);
    expect(screening.items.map((x) => x.id)).not.toContain(p.h);

    // A SCREENING row whose classifier never settled is handed to a human.
    const staleId = `${p.g}-stale`;
    await prisma.platinum.create({
      data: {
        ...platinum(
          staleId,
          u.alice,
          'Stale Screening Integration',
          'PS5',
          0,
          0,
          null,
          '2026-06-01',
          '2026-06-01T00:00:00.000Z',
        ),
        moderationStatus: 'UNDER_REVIEW',
        reviewReason: 'SCREENING',
      },
    });

    const recovered = await data.getUnderReviewPlatinums({ queue: 'human' });
    const stale = recovered.items.find((x) => x.id === staleId);
    expect(stale?.reviewReason).toBe('SCREEN_FAILED');
  });

  it('lists hidden plates with owner and report count', async () => {
    const hidden = (await data.getHiddenPlatinums()).items;
    const row = hidden.find((plate) => plate.id === p.f);
    expect(row?.ownerUsername).toBe(`it_alice_${stamp}`);
    expect(row?.reportCount).toBeGreaterThanOrEqual(1);
  });
});
