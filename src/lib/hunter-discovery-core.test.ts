import { describe, expect, it } from 'vitest';
import {
  formatSuggestionReason,
  suggestionReason,
  suggestionScore,
  type CandidateSignals,
} from '@/lib/hunter-discovery-core';

const signals = (overrides: Partial<CandidateSignals> = {}): CandidateSignals => ({
  followsYou: false,
  connectorUsernames: [],
  sharedGames: [],
  votes: 0,
  ...overrides,
});

describe('suggestionScore', () => {
  it('orders the signals from strongest to weakest', () => {
    const followsYou = suggestionScore(signals({ followsYou: true }));
    const followedBy = suggestionScore(signals({ connectorUsernames: ['alice'] }));
    const sharedGame = suggestionScore(signals({ sharedGames: ['Bloodborne'] }));
    const popular = suggestionScore(signals({ votes: 20 }));
    expect(followsYou).toBeGreaterThan(followedBy);
    expect(followedBy).toBeGreaterThan(sharedGame);
    expect(sharedGame).toBeGreaterThan(popular);
  });

  it('caps the repeated-signal boost so volume cannot dominate', () => {
    const cappedConnectors = suggestionScore(
      signals({ connectorUsernames: ['a', 'b', 'c', 'd', 'e'] }),
    );
    const threeConnectors = suggestionScore(
      signals({ connectorUsernames: ['a', 'b', 'c'] }),
    );
    expect(cappedConnectors).toBe(threeConnectors);
    expect(cappedConnectors).toBe(60);

    const cappedGames = suggestionScore(
      signals({ sharedGames: ['a', 'b', 'c', 'd'] }),
    );
    expect(cappedGames).toBe(45);
  });

  it('caps the popularity tie-breaker', () => {
    expect(suggestionScore(signals({ votes: 10 }))).toBe(1);
    expect(suggestionScore(signals({ votes: 100 }))).toBe(10);
    expect(suggestionScore(signals({ votes: 100_000 }))).toBe(10);
  });
});

describe('suggestionReason', () => {
  it('prefers follows-you over any other signal', () => {
    expect(
      suggestionReason(
        signals({
          followsYou: true,
          connectorUsernames: ['alice'],
          sharedGames: ['Bloodborne'],
        }),
      ),
    ).toEqual({ kind: 'follows_you' });
  });

  it('keeps the two most useful connectors with a total count', () => {
    expect(
      suggestionReason(
        signals({ connectorUsernames: ['zoe', 'alice', 'bob'] }),
      ),
    ).toEqual({ kind: 'followed_by', usernames: ['alice', 'bob'], total: 3 });
  });

  it('falls back to shared games and then popular', () => {
    expect(
      suggestionReason(signals({ sharedGames: ['Bloodborne', 'Astro Bot'] })),
    ).toEqual({
      kind: 'shared_games',
      games: ['Bloodborne', 'Astro Bot'],
      total: 2,
    });
    expect(suggestionReason(signals())).toEqual({ kind: 'popular' });
  });
});

describe('formatSuggestionReason', () => {
  it('formats follows-you and popular copy', () => {
    expect(formatSuggestionReason({ kind: 'follows_you' })).toBe('Follows you');
    expect(formatSuggestionReason({ kind: 'popular' })).toBe(
      'Active trophy hunter',
    );
  });

  it('formats one, two and many connectors', () => {
    expect(
      formatSuggestionReason({
        kind: 'followed_by',
        usernames: ['alice'],
        total: 1,
      }),
    ).toBe('Followed by @alice');
    expect(
      formatSuggestionReason({
        kind: 'followed_by',
        usernames: ['alice', 'bob'],
        total: 2,
      }),
    ).toBe('Followed by @alice and @bob');
    expect(
      formatSuggestionReason({
        kind: 'followed_by',
        usernames: ['alice', 'bob'],
        total: 4,
      }),
    ).toBe('Followed by @alice, @bob and 2 others');
  });

  it('formats one and multiple shared games', () => {
    expect(
      formatSuggestionReason({
        kind: 'shared_games',
        games: ['Bloodborne'],
        total: 1,
      }),
    ).toBe('You both platinumed Bloodborne');
    expect(
      formatSuggestionReason({
        kind: 'shared_games',
        games: ['Bloodborne', 'Astro Bot'],
        total: 3,
      }),
    ).toBe('You both platinumed Bloodborne and 2 more');
  });
});
