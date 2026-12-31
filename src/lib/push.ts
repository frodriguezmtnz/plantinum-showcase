import webpush from 'web-push';
import { prisma } from '@/lib/prisma';
import type { PushPayload } from '@/lib/push-payload';

const VAPID_SUBJECT_FALLBACK = 'mailto:myplatinumshowcase@gmail.com';
const PUSH_TTL_SECONDS = 24 * 60 * 60;
const SEND_CONCURRENCY = 25;

export interface PushSendResult {
  sent: number;
  removed: number;
  failed: number;
}

let vapidConfigured = false;

/**
 * Web Push stays a no-op unless both VAPID keys are present, mirroring the
 * Sentry/Telegram pattern: missing configuration never breaks a request.
 */
export function isPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY,
  );
}

function ensureVapid() {
  if (vapidConfigured) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT?.trim() || VAPID_SUBJECT_FALLBACK,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  vapidConfigured = true;
}

/**
 * Sends a push payload to every browser registered by the given users.
 * Best-effort: failures are logged, and subscriptions the push service reports
 * as gone (404/410) are pruned.
 */
export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload,
): Promise<PushSendResult> {
  const empty: PushSendResult = { sent: 0, removed: 0, failed: 0 };
  if (!isPushConfigured() || userIds.length === 0) return empty;

  ensureVapid();
  const uniqueUserIds = [...new Set(userIds)];

  try {
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId: { in: uniqueUserIds } },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    if (subscriptions.length === 0) return empty;

    const body = JSON.stringify(payload);
    const staleIds: string[] = [];
    let sent = 0;
    let failed = 0;

    for (let index = 0; index < subscriptions.length; index += SEND_CONCURRENCY) {
      const chunk = subscriptions.slice(index, index + SEND_CONCURRENCY);
      const results = await Promise.allSettled(
        chunk.map((row) =>
          webpush.sendNotification(
            {
              endpoint: row.endpoint,
              keys: { p256dh: row.p256dh, auth: row.auth },
            },
            body,
            { TTL: PUSH_TTL_SECONDS, urgency: 'normal' },
          ),
        ),
      );

      results.forEach((result, position) => {
        if (result.status === 'fulfilled') {
          sent += 1;
          return;
        }
        failed += 1;
        const statusCode = (result.reason as { statusCode?: number } | null)
          ?.statusCode;
        const row = chunk[position];
        if (row && (statusCode === 404 || statusCode === 410)) {
          staleIds.push(row.id);
        } else {
          console.warn(
            '[push] notification send failed',
            statusCode ?? result.reason,
          );
        }
      });
    }

    if (staleIds.length > 0) {
      await prisma.pushSubscription.deleteMany({
        where: { id: { in: staleIds } },
      });
    }

    return { sent, removed: staleIds.length, failed };
  } catch (error) {
    console.warn('[push] could not send notifications', error);
    return empty;
  }
}
