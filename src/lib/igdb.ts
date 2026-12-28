/**
 * IGDB client (server-only): title search (primary) plus single-game details
 * (slug, cover art) for the game pages.
 *
 * IGDB (Twitch) uses OAuth2 client-credentials and a POST/Apicalypse API, so
 * this module caches the bearer token and search results in-process. It is
 * optional: without `IGDB_CLIENT_ID`/`IGDB_CLIENT_SECRET` the search falls
 * back to RAWG and no IGDB metadata is fetched.
 *
 * IGDB ids live in their own numeric space, separate from RAWG `gameId`; the
 * plate stores them in `igdbId` and the game page is addressed by IGDB slug.
 */

import { parseIgdbSlug } from './game-ref';

const IGDB_BASE_URL = 'https://api.igdb.com/v4';
const IGDB_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const IGDB_IMAGE_BASE = 'https://images.igdb.com/igdb/image/upload';
const REQUEST_TIMEOUT_MS = Number(process.env.IGDB_TIMEOUT_MS) || 4000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const EMPTY_CACHE_TTL_MS = 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const CIRCUIT_OPEN_MS = 30 * 1000;
const CIRCUIT_FAILURE_THRESHOLD = 2;
const TOKEN_SAFETY_MS = 60 * 1000;
const IMAGE_ID_PATTERN = /^[a-z0-9]{1,64}$/i;
const IMAGE_SIZE_PATTERN = /^[a-z0-9_]+$/i;

export interface IgdbSearchItem {
  id: number;
  name: string;
  slug: string;
  released: string | null;
  backgroundImage: string | null;
  /** IGDB platform names (e.g. "PlayStation 5") for conservative matching. */
  platforms: string[];
}

export interface IgdbSearchResult {
  results: IgdbSearchItem[];
  ok: boolean;
}

/** Canonical game metadata resolved from IGDB and cached in Postgres. */
export interface IgdbGameDetails {
  id: number;
  name: string;
  slug: string;
  /** ISO date (YYYY-MM-DD) of the first release, when IGDB knows it. */
  firstReleaseDate: string | null;
  coverImageId: string | null;
  backdropImageId: string | null;
}

/**
 * Builds an IGDB image URL from an `image_id`. The id and size are validated
 * against strict allowlists so untrusted IGDB values can never smuggle a
 * different host or path.
 */
export function igdbImageUrl(
  imageId: string | null | undefined,
  size: string,
): string | null {
  if (!imageId || !IMAGE_ID_PATTERN.test(imageId)) return null;
  if (!IMAGE_SIZE_PATTERN.test(size)) return null;
  return `${IGDB_IMAGE_BASE}/${size}/${imageId}.jpg`;
}

/** 2x poster (528×748) for the game page carátula and cards. */
export function igdbCoverUrl(imageId: string | null | undefined): string | null {
  return igdbImageUrl(imageId, 't_cover_big_2x');
}

/** 1080p artwork/screenshot for the dimmed background behind a game page. */
export function igdbBackdropUrl(
  imageId: string | null | undefined,
): string | null {
  return igdbImageUrl(imageId, 't_1080p');
}

interface CacheEntry {
  expiresAt: number;
  results: IgdbSearchItem[];
}

interface Credentials {
  clientId: string;
  clientSecret: string;
}

interface TokenEntry {
  value: string;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
let token: TokenEntry | null = null;
let consecutiveFailures = 0;
let breakerOpenUntil = 0;

function credentials(): Credentials | null {
  const clientId = process.env.IGDB_CLIENT_ID?.trim();
  const clientSecret = process.env.IGDB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isIgdbConfigured(): boolean {
  return credentials() !== null;
}

export function clearIgdbCache(): void {
  cache.clear();
  token = null;
  consecutiveFailures = 0;
  breakerOpenUntil = 0;
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

function recordFailure(now: number): void {
  consecutiveFailures += 1;
  if (consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    breakerOpenUntil = now + CIRCUIT_OPEN_MS;
  }
}

function recordSuccess(): void {
  consecutiveFailures = 0;
  breakerOpenUntil = 0;
}

function pruneCache(now: number): void {
  if (cache.size < CACHE_MAX_ENTRIES) return;
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  while (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function sanitize(value: string): string {
  return value
    .replace(/["\\\r\n\t]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

async function getToken(creds: Credentials, now: number): Promise<string | null> {
  if (token && token.expiresAt > now) return token.value;

  const url = new URL(IGDB_TOKEN_URL);
  url.searchParams.set('client_id', creds.clientId);
  url.searchParams.set('client_secret', creds.clientSecret);
  url.searchParams.set('grant_type', 'client_credentials');

  try {
    const response = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) {
      // Never log the URL: it carries the client secret.
      console.warn(`[igdb] token request failed with ${response.status}`);
      return null;
    }
    const payload = (await response.json()) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (typeof payload.access_token !== 'string' || !payload.access_token) {
      return null;
    }
    const ttl =
      typeof payload.expires_in === 'number'
        ? payload.expires_in * 1000
        : 60 * 60 * 1000;
    token = { value: payload.access_token, expiresAt: now + ttl - TOKEN_SAFETY_MS };
    return token.value;
  } catch (error) {
    console.warn('[igdb] token request failed', errorName(error));
    return null;
  }
}

function requestGames(
  tokenValue: string,
  clientId: string,
  body: string,
): Promise<Response> {
  return fetch(`${IGDB_BASE_URL}/games`, {
    method: 'POST',
    headers: {
      'Client-ID': clientId,
      Authorization: `Bearer ${tokenValue}`,
      Accept: 'application/json',
      'Content-Type': 'text/plain',
    },
    body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    // Keep the keyed request out of Next's shared fetch cache.
    cache: 'no-store',
  });
}

function toItem(row: unknown): IgdbSearchItem | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as {
    id?: unknown;
    name?: unknown;
    slug?: unknown;
    first_release_date?: unknown;
    cover?: { image_id?: unknown };
    platforms?: unknown;
  };
  if (typeof r.id !== 'number' || !Number.isInteger(r.id) || r.id <= 0) {
    return null;
  }
  if (typeof r.name !== 'string' || r.name.trim().length === 0) {
    return null;
  }
  const released =
    typeof r.first_release_date === 'number'
      ? new Date(r.first_release_date * 1000).toISOString().slice(0, 10)
      : null;
  const imageId =
    r.cover && typeof r.cover.image_id === 'string' ? r.cover.image_id : '';
  const platformNames = Array.isArray(r.platforms)
    ? r.platforms
        .map((platform) =>
          platform &&
          typeof platform === 'object' &&
          typeof (platform as { name?: unknown }).name === 'string'
            ? ((platform as { name: string }).name)
            : '',
        )
        .filter((name) => name.length > 0)
    : [];
  return {
    id: r.id,
    name: r.name.trim(),
    slug: typeof r.slug === 'string' ? r.slug : '',
    released,
    backgroundImage: igdbImageUrl(imageId, 't_cover_big'),
    platforms: platformNames,
  };
}

/**
 * Search IGDB by title, keeping the failure signal so the aggregator can tell
 * an outage from "no matches".
 */
export async function searchIgdbGamesWithStatus(
  query: string,
): Promise<IgdbSearchResult> {
  const creds = credentials();
  const trimmed = query.trim();
  if (!creds || trimmed.length < 2) return { results: [], ok: false };

  const cacheKey = trimmed.toLowerCase();
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return { results: hit.results, ok: true };
  }

  if (now < breakerOpenUntil) {
    return { results: [], ok: false };
  }

  const tokenValue = await getToken(creds, now);
  if (!tokenValue) {
    recordFailure(Date.now());
    return { results: [], ok: false };
  }

  const safeQuery = sanitize(trimmed);
  const searchBody = (where: string) =>
    `search "${safeQuery}"; fields id,name,slug,first_release_date,cover.image_id,platforms.name;${where} limit 8;`;

  const runSearch = async (body: string): Promise<Response | null> => {
    let response = await requestGames(tokenValue, creds.clientId, body);
    if (response.status === 401) {
      // Token expired early: drop it and retry once with a fresh one.
      token = null;
      const retryToken = await getToken(creds, Date.now());
      if (!retryToken) {
        recordFailure(Date.now());
        return null;
      }
      response = await requestGames(retryToken, creds.clientId, body);
    }
    return response;
  };

  const rowsFrom = (payload: unknown): IgdbSearchItem[] => {
    const rows = Array.isArray(payload) ? payload : [];
    return rows
      .map(toItem)
      .filter((game): game is IgdbSearchItem => game !== null);
  };

  try {
    // Base games only: avoids duplicate edition/version entries (e.g. GTA V
    // 2013 vs its 2015 version) crowding out the canonical result.
    const response = await runSearch(searchBody(' where version_parent = null;'));
    if (!response) return { results: [], ok: false };
    if (!response.ok) {
      console.warn(`[igdb] search failed with ${response.status}`);
      recordFailure(Date.now());
      return { results: [], ok: false };
    }
    let results = rowsFrom(await response.json());

    // Safety net: a game whose only IGDB rows are versions still shows up.
    if (results.length === 0) {
      try {
        const fallback = await runSearch(searchBody(''));
        if (fallback && fallback.ok) {
          results = rowsFrom(await fallback.json());
        }
      } catch (error) {
        const name = errorName(error);
        if (name !== 'AbortError' && name !== 'TimeoutError') {
          console.warn('[igdb] unfiltered search retry failed', name);
        }
      }
    }

    recordSuccess();
    pruneCache(now);
    const ttl = results.length > 0 ? CACHE_TTL_MS : EMPTY_CACHE_TTL_MS;
    cache.set(cacheKey, { expiresAt: now + ttl, results });
    return { results, ok: true };
  } catch (error) {
    const name = errorName(error);
    if (name !== 'AbortError' && name !== 'TimeoutError') {
      console.warn('[igdb] search request failed', name);
    }
    recordFailure(Date.now());
    return { results: [], ok: false };
  }
}

const GAME_DETAIL_FIELDS =
  'id,name,slug,first_release_date,cover.image_id,artworks.image_id,screenshots.image_id';

function validImageId(value: unknown): string | null {
  return typeof value === 'string' && IMAGE_ID_PATTERN.test(value)
    ? value
    : null;
}

function firstExpandedImageId(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const imageId = validImageId((entry as { image_id?: unknown }).image_id);
    if (imageId) return imageId;
  }
  return null;
}

function toGameDetails(row: unknown): IgdbGameDetails | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as {
    id?: unknown;
    name?: unknown;
    slug?: unknown;
    first_release_date?: unknown;
    cover?: { image_id?: unknown };
    artworks?: unknown;
    screenshots?: unknown;
  };
  if (typeof r.id !== 'number' || !Number.isInteger(r.id) || r.id <= 0) {
    return null;
  }
  if (typeof r.name !== 'string' || r.name.trim().length === 0) return null;
  if (typeof r.slug !== 'string') return null;
  const slug = parseIgdbSlug(r.slug);
  if (!slug) return null;
  const firstReleaseDate =
    typeof r.first_release_date === 'number' &&
    Number.isFinite(r.first_release_date) &&
    r.first_release_date > 0
      ? new Date(r.first_release_date * 1000).toISOString().slice(0, 10)
      : null;
  const coverImageId = validImageId(
    r.cover && typeof r.cover === 'object' ? r.cover.image_id : null,
  );
  const backdropImageId =
    firstExpandedImageId(r.artworks) ?? firstExpandedImageId(r.screenshots);
  return {
    id: r.id,
    name: r.name.trim(),
    slug,
    firstReleaseDate,
    coverImageId,
    backdropImageId,
  };
}

/**
 * Fetch one IGDB game by numeric id or slug (slug, name, release date, cover
 * and a backdrop image). Returns null when IGDB is not configured, the game
 * does not exist, or the request fails; callers serve stale cached rows.
 */
export async function fetchIgdbGame(
  selector: { id: number } | { slug: string },
): Promise<IgdbGameDetails | null> {
  const creds = credentials();
  if (!creds) return null;

  let body: string;
  if ('id' in selector) {
    if (!Number.isInteger(selector.id) || selector.id <= 0) return null;
    body = `fields ${GAME_DETAIL_FIELDS}; where id = ${selector.id}; limit 1;`;
  } else {
    const slug = parseIgdbSlug(selector.slug);
    if (!slug) return null;
    body = `fields ${GAME_DETAIL_FIELDS}; where slug = "${slug}"; limit 1;`;
  }

  const now = Date.now();
  if (now < breakerOpenUntil) return null;

  const tokenValue = await getToken(creds, now);
  if (!tokenValue) {
    recordFailure(Date.now());
    return null;
  }

  try {
    let response = await requestGames(tokenValue, creds.clientId, body);
    if (response.status === 401) {
      token = null;
      const retryToken = await getToken(creds, Date.now());
      if (!retryToken) {
        recordFailure(Date.now());
        return null;
      }
      response = await requestGames(retryToken, creds.clientId, body);
    }
    if (!response.ok) {
      console.warn(`[igdb] game lookup failed with ${response.status}`);
      recordFailure(Date.now());
      return null;
    }
    const payload = await response.json();
    const rows = Array.isArray(payload) ? payload : [];
    const details = rows.map(toGameDetails).find((game) => game !== null);
    recordSuccess();
    return details ?? null;
  } catch (error) {
    const name = errorName(error);
    if (name !== 'AbortError' && name !== 'TimeoutError') {
      console.warn('[igdb] game lookup request failed', name);
    }
    recordFailure(Date.now());
    return null;
  }
}
