/**
 * Pure scoring/copy for "Hunters you may know", kept client-safe and free of
 * Prisma so the ranking rules can be unit tested.
 */

export type HunterSuggestionReason =
  | { kind: 'follows_you' }
  | { kind: 'followed_by'; usernames: string[]; total: number }
  | { kind: 'shared_games'; games: string[]; total: number }
  | { kind: 'popular' };

export interface MutualHunter {
  id: string;
  username: string;
  avatarUrl: string;
}

export interface HunterSuggestion {
  id: string;
  username: string;
  avatarUrl: string;
  followsYou: boolean;
  reason: HunterSuggestionReason;
}

export interface CandidateSignals {
  /** The candidate already follows the viewer. */
  followsYou: boolean;
  /** Hunters the viewer follows who also follow the candidate. */
  connectorUsernames: string[];
  /** Published games both hunters have platinumed. */
  sharedGames: string[];
  /** Published votes earned by the candidate, used as a soft tie-breaker. */
  votes: number;
}

/** Higher is a stronger reason to suggest this hunter. */
export function suggestionScore(signals: CandidateSignals): number {
  let score = 0;
  if (signals.followsYou) score += 50;
  score += Math.min(signals.connectorUsernames.length, 3) * 20;
  score += Math.min(signals.sharedGames.length, 3) * 15;
  score += Math.min(Math.floor(Math.max(signals.votes, 0) / 10), 10);
  return score;
}

/** The single highest-signal explanation shown under a suggestion. */
export function suggestionReason(
  signals: CandidateSignals,
): HunterSuggestionReason {
  if (signals.followsYou) return { kind: 'follows_you' };

  const connectors = [...new Set(signals.connectorUsernames)].sort((a, b) =>
    a.localeCompare(b),
  );
  if (connectors.length > 0) {
    return {
      kind: 'followed_by',
      usernames: connectors.slice(0, 2),
      total: connectors.length,
    };
  }

  const games = [...new Set(signals.sharedGames)];
  if (games.length > 0) {
    return {
      kind: 'shared_games',
      games: games.slice(0, 2),
      total: games.length,
    };
  }

  return { kind: 'popular' };
}

export function formatSuggestionReason(
  reason: HunterSuggestionReason,
): string {
  switch (reason.kind) {
    case 'follows_you':
      return 'Follows you';
    case 'followed_by': {
      const names = reason.usernames.map((username) => `@${username}`);
      if (reason.total <= 1) return `Followed by ${names[0] ?? ''}`;
      if (reason.total === 2) return `Followed by ${names[0]} and ${names[1]}`;
      const others = reason.total - 2;
      return `Followed by ${names[0]}, ${names[1]} and ${others} other${others === 1 ? '' : 's'}`;
    }
    case 'shared_games': {
      const first = reason.games[0] ?? '';
      if (reason.total <= 1) return `You both platinumed ${first}`;
      return `You both platinumed ${first} and ${reason.total - 1} more`;
    }
    case 'popular':
      return 'Active trophy hunter';
  }
}
