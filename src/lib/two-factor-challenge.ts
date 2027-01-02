import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';

/**
 * How long the user has to enter the authenticator code after a Google
 * sign-in before the pending challenge expires and they must start again.
 */
export const OAUTH_TWO_FACTOR_CHALLENGE_TTL_MS = 10 * 60_000;

/** Only the hash is stored; the raw token only travels in the redirect URL. */
export function hashOAuthChallengeToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function generateOAuthChallengeToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashOAuthChallengeToken(token) };
}

/**
 * Creates the short-lived ticket that bridges the Google callback and the
 * TOTP step. Replaces any previous pending challenge for the user so only the
 * newest sign-in attempt can be completed.
 */
export async function issueOAuthTwoFactorChallenge(
  userId: string,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const { token, tokenHash } = generateOAuthChallengeToken();
  const expiresAt = new Date(now.getTime() + OAUTH_TWO_FACTOR_CHALLENGE_TTL_MS);

  await prisma.$transaction([
    prisma.twoFactorChallenge.deleteMany({ where: { userId } }),
    prisma.twoFactorChallenge.create({
      data: { userId, tokenHash, expiresAt },
    }),
  ]);

  return { token, expiresAt };
}

export interface PendingOAuthTwoFactorChallenge {
  id: string;
  userId: string;
}

/** Resolves a raw token to its unused, still-valid challenge, if any. */
export async function findPendingOAuthTwoFactorChallenge(
  token: string,
  now: Date = new Date(),
): Promise<PendingOAuthTwoFactorChallenge | null> {
  if (!token) return null;

  const row = await prisma.twoFactorChallenge.findUnique({
    where: { tokenHash: hashOAuthChallengeToken(token) },
    select: { id: true, userId: true, usedAt: true, expiresAt: true },
  });
  if (!row || row.usedAt || row.expiresAt.getTime() <= now.getTime()) {
    return null;
  }

  return { id: row.id, userId: row.userId };
}

/** Claims the challenge atomically so a token can only be redeemed once. */
export async function consumeOAuthTwoFactorChallenge(
  id: string,
  now: Date = new Date(),
): Promise<boolean> {
  const claimed = await prisma.twoFactorChallenge.updateMany({
    where: {
      id,
      usedAt: null,
      expiresAt: { gt: now },
    },
    data: { usedAt: now },
  });
  return claimed.count === 1;
}
