/**
 * Orphan unlinked games: published plates with no IGDB/RAWG id whose raw
 * title does not match any already-linked game. `/games` cannot list them (and
 * they have no game page), so they are surfaced in the admin panel and
 * retried by the daily cron once IGDB recognizes the title.
 */

import { prisma } from '@/lib/prisma';
import { revalidateGameIndex } from '@/lib/game-cache';
import { getIgdbGameById } from '@/lib/igdb-games';
import { findIgdbMatchForTitle } from '@/lib/igdb-link';

const IGDB_REQUEST_DELAY_MS = 300;
/** Default cap per cron run: keeps the IGDB 4 req/s budget bounded. */
export const PENDING_LINK_LIMIT = 25;

export interface UnlinkedGameGroup {
  gameName: string;
  plateCount: number;
  platforms: string[];
  latestAt: Date;
}

interface UnlinkedGroupRow {
  gameName: string;
  plateCount: number;
  platforms: string[] | null;
  latestAt: Date | string;
}

interface LinkedNameRow {
  name: string;
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Keeps only groups whose title does not already merge into a linked game by
 * exact name (case-insensitive, trimmed): those already show up on `/games`.
 */
export function pickOrphanUnlinkedGroups(
  groups: UnlinkedGameGroup[],
  linkedNames: Iterable<string>,
): UnlinkedGameGroup[] {
  const linked = new Set<string>();
  for (const name of linkedNames) {
    const key = name.trim().toLowerCase();
    if (key) linked.add(key);
  }
  return groups.filter((group) => {
    const key = group.gameName.trim().toLowerCase();
    return key.length > 0 && !linked.has(key);
  });
}

/** Every published group of plates with no provider id, newest first. */
export async function getUnlinkedGameGroups(): Promise<UnlinkedGameGroup[]> {
  const rows = await prisma.$queryRaw<UnlinkedGroupRow[]>`
    SELECT "gameName",
           COUNT(*)::int AS "plateCount",
           ARRAY_AGG(DISTINCT "platform")::text[] AS "platforms",
           MAX("createdAt") AS "latestAt"
    FROM "Platinum"
    WHERE "moderationStatus" = 'PUBLISHED'
      AND "gameId" IS NULL AND "igdbId" IS NULL
    GROUP BY "gameName"
    ORDER BY MAX("createdAt") DESC
  `;
  return rows.map((row) => ({
    gameName: row.gameName,
    plateCount: Number(row.plateCount),
    platforms: Array.isArray(row.platforms) ? row.platforms : [],
    latestAt: toDate(row.latestAt),
  }));
}

async function getLinkedGameNames(): Promise<string[]> {
  const rows = await prisma.$queryRaw<LinkedNameRow[]>`
    SELECT DISTINCT lower(btrim("gameName")) AS name
    FROM "Platinum"
    WHERE "moderationStatus" = 'PUBLISHED'
      AND ("igdbId" IS NOT NULL OR "gameId" IS NOT NULL)
  `;
  return rows.map((row) => row.name).filter(Boolean);
}

/** Unlinked groups that are invisible on `/games` (no linked game to merge into). */
export async function getOrphanUnlinkedGameGroups(): Promise<UnlinkedGameGroup[]> {
  const [groups, linkedNames] = await Promise.all([
    getUnlinkedGameGroups(),
    getLinkedGameNames(),
  ]);
  return pickOrphanUnlinkedGroups(groups, linkedNames);
}

export interface LinkGroupResult {
  ok: boolean;
  linkedPlates: number;
  error?: string;
}

/**
 * Links every still-unlinked plate whose title matches `gameName` to an
 * explicit IGDB id (admin manual pick). Caches the `IgdbGame` row first so the
 * games index can show the slug/cover immediately.
 */
export async function linkGameGroupToIgdb(
  gameName: string,
  igdbId: number,
): Promise<LinkGroupResult> {
  const name = gameName.trim();
  if (!name) {
    return { ok: false, linkedPlates: 0, error: 'A game title is required.' };
  }
  if (!Number.isInteger(igdbId) || igdbId <= 0) {
    return { ok: false, linkedPlates: 0, error: 'Invalid IGDB game id.' };
  }

  const cached = await getIgdbGameById(igdbId);
  if (!cached) {
    return {
      ok: false,
      linkedPlates: 0,
      error: 'Could not cache that game from IGDB. Try again in a moment.',
    };
  }

  const updated = await prisma.platinum.updateMany({
    where: {
      gameName: { equals: name, mode: 'insensitive' },
      igdbId: null,
      gameId: null,
    },
    data: { igdbId },
  });
  if (updated.count > 0) revalidateGameIndex();
  return { ok: true, linkedPlates: updated.count };
}

/** One-click exact IGDB match for one orphan group (admin action). */
export async function autoLinkUnlinkedGameGroup(
  gameName: string,
): Promise<LinkGroupResult> {
  const name = gameName.trim();
  if (!name) {
    return { ok: false, linkedPlates: 0, error: 'A game title is required.' };
  }

  const rows = await prisma.platinum.findMany({
    where: {
      moderationStatus: 'PUBLISHED',
      gameName: { equals: name, mode: 'insensitive' },
      igdbId: null,
      gameId: null,
    },
    select: { platform: true },
    distinct: ['platform'],
  });
  const platforms = rows.map((row) => row.platform);
  const match = await findIgdbMatchForTitle(name, platforms);
  if (match === null) {
    return {
      ok: false,
      linkedPlates: 0,
      error: 'No exact IGDB match (or IGDB is unavailable). Pick the game manually.',
    };
  }
  return linkGameGroupToIgdb(name, match);
}

export interface PendingLinkSummary {
  checked: number;
  linkedGroups: number;
  platesLinked: number;
  unmatched: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Daily retry for orphan unlinked games. Paced to stay under IGDB's 4 req/s
 * limit; idempotent and bounded by `limit`. Revalidates the games index once
 * when anything changed.
 */
export async function linkPendingUnlinkedGames(
  options: { limit?: number; delayMs?: number } = {},
): Promise<PendingLinkSummary> {
  const limit =
    options.limit !== undefined && Number.isInteger(options.limit)
      ? Math.max(0, options.limit)
      : PENDING_LINK_LIMIT;
  const delayMs = options.delayMs ?? IGDB_REQUEST_DELAY_MS;
  const groups = (await getOrphanUnlinkedGameGroups()).slice(0, limit);

  const summary: PendingLinkSummary = {
    checked: groups.length,
    linkedGroups: 0,
    platesLinked: 0,
    unmatched: 0,
  };

  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index]!;
    const match = await findIgdbMatchForTitle(group.gameName, group.platforms);
    if (match === null) {
      summary.unmatched += 1;
    } else {
      const updated = await prisma.platinum.updateMany({
        where: {
          gameName: { equals: group.gameName, mode: 'insensitive' },
          igdbId: null,
          gameId: null,
        },
        data: { igdbId: match },
      });
      if (updated.count > 0) {
        summary.linkedGroups += 1;
        summary.platesLinked += updated.count;
      } else {
        summary.unmatched += 1;
      }
    }
    if (index < groups.length - 1 && delayMs > 0) await sleep(delayMs);
  }

  if (summary.platesLinked > 0) revalidateGameIndex();
  return summary;
}
