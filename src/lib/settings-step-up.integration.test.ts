import bcrypt from 'bcrypt';
import { generate } from 'otplib';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Outside a Next request scope `after()` is unavailable; force the direct
// delivery fallback so the lockout email assertion is deterministic.
vi.mock('next/server', () => ({
  after: () => {
    throw new Error('after() outside request scope');
  },
}));

const url = process.env.TEST_DATABASE_URL;

const PASSWORD = 'Current!Passw0rd123';

describe.skipIf(!url)('settings step-up — Postgres integration', () => {
  let prisma: (typeof import('@/lib/prisma'))['prisma'];
  let send: typeof import('@/lib/email/send');
  let twoFactor: typeof import('@/lib/two-factor');
  let stepUp: typeof import('@/lib/settings-step-up');

  const stamp = Date.now();
  const user = {
    id: `it-stepup-${stamp}`,
    email: `it-stepup-${stamp}@test.local`,
    username: `it_stepup_${stamp}`,
  };
  let passwordHash = '';

  async function loadAccount() {
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return {
      id: row.id,
      email: row.email,
      username: row.username,
      passwordHash: row.passwordHash!,
      twoFactorEnabled: row.twoFactorEnabled,
      twoFactorSecret: row.twoFactorSecret,
      failedLoginAttempts: row.failedLoginAttempts,
      lockedUntil: row.lockedUntil,
    };
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
    process.env.EMAIL_TRANSPORT = 'memory';

    prisma = (await import('@/lib/prisma')).prisma;
    send = await import('@/lib/email/send');
    twoFactor = await import('@/lib/two-factor');
    stepUp = await import('@/lib/settings-step-up');

    passwordHash = await bcrypt.hash(PASSWORD, 4);
    await prisma.user.create({
      data: {
        id: user.id,
        email: user.email,
        username: user.username,
        passwordHash,
      },
    });
  });

  beforeEach(async () => {
    send.clearOutbox();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        twoFactorEnabled: false,
        twoFactorSecret: null,
        lastUsedTotpTimestep: null,
      },
    });
  });

  afterAll(async () => {
    await prisma.twoFactorRecoveryCode.deleteMany({ where: { userId: user.id } });
    await prisma.user.deleteMany({ where: { id: user.id } });
    await prisma.$disconnect();
  });

  it('rejects a wrong current password and increments the shared counter', async () => {
    const result = await stepUp.verifyStepUp(await loadAccount(), 'Wrong!Passw0rd123', undefined);
    expect(result).toEqual({ ok: false, error: stepUp.STEP_UP_PASSWORD_ERROR });

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.failedLoginAttempts).toBe(1);
    expect(row.lockedUntil).toBeNull();
  });

  it('locks the account at the threshold and emails the owner once', async () => {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 9 },
    });

    const failed = await stepUp.verifyStepUp(await loadAccount(), 'Wrong!Passw0rd123', undefined);
    expect(failed.ok).toBe(false);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.failedLoginAttempts).toBe(10);
    expect(row.lockedUntil).not.toBeNull();

    const notices = send
      .getOutbox()
      .filter((entry) => entry.kind === 'account-locked' && entry.to === user.email);
    expect(notices).toHaveLength(1);

    // Locked accounts reject even the right password until reset/expiry.
    const locked = await stepUp.verifyStepUp(await loadAccount(), PASSWORD, undefined);
    expect(locked).toEqual({ ok: false, error: stepUp.STEP_UP_LOCKED_ERROR });
  });

  it('clears the counter after a correct password', async () => {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 4 },
    });

    const result = await stepUp.verifyStepUp(await loadAccount(), PASSWORD, undefined);
    expect(result).toEqual({ ok: true });

    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.failedLoginAttempts).toBe(0);
    expect(row.lockedUntil).toBeNull();
  });

  it('requires a valid 2FA code when two-factor authentication is on', async () => {
    const secret = twoFactor.generateTwoFactorSecret();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorSecret: twoFactor.encryptTwoFactorSecret(secret),
      },
    });

    const missing = await stepUp.verifyStepUp(await loadAccount(), PASSWORD, undefined);
    expect(missing).toEqual({
      ok: false,
      error: stepUp.STEP_UP_2FA_REQUIRED_ERROR,
    });

    const invalid = await stepUp.verifyStepUp(await loadAccount(), PASSWORD, '000000');
    expect(invalid).toEqual({
      ok: false,
      error: stepUp.STEP_UP_2FA_INVALID_ERROR,
    });

    const token = await generate({ secret });
    const valid = await stepUp.verifyStepUp(await loadAccount(), PASSWORD, token);
    expect(valid).toEqual({ ok: true });
  });
});
