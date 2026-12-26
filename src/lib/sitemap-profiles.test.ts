import { describe, expect, it } from 'vitest';
import { latestProfileModified } from '@/lib/sitemap-profiles';

const created = new Date('2025-01-01T10:00:00Z');

describe('latestProfileModified', () => {
  it('falls back to account creation when nothing else happened', () => {
    expect(
      latestProfileModified({
        createdAt: created,
        usernameChangedAt: null,
        latestPlatinumAt: null,
      }),
    ).toEqual(created);
  });

  it('uses a newer handle change over account creation', () => {
    const changed = new Date('2025-06-01T10:00:00Z');
    expect(
      latestProfileModified({
        createdAt: created,
        usernameChangedAt: changed,
        latestPlatinumAt: null,
      }),
    ).toEqual(changed);
  });

  it('uses the latest published platinum upload over older events', () => {
    const changed = new Date('2025-06-01T10:00:00Z');
    const uploaded = new Date('2025-09-15T12:30:00Z');
    expect(
      latestProfileModified({
        createdAt: created,
        usernameChangedAt: changed,
        latestPlatinumAt: uploaded,
      }),
    ).toEqual(uploaded);
  });

  it('keeps the handle change when the newest platinum is older', () => {
    const changed = new Date('2025-06-01T10:00:00Z');
    const uploaded = new Date('2025-03-01T10:00:00Z');
    expect(
      latestProfileModified({
        createdAt: created,
        usernameChangedAt: changed,
        latestPlatinumAt: uploaded,
      }),
    ).toEqual(changed);
  });

  it('keeps account creation when the platinum predates the row', () => {
    const uploaded = new Date('2024-12-01T10:00:00Z');
    expect(
      latestProfileModified({
        createdAt: created,
        usernameChangedAt: null,
        latestPlatinumAt: uploaded,
      }),
    ).toEqual(created);
  });
});
