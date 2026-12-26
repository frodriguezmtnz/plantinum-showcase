import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Postgres integration suite for the profile sitemap data layer. Gated by
 * TEST_DATABASE_URL like the other integration suites; rows use a per-run
 * stamp and are cleaned up in afterAll.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('sitemap-profiles.ts — Postgres integration', () => {
  let sitemapProfiles: typeof import('@/lib/sitemap-profiles');
  let prisma: (typeof import('@/lib/prisma'))['prisma'];

  const stamp = Date.now();
  const u = {
    alice: `it-sitemap-profile-${stamp}-alice`,
    bob: `it-sitemap-profile-${stamp}-bob`,
    carol: `it-sitemap-profile-${stamp}-carol`,
    dave: `it-sitemap-profile-${stamp}-dave`,
    eve: `it-sitemap-profile-${stamp}-eve`,
  };
  const usernames = {
    alice: `it_sitemap_alice_${stamp}`,
    bob: `it_sitemap_bob_${stamp}`,
    carol: `it_sitemap_carol_${stamp}`,
    eve: `it_sitemap_eve_${stamp}`,
  };
  const ourUsernames = new Set(Object.values(usernames));

  const plate = (
    id: string,
    userId: string,
    createdAt: string,
    moderationStatus: 'PUBLISHED' | 'HIDDEN' | 'UNDER_REVIEW' = 'PUBLISHED',
  ) => ({
    id,
    userId,
    gameName: 'Sitemap Profile Plate',
    platform: 'PS5',
    hash: `hash-${id}`,
    imageUrl: `/api/images/${id}`,
    imageHint: 'test',
    width: 1600,
    height: 900,
    platinumDate: new Date(createdAt),
    createdAt: new Date(createdAt),
    moderationStatus,
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    sitemapProfiles = await import('@/lib/sitemap-profiles');
    prisma = (await import('@/lib/prisma')).prisma;

    await prisma.user.createMany({
      data: [
        {
          id: u.alice,
          email: `it-sitemap-profile-alice-${stamp}@test.local`,
          username: usernames.alice,
          createdAt: new Date('2020-01-01T10:00:00Z'),
          usernameChangedAt: new Date('2021-06-01T10:00:00Z'),
        },
        {
          id: u.bob,
          email: `it-sitemap-profile-bob-${stamp}@test.local`,
          username: usernames.bob,
          createdAt: new Date('2019-01-01T10:00:00Z'),
          usernameChangedAt: new Date('2023-05-01T10:00:00Z'),
        },
        {
          id: u.carol,
          email: `it-sitemap-profile-carol-${stamp}@test.local`,
          username: usernames.carol,
          createdAt: new Date('2018-01-01T10:00:00Z'),
        },
        {
          // No handle: never has a canonical profile URL.
          id: u.dave,
          email: `it-sitemap-profile-dave-${stamp}@test.local`,
          createdAt: new Date('2024-01-01T10:00:00Z'),
        },
        {
          // Handle but only non-published plates: excluded as thin profile.
          id: u.eve,
          email: `it-sitemap-profile-eve-${stamp}@test.local`,
          username: usernames.eve,
          createdAt: new Date('2024-06-01T10:00:00Z'),
        },
      ],
    });

    await prisma.platinum.createMany({
      data: [
        // Alice: the newest PUBLISHED upload wins over hidden/review plates.
        plate(`it-sitemap-profile-${stamp}-a1`, u.alice, '2020-03-01T10:00:00Z'),
        plate(`it-sitemap-profile-${stamp}-a2`, u.alice, '2022-09-15T12:30:00Z'),
        plate(
          `it-sitemap-profile-${stamp}-a-hidden`,
          u.alice,
          '2024-01-01T10:00:00Z',
          'HIDDEN',
        ),
        plate(
          `it-sitemap-profile-${stamp}-a-review`,
          u.alice,
          '2025-01-01T10:00:00Z',
          'UNDER_REVIEW',
        ),
        // Bob: handle change is newer than his only published upload.
        plate(`it-sitemap-profile-${stamp}-b1`, u.bob, '2020-02-01T10:00:00Z'),
        // Carol: only account creation and one early published upload.
        plate(`it-sitemap-profile-${stamp}-c1`, u.carol, '2018-06-01T10:00:00Z'),
        // Dave has no username.
        plate(`it-sitemap-profile-${stamp}-d1`, u.dave, '2024-02-01T10:00:00Z'),
        // Eve has only non-published plates.
        plate(
          `it-sitemap-profile-${stamp}-e-hidden`,
          u.eve,
          '2024-07-01T10:00:00Z',
          'HIDDEN',
        ),
        plate(
          `it-sitemap-profile-${stamp}-e-review`,
          u.eve,
          '2024-08-01T10:00:00Z',
          'UNDER_REVIEW',
        ),
      ],
    });
  });

  afterAll(async () => {
    const userIds = Object.values(u);
    await prisma.platinum.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('lists public profiles with the latest account, handle or published upload date', async () => {
    const entries = await sitemapProfiles.getPublicProfileSitemapEntries({
      skip: 0,
      take: 10_000,
    });
    const ours = entries.filter((entry) => ourUsernames.has(entry.username));

    // Newest account first, matching the sitemap's deterministic ordering.
    expect(ours).toEqual([
      {
        username: usernames.alice,
        lastModified: new Date('2022-09-15T12:30:00Z'),
      },
      {
        username: usernames.bob,
        lastModified: new Date('2023-05-01T10:00:00Z'),
      },
      {
        username: usernames.carol,
        lastModified: new Date('2018-06-01T10:00:00Z'),
      },
    ]);
    // Hidden-only profiles and the handle-less account stay out.
    expect(entries.some((entry) => entry.username === usernames.eve)).toBe(false);
  });

  it('keeps pagination deterministic with skip and take', async () => {
    const first = await sitemapProfiles.getPublicProfileSitemapEntries({
      skip: 0,
      take: 1,
    });
    const second = await sitemapProfiles.getPublicProfileSitemapEntries({
      skip: 1,
      take: 1,
    });

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0]?.username).not.toBe(second[0]?.username);
  });
});
