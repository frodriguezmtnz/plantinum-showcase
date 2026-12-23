import { describe, expect, it, vi } from 'vitest';
import {
  isStaleScreening,
  recoverStaleScreening,
  SCREENING_STALE_MS,
  staleScreeningCutoff,
  type ScreeningDb,
} from '@/lib/screening-recovery';

describe('stale screening recovery', () => {
  const now = new Date('2026-12-23T12:00:00Z');

  it('computes the cutoff from the stale window', () => {
    expect(staleScreeningCutoff(now).getTime()).toBe(
      now.getTime() - SCREENING_STALE_MS,
    );
  });

  it('treats a plate older than the window as stale', () => {
    const justBeforeCutoff = new Date(now.getTime() - SCREENING_STALE_MS - 1);
    expect(isStaleScreening(justBeforeCutoff, now)).toBe(true);
  });

  it('keeps a fresh plate out of the human queue', () => {
    const atCutoff = new Date(now.getTime() - SCREENING_STALE_MS);
    expect(isStaleScreening(atCutoff, now)).toBe(false);
    expect(isStaleScreening(new Date(now.getTime() - 5_000), now)).toBe(false);
  });

  it('updates only stale UNDER_REVIEW/SCREENING rows', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const db = { platinum: { updateMany } } as unknown as ScreeningDb;

    await expect(recoverStaleScreening(now, db)).resolves.toBe(2);

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        moderationStatus: 'UNDER_REVIEW',
        reviewReason: 'SCREENING',
        createdAt: { lt: staleScreeningCutoff(now) },
      },
      data: { reviewReason: 'SCREEN_FAILED' },
    });
  });

  it('never throws when the database update fails', async () => {
    const updateMany = vi.fn().mockRejectedValue(new Error('db down'));
    const db = { platinum: { updateMany } } as unknown as ScreeningDb;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(recoverStaleScreening(now, db)).resolves.toBe(0);
    warn.mockRestore();
  });
});
