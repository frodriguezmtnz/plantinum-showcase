import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Postgres integration suite for the IGDB metadata cache. Gated by
 * TEST_DATABASE_URL like the other integration suites. Upstream IGDB calls are
 * mocked; rows use a per-run stamp and are cleaned up in afterAll.
 */
const url = process.env.TEST_DATABASE_URL;

vi.mock('@/lib/igdb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/igdb')>();
  return { ...actual, fetchIgdbGame: vi.fn() };
});

describe.skipIf(!url)('igdb-games.ts — Postgres integration', () => {
  let games: typeof import('@/lib/igdb-games');
  let igdb: typeof import('@/lib/igdb');
  let prisma: (typeof import('@/lib/prisma'))['prisma'];

  const stamp = Date.now();
  const prefix = `it-igdb-${stamp}`;
  const baseId = 1_300_000_000 - (stamp % 100_000_000);
  const ids = [baseId, baseId + 1, baseId + 2];

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    games = await import('@/lib/igdb-games');
    igdb = await import('@/lib/igdb');
    prisma = (await import('@/lib/prisma')).prisma;
  });

  beforeEach(() => {
    vi.mocked(igdb.fetchIgdbGame).mockReset();
  });

  afterAll(async () => {
    await prisma.igdbSlugAlias.deleteMany({
      where: {
        OR: [
          { igdbId: { in: ids } },
          { oldSlug: { startsWith: prefix } },
        ],
      },
    });
    await prisma.igdbGame.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it('resolves a fresh cached slug without calling IGDB', async () => {
    await prisma.igdbGame.create({
      data: {
        id: baseId,
        slug: `${prefix}-one`,
        name: 'Cached Game',
        coverImageId: 'co1abc',
        backdropImageId: 'ar1abc',
        firstReleaseDate: new Date('2020-09-21T00:00:00.000Z'),
      },
    });

    const resolved = await games.resolveIgdbSlug(`${prefix}-one`);
    expect(resolved.status).toBe('ok');
    if (resolved.status !== 'ok') return;
    expect(resolved.game).toMatchObject({
      id: baseId,
      slug: `${prefix}-one`,
      name: 'Cached Game',
      coverUrl:
        'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/co1abc.jpg',
      backdropUrl:
        'https://images.igdb.com/igdb/image/upload/t_1080p/ar1abc.jpg',
      firstReleaseDate: '2020-09-21',
    });
    expect(igdb.fetchIgdbGame).not.toHaveBeenCalled();
  });

  it('redirects old slugs kept in the alias table', async () => {
    await prisma.igdbSlugAlias.create({
      data: { oldSlug: `${prefix}-old`, igdbId: baseId },
    });

    const resolved = await games.resolveIgdbSlug(`${prefix}-old`);
    expect(resolved.status).toBe('redirect');
    if (resolved.status !== 'redirect') return;
    expect(resolved.game.slug).toBe(`${prefix}-one`);
    expect(igdb.fetchIgdbGame).not.toHaveBeenCalled();
  });

  it('refreshes a stale row, keeps the old slug as alias and redirects it', async () => {
    const id = baseId + 1;
    const before = `${prefix}-before`;
    const after = `${prefix}-after`;
    await prisma.igdbGame.create({
      data: {
        id,
        slug: before,
        name: 'Before Rename',
        fetchedAt: new Date('2020-01-01T00:00:00.000Z'),
      },
    });
    vi.mocked(igdb.fetchIgdbGame).mockResolvedValue({
      id,
      name: 'After Rename',
      slug: after,
      firstReleaseDate: null,
      coverImageId: 'co2xyz',
      backdropImageId: null,
    });

    const resolved = await games.resolveIgdbSlug(before);
    expect(igdb.fetchIgdbGame).toHaveBeenCalledTimes(1);
    expect(resolved.status).toBe('redirect');
    if (resolved.status !== 'redirect') return;
    expect(resolved.game).toMatchObject({ id, slug: after, name: 'After Rename' });

    const row = await prisma.igdbGame.findUnique({ where: { id } });
    expect(row?.slug).toBe(after);

    // The old slug now redirects even though it is no longer the row's slug.
    const viaAlias = await games.resolveIgdbSlug(before);
    expect(viaAlias.status).toBe('redirect');
    expect(igdb.fetchIgdbGame).toHaveBeenCalledTimes(1);
  });

  it('serves a stale row as-is when IGDB is unavailable', async () => {
    await prisma.igdbGame.update({
      where: { id: baseId },
      data: { fetchedAt: new Date('2020-01-01T00:00:00.000Z') },
    });
    vi.mocked(igdb.fetchIgdbGame).mockResolvedValue(null);

    const resolved = await games.resolveIgdbSlug(`${prefix}-one`);
    expect(resolved.status).toBe('ok');
    if (resolved.status !== 'ok') return;
    expect(resolved.game.name).toBe('Cached Game');
  });

  it('fetches and caches a never-seen slug once', async () => {
    const id = baseId + 2;
    const slug = `${prefix}-fresh`;
    vi.mocked(igdb.fetchIgdbGame).mockResolvedValue({
      id,
      name: 'Fresh Game',
      slug,
      firstReleaseDate: '2024-01-02',
      coverImageId: null,
      backdropImageId: null,
    });

    const first = await games.resolveIgdbSlug(slug);
    expect(first.status).toBe('ok');
    if (first.status !== 'ok') return;
    expect(first.game).toMatchObject({ id, slug, name: 'Fresh Game' });

    const second = await games.resolveIgdbSlug(slug);
    expect(second.status).toBe('ok');
    expect(igdb.fetchIgdbGame).toHaveBeenCalledTimes(1);
  });
});
