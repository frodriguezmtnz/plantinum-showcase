import { prisma } from '@/lib/prisma';

/**
 * A plate is created as UNDER_REVIEW + SCREENING and the classifier runs in
 * `after()`. If the serverless invocation dies before it settles (timeout,
 * crash), the row would stay in SCREENING forever and the moderator's "Your
 * call" queue would never show it. After this window a still-unscreened plate
 * is handed to a human instead.
 */
export const SCREENING_STALE_MS = 10 * 60_000;

export function staleScreeningCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - SCREENING_STALE_MS);
}

export function isStaleScreening(
  createdAt: Date,
  now: Date = new Date(),
): boolean {
  return createdAt.getTime() < staleScreeningCutoff(now).getTime();
}

export type ScreeningDb = Pick<typeof prisma, 'platinum'>;

/**
 * Best-effort reconciliation: flips stale SCREENING rows to SCREEN_FAILED so
 * they show up as human work. Never throws, so it cannot break a page load.
 */
export async function recoverStaleScreening(
  now: Date = new Date(),
  db: ScreeningDb = prisma,
): Promise<number> {
  try {
    const result = await db.platinum.updateMany({
      where: {
        moderationStatus: 'UNDER_REVIEW',
        reviewReason: 'SCREENING',
        createdAt: { lt: staleScreeningCutoff(now) },
      },
      data: { reviewReason: 'SCREEN_FAILED' },
    });
    if (result.count > 0) {
      console.warn(
        `[moderation] marked ${result.count} stale screening plate(s) as SCREEN_FAILED`,
      );
    }
    return result.count;
  } catch (error) {
    console.warn('[moderation] could not recover stale screening plates', error);
    return 0;
  }
}
