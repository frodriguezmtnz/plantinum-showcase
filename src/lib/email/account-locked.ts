import { after } from 'next/server';
import { sendEmail } from '@/lib/email/send';
import { accountLockedEmail } from '@/lib/email/templates';

export interface AccountLockedNotice {
  email: string;
  username: string | null;
  lockedUntil: Date;
  lockedAt?: Date;
}

async function deliverAccountLockedNotice(notice: AccountLockedNotice): Promise<void> {
  const template = accountLockedEmail({
    username: notice.username,
    lockedUntil: notice.lockedUntil,
    lockedAt: notice.lockedAt ?? new Date(),
  });
  await sendEmail({
    kind: 'account-locked',
    to: notice.email,
    ...template,
  });
}

/**
 * Best-effort lockout notice. Schedules the send after the response when
 * inside a Next request; outside one (scripts/tests) it delivers directly so
 * callers awaiting it get deterministic behaviour.
 */
export async function queueAccountLockedNotice(
  notice: AccountLockedNotice,
): Promise<void> {
  try {
    after(() => deliverAccountLockedNotice(notice));
    return;
  } catch {
    await deliverAccountLockedNotice(notice);
  }
}
