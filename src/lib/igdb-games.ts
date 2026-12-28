/**
 * Local cache of IGDB game metadata (slug, name, cover art) used by the game
 * pages and the games index.
 *
 * IGDB is the canonical source when configured; every plate linked to an IGDB
 * id gets a local `IgdbGame` row so the real pages never depend on an upstream
 * call. Rows are refreshed lazily after `IGDB_GAME_MAX_AGE_MS` and, when IGDB
 * is unavailable, the stale row keeps serving. Old slugs stay resolvable via
 * `IgdbSlugAlias` so shared links never 404 after an IGDB rename.
 */

import type { IgdbGame } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import {
  fetchIgdbGame,
  igdbBackdropUrl,
  igdbCoverUrl,
  type IgdbGameDetails,
} from '@/lib/igdb';
import { parseIgdbSlug } from '@/lib/game-ref';

export const IGDB_GAME_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export interface IgdbGameView {
  id: number;
  slug: string;
  name: string;
  coverUrl: string | null;
  backdropUrl: string | null;
  /** ISO date (YYYY-MM-DD) of the first release, when known. */
  firstReleaseDate: string | null;
}

export type IgdbSlugResolution =
  | { status: 'ok'; game: IgdbGameView }
  /** Requested slug is an old one; the page should 301 to `game.slug`. */
  | { status: 'redirect'; game: IgdbGameView }
  | { status: 'missing' };

function toView(row: IgdbGame): IgdbGameView {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    coverUrl: igdbCoverUrl(row.coverImageId),
    backdropUrl: igdbBackdropUrl(row.backdropImageId),
    firstReleaseDate: row.firstReleaseDate
      ? row.firstReleaseDate.toISOString().slice(0, 10)
      : null,
  };
}

function isFresh(row: IgdbGame, now: number): boolean {
  return now - row.fetchedAt.getTime() < IGDB_GAME_MAX_AGE_MS;
}

function detailsToData(details: IgdbGameDetails) {
  return {
    id: details.id,
    slug: details.slug,
    name: details.name,
    coverImageId: details.coverImageId,
    backdropImageId: details.backdropImageId,
    firstReleaseDate: details.firstReleaseDate
      ? new Date(`${details.firstReleaseDate}T00:00:00.000Z`)
      : null,
    fetchedAt: new Date(),
  };
}

/**
 * Upsert IGDB metadata. When the slug changed since the cached row, the old
 * slug is kept as an alias so previously shared URLs keep working.
 */
export async function upsertIgdbGame(
  details: IgdbGameDetails,
): Promise<IgdbGameView | null> {
  try {
    const existing = await prisma.igdbGame.findUnique({
      where: { id: details.id },
    });
    if (existing && existing.slug !== details.slug) {
      await prisma.igdbSlugAlias.upsert({
        where: { oldSlug: existing.slug },
        create: { oldSlug: existing.slug, igdbId: details.id },
        update: { igdbId: details.id },
      });
    }
    const data = detailsToData(details);
    const row = await prisma.igdbGame.upsert({
      where: { id: details.id },
      create: data,
      update: data,
    });
    return toView(row);
  } catch (error) {
    // A slug conflict (another row already took it) or a DB hiccup must never
    // break saving a plate: the cached row, if any, stays usable.
    console.warn('[igdb] could not cache game metadata', error);
    const fallback = await prisma.igdbGame
      .findUnique({ where: { id: details.id } })
      .catch(() => null);
    return fallback ? toView(fallback) : null;
  }
}

/**
 * Cached IGDB game by numeric id. Refreshes from IGDB when missing or stale
 * and falls back to the stale row if IGDB is down. Never throws.
 */
export async function getIgdbGameById(
  id: number,
  options: { forceRefresh?: boolean; now?: number } = {},
): Promise<IgdbGameView | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const now = options.now ?? Date.now();
  let row: IgdbGame | null = null;
  try {
    row = await prisma.igdbGame.findUnique({ where: { id } });
  } catch (error) {
    console.warn('[igdb] cached game lookup failed', error);
    return null;
  }
  if (row && !options.forceRefresh && isFresh(row, now)) return toView(row);

  const details = await fetchIgdbGame({ id });
  if (details) {
    const updated = await upsertIgdbGame(details);
    if (updated) return updated;
  }
  return row ? toView(row) : null;
}

/**
 * Resolve a public `/games/<slug>` segment. Checks the local cache first,
 * then slug aliases (redirect), then asks IGDB directly for a never-seen game.
 */
export async function resolveIgdbSlug(
  rawSlug: string,
  options: { now?: number } = {},
): Promise<IgdbSlugResolution> {
  const slug = parseIgdbSlug(rawSlug);
  if (!slug) return { status: 'missing' };
  const now = options.now ?? Date.now();

  let row: IgdbGame | null = null;
  try {
    row = await prisma.igdbGame.findUnique({ where: { slug } });
  } catch (error) {
    console.warn('[igdb] slug lookup failed', error);
    return { status: 'missing' };
  }

  if (row) {
    if (isFresh(row, now)) return { status: 'ok', game: toView(row) };
    const details = await fetchIgdbGame({ id: row.id });
    if (details) {
      const updated = await upsertIgdbGame(details);
      if (updated) {
        return updated.slug === slug
          ? { status: 'ok', game: updated }
          : { status: 'redirect', game: updated };
      }
    }
    return { status: 'ok', game: toView(row) };
  }

  let alias: { igdbId: number } | null = null;
  try {
    alias = await prisma.igdbSlugAlias.findUnique({
      where: { oldSlug: slug },
      select: { igdbId: true },
    });
  } catch (error) {
    console.warn('[igdb] slug alias lookup failed', error);
  }
  if (alias) {
    const game = await getIgdbGameById(alias.igdbId, { now });
    if (!game) return { status: 'missing' };
    return game.slug === slug
      ? { status: 'ok', game }
      : { status: 'redirect', game };
  }

  // Never seen before: ask IGDB by slug so a shared link still lands.
  const details = await fetchIgdbGame({ slug });
  if (!details) return { status: 'missing' };
  const created = await upsertIgdbGame(details);
  if (!created) return { status: 'missing' };
  return created.slug === slug
    ? { status: 'ok', game: created }
    : { status: 'redirect', game: created };
}

/** DB-only lookup by canonical slug (no network): used by the game page. */
export async function getCachedIgdbGameBySlug(
  slug: string,
): Promise<IgdbGameView | null> {
  const parsed = parseIgdbSlug(slug);
  if (!parsed) return null;
  try {
    const row = await prisma.igdbGame.findUnique({ where: { slug: parsed } });
    return row ? toView(row) : null;
  } catch (error) {
    console.warn('[igdb] cached game lookup failed', error);
    return null;
  }
}

/** DB-only lookup of several IGDB games by id (index and sidebar). */
export async function getCachedIgdbGamesByIds(
  ids: number[],
): Promise<Map<number, IgdbGameView>> {
  const unique = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0);
  if (unique.length === 0) return new Map();
  try {
    const rows = await prisma.igdbGame.findMany({
      where: { id: { in: unique } },
      select: {
        id: true,
        slug: true,
        name: true,
        coverImageId: true,
        backdropImageId: true,
        firstReleaseDate: true,
        fetchedAt: true,
      },
    });
    return new Map(rows.map((row) => [row.id, toView(row)]));
  } catch (error) {
    console.warn('[igdb] cached games lookup failed', error);
    return new Map();
  }
}
