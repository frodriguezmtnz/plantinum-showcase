import bcrypt from 'bcrypt';
import {
  clearFailedPasswordAttempts,
  isAccountLocked,
  registerFailedPasswordAttempt,
} from '@/lib/account-lockout';
import { queueAccountLockedNotice } from '@/lib/email/account-locked';
import { checkRateLimit } from '@/lib/rate-limit';
import { TwoFactorConfigError, verifyTwoFactorCode } from '@/lib/two-factor';

export const STEP_UP_LOCKED_ERROR =
  'Too many failed password attempts. Your account is temporarily locked; try again later or reset your password.';
export const STEP_UP_PASSWORD_ERROR = 'Your current password is incorrect.';
export const STEP_UP_2FA_REQUIRED_ERROR =
  'Enter your authentication code to continue.';
export const STEP_UP_2FA_INVALID_ERROR = 'That authentication code is not valid.';
export const STEP_UP_2FA_RATE_LIMITED_ERROR =
  'Too many authentication attempts. Please wait a few minutes and try again.';
export const STEP_UP_2FA_UNAVAILABLE_ERROR =
  'Two-factor authentication is not available right now. Try again later.';

/** Shared budget for step-up codes (TOTP or recovery) on sensitive actions. */
export const STEP_UP_2FA_LIMIT = 5;
export const STEP_UP_2FA_WINDOW_MS = 5 * 60_000;

export interface StepUpAccount {
  id: string;
  email: string;
  username: string | null;
  passwordHash: string;
  twoFactorEnabled: boolean;
  twoFactorSecret: string | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
}

/**
 * Columns the sensitive Settings actions must load to run the step-up check.
 * Spread into a Prisma `select` alongside the action-specific fields.
 */
export const STEP_UP_USER_SELECT = {
  id: true,
  email: true,
  username: true,
  passwordHash: true,
  twoFactorEnabled: true,
  twoFactorSecret: true,
  failedLoginAttempts: true,
  lockedUntil: true,
} as const;

export type StepUpResult = { ok: true } | { ok: false; error: string };

/**
 * Step-up check for sensitive actions taken from an already authenticated
 * session: the current password is required, a TOTP/recovery code is also
 * required when 2FA is enabled, and failed passwords share the same persistent
 * lockout counter as login (including the lockout email notice).
 */
export async function verifyStepUp(
  account: StepUpAccount,
  password: string,
  otp: string | undefined,
  now: Date = new Date(),
): Promise<StepUpResult> {
  if (isAccountLocked(account.lockedUntil, now)) {
    return { ok: false, error: STEP_UP_LOCKED_ERROR };
  }

  const valid = await bcrypt.compare(password, account.passwordHash);
  if (!valid) {
    const failure = await registerFailedPasswordAttempt(
      account.id,
      account.failedLoginAttempts,
      now,
    );
    if (failure.lockedUntil) {
      await queueAccountLockedNotice({
        email: account.email,
        username: account.username,
        lockedUntil: failure.lockedUntil,
        lockedAt: now,
      });
    }
    return { ok: false, error: STEP_UP_PASSWORD_ERROR };
  }

  // A correct password clears the persistent password counter, mirroring login
  // (the second factor keeps its own budget below).
  if (account.failedLoginAttempts > 0 || account.lockedUntil) {
    await clearFailedPasswordAttempts(account.id);
  }

  if (!account.twoFactorEnabled) {
    return { ok: true };
  }

  const code = (otp ?? '').trim();
  if (!code) {
    return { ok: false, error: STEP_UP_2FA_REQUIRED_ERROR };
  }

  const limit = await checkRateLimit(
    `settings-step-up-2fa:${account.id}`,
    STEP_UP_2FA_LIMIT,
    STEP_UP_2FA_WINDOW_MS,
  );
  if (!limit.ok) {
    return { ok: false, error: STEP_UP_2FA_RATE_LIMITED_ERROR };
  }

  try {
    const confirmed = await verifyTwoFactorCode(
      account.id,
      account.twoFactorSecret,
      code,
    );
    if (!confirmed) {
      return { ok: false, error: STEP_UP_2FA_INVALID_ERROR };
    }
  } catch (error) {
    if (error instanceof TwoFactorConfigError) {
      return { ok: false, error: STEP_UP_2FA_UNAVAILABLE_ERROR };
    }
    throw error;
  }

  return { ok: true };
}
