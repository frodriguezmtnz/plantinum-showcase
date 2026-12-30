import { normalizeGameName } from '@/lib/rawg-match';

/**
 * Conservative matching for the IGDB backfill.
 *
 * 1. Prefer a literal match ignoring only case, accents and punctuation, so
 *    editions stay distinct (Ghost of Tsushima vs Director's Cut).
 * 2. Keep only candidates available on the plate's PlayStation platform
 *    (Hades 1995 PC vs Hades 2020 PS4/PS5).
 * 3. If no literal match exists on that platform, fall back to the
 *    edition-insensitive normalisation used by the RAWG backfill (e.g. a PS4
 *    plate titled "Uncharted 2: Among Thieves" links to "Uncharted 2: Among
 *    Thieves Remastered" because the literal IGDB entry is the PS3 original).
 * 4. Last resort for same-name re-releases: the earliest release date wins
 *    (Grand Theft Auto V 2013 vs its 2022 re-release).
 * Anything still ambiguous is left untouched for a human.
 */
export interface IgdbMatchCandidate {
  name: string;
  released?: string | null;
  platforms?: string[];
}

export interface IgdbMatchResult<T extends IgdbMatchCandidate> {
  match: T | null;
  /** Number of candidates still in play when the title is ambiguous. */
  exactCount: number;
}

const PS_PLATFORM_NAMES: Record<string, string> = {
  PS5: 'PlayStation 5',
  PS4: 'PlayStation 4',
  PS3: 'PlayStation 3',
};

function normalizeStrict(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function filterByPlatePlatforms<T extends IgdbMatchCandidate>(
  candidates: T[],
  platePlatforms: string[],
): T[] {
  if (platePlatforms.length === 0) return candidates;
  const wanted = new Set(
    platePlatforms.map((platform) => PS_PLATFORM_NAMES[platform] ?? platform),
  );
  const hasPlatformData = candidates.some(
    (game) => (game.platforms?.length ?? 0) > 0,
  );
  if (!hasPlatformData) return candidates;
  return candidates.filter((game) =>
    (game.platforms ?? []).some((name) => wanted.has(name)),
  );
}

export function pickIgdbMatch<T extends IgdbMatchCandidate>(
  gameName: string,
  results: T[],
  platePlatforms: string[] = [],
): IgdbMatchResult<T> {
  const strictTarget = normalizeStrict(gameName);
  const looseTarget = normalizeGameName(gameName);
  if (!strictTarget) return { match: null, exactCount: 0 };

  let candidates = filterByPlatePlatforms(
    results.filter((game) => normalizeStrict(game.name) === strictTarget),
    platePlatforms,
  );
  if (candidates.length === 0 && looseTarget) {
    candidates = filterByPlatePlatforms(
      results.filter(
        (game) => normalizeGameName(game.name) === looseTarget,
      ),
      platePlatforms,
    );
  }
  if (candidates.length === 0) return { match: null, exactCount: 0 };

  if (candidates.length > 1) {
    const dated = candidates.map((game) => ({
      game,
      time: game.released ? Date.parse(game.released) : Number.NaN,
    }));
    if (dated.every((entry) => Number.isFinite(entry.time))) {
      const earliest = Math.min(...dated.map((entry) => entry.time));
      const earliestGames = dated
        .filter((entry) => entry.time === earliest)
        .map((entry) => entry.game);
      if (earliestGames.length === 1) candidates = earliestGames;
    }
  }

  if (candidates.length !== 1) {
    return { match: null, exactCount: candidates.length };
  }
  return { match: candidates[0]!, exactCount: 1 };
}
