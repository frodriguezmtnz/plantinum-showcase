import { sendEmail } from '@/lib/email/send';
import { newUserEmail } from '@/lib/email/templates';
import { sendNewUserNotice as sendTelegramNewUserNotice } from '@/lib/telegram';

export type NewUserProvider = 'credentials' | 'google';

export interface NewUserNoticeInput {
  username: string;
  provider: NewUserProvider;
  createdAt?: Date;
}

/**
 * Best-effort admin fan-out when an account is created: Telegram (if the bot
 * is configured) and an admin email (only when NEW_USER_NOTIFY_EMAIL is set).
 * Never throws and must run off the critical path via `after()`, so a failing
 * channel can't delay or roll back the sign-up. Payload carries the public
 * handle and origin only; no email, IP or user agent.
 */
export async function notifyNewUser(input: NewUserNoticeInput): Promise<void> {
  const notice = {
    username: input.username,
    provider: input.provider,
    createdAt: input.createdAt ?? new Date(),
  };

  const jobs: Promise<void>[] = [
    sendTelegramNewUserNotice(notice)
      .then(() => undefined)
      .catch((error) => {
        console.warn('[new-user] telegram notice failed', error);
      }),
  ];

  const adminEmail = process.env.NEW_USER_NOTIFY_EMAIL?.trim();
  if (adminEmail) {
    jobs.push(
      sendEmail({
        kind: 'new-user-notice',
        to: adminEmail,
        ...newUserEmail(notice),
      })
        .then((result) => {
          if (!result.ok) {
            console.warn('[new-user] admin email failed', {
              error: result.error,
            });
          }
        })
        .catch((error) => {
          console.warn('[new-user] admin email failed', error);
        }),
    );
  }

  await Promise.allSettled(jobs);
}
