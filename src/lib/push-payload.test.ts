import { describe, expect, it } from 'vitest';
import {
  buildPushPayload,
  isPushKind,
  pushTagForNotice,
  pushUrlForNotice,
} from '@/lib/push-payload';

describe('isPushKind', () => {
  it('pushes owner-facing notices and social kinds', () => {
    for (const kind of [
      'PLATE_HIDDEN',
      'PLATE_UNDER_REVIEW',
      'APPEAL_RESOLVED',
      'NEW_FOLLOWER',
      'FOLLOWED_PLATE',
    ] as const) {
      expect(isPushKind(kind)).toBe(true);
    }
  });

  it('keeps moderator queue kinds out of the push channel', () => {
    for (const kind of [
      'APPEAL_RECEIVED',
      'PLATE_FLAGGED',
      'REPORT_RECEIVED',
    ] as const) {
      expect(isPushKind(kind)).toBe(false);
    }
  });
});

describe('pushUrlForNotice', () => {
  it('prefers an explicit relative link', () => {
    expect(pushUrlForNotice({ linkUrl: '/u/alice' })).toBe('/u/alice');
    expect(pushUrlForNotice({ linkUrl: 'u/alice' })).toBe('/u/alice');
  });

  it('falls back to the plate detail when only platinumId exists', () => {
    expect(pushUrlForNotice({ platinumId: 'plate-1' })).toBe(
      '/platinum/plate-1',
    );
  });

  it('lands on the notification inbox when there is nowhere else to go', () => {
    expect(pushUrlForNotice({})).toBe('/notifications');
    expect(pushUrlForNotice({ linkUrl: '   ' })).toBe('/notifications');
  });
});

describe('pushTagForNotice', () => {
  it('collapses same kind + same target and caps length at 64', () => {
    const tag = pushTagForNotice({
      kind: 'FOLLOWED_PLATE',
      linkUrl: `/u/${'a'.repeat(120)}`,
    });
    expect(tag.startsWith('FOLLOWED_PLATE:/u/')).toBe(true);
    expect(tag.length).toBe(64);
  });

  it('keeps different targets apart', () => {
    expect(
      pushTagForNotice({ kind: 'NEW_FOLLOWER', linkUrl: '/u/alice' }),
    ).not.toBe(pushTagForNotice({ kind: 'NEW_FOLLOWER', linkUrl: '/u/bob' }));
  });
});

describe('buildPushPayload', () => {
  it('trims the body and omits it when empty', () => {
    expect(
      buildPushPayload({
        kind: 'NEW_FOLLOWER',
        title: '@alice started following you',
        body: '  Open their profile.  ',
        linkUrl: '/u/alice',
      }),
    ).toEqual({
      title: '@alice started following you',
      body: 'Open their profile.',
      url: '/u/alice',
      tag: 'NEW_FOLLOWER:/u/alice',
    });

    expect(
      buildPushPayload({
        kind: 'PLATE_HIDDEN',
        title: 'Your plate was hidden',
        body: '   ',
        platinumId: 'p1',
      }),
    ).toEqual({
      title: 'Your plate was hidden',
      url: '/platinum/p1',
      tag: 'PLATE_HIDDEN:/platinum/p1',
    });
  });
});
