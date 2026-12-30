import { after } from 'next/server';
import { isPushConfigured, sendPushToUsers } from '@/lib/push';
import {
  buildPushPayload,
  isPushKind,
  type PushNotice,
  type PushPayload,
} from '@/lib/push-payload';

function schedulePush(userIds: string[], payload: PushPayload): void {
  if (!isPushConfigured() || userIds.length === 0) return;

  const task = () =>
    sendPushToUsers(userIds, payload).catch((error) => {
      console.warn('[push] scheduled send failed', error);
    });

  try {
    // `after` runs once the response/action settles, so push latency never
    // delays the moderator action or the follow toggle that raised the notice.
    after(task);
  } catch {
    // Outside a request scope (scripts, tests): fire and forget instead.
    void task();
  }
}

/** Push one owner-facing notice to the user it belongs to. */
export function scheduleNoticePush(
  userId: string,
  notice: PushNotice,
): void {
  if (!isPushKind(notice.kind)) return;
  schedulePush([userId], buildPushPayload(notice));
}

/** Push a "hunter you follow posted" batch to its recipients. */
export function scheduleFollowersPush(
  userIds: string[],
  notice: Omit<PushNotice, 'kind' | 'platinumId'>,
): void {
  if (userIds.length === 0) return;
  schedulePush(
    userIds,
    buildPushPayload({ ...notice, kind: 'FOLLOWED_PLATE' }),
  );
}
