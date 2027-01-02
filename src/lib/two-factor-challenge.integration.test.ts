import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('oauth two-factor challenge — Postgres integration', () => {
  let prisma: (typeof import('@/lib/prisma'))['prisma'];
  let challenge: typeof import('@/lib/two-factor-challenge');

  const stamp = Date.now();
  const userId = `it-2fa-challenge-${stamp}`;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;

    prisma = (await import('@/lib/prisma')).prisma;
    challenge = await import('@/lib/two-factor-challenge');

    await prisma.user.create({
      data: {
        id: userId,
        email: `${userId}@test.local`,
        username: `it_2fa_ch_${stamp}`,
      },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it('issues a challenge that can be redeemed exactly once', async () => {
    const { token } = await challenge.issueOAuthTwoFactorChallenge(userId);
    const pending = await challenge.findPendingOAuthTwoFactorChallenge(token);

    expect(pending?.userId).toBe(userId);
    expect(pending?.id).toBeTruthy();
    expect(await challenge.consumeOAuthTwoFactorChallenge(pending!.id)).toBe(true);
    expect(await challenge.consumeOAuthTwoFactorChallenge(pending!.id)).toBe(false);
    expect(await challenge.findPendingOAuthTwoFactorChallenge(token)).toBeNull();
  });

  it('replaces the previous pending challenge for the same user', async () => {
    const first = await challenge.issueOAuthTwoFactorChallenge(userId);
    const second = await challenge.issueOAuthTwoFactorChallenge(userId);

    expect(await challenge.findPendingOAuthTwoFactorChallenge(first.token)).toBeNull();
    expect(
      await challenge.findPendingOAuthTwoFactorChallenge(second.token),
    ).not.toBeNull();
  });

  it('rejects expired and unknown tokens', async () => {
    const now = new Date();
    const { token } = await challenge.issueOAuthTwoFactorChallenge(userId, now);
    const afterExpiry = new Date(
      now.getTime() + challenge.OAUTH_TWO_FACTOR_CHALLENGE_TTL_MS + 1,
    );

    expect(
      await challenge.findPendingOAuthTwoFactorChallenge(token, afterExpiry),
    ).toBeNull();
    expect(
      await challenge.findPendingOAuthTwoFactorChallenge('not-a-real-token'),
    ).toBeNull();
  });
});
