import { z } from 'zod';
import { prisma } from '@/lib/prisma';

export const PUSH_ENDPOINT_MAX_LENGTH = 2048;

const pushEndpointField = z
  .string()
  .min(1)
  .max(PUSH_ENDPOINT_MAX_LENGTH)
  .refine((value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Push endpoints must be HTTPS URLs');

export const pushSubscriptionSchema = z.object({
  endpoint: pushEndpointField,
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(512),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: pushEndpointField,
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

/**
 * Stores (or refreshes) a browser registration for the authenticated user.
 * `endpoint` is unique: the same browser signing in as another account moves
 * the row to that account, so notifications never leak to the previous user.
 */
export async function savePushSubscription(
  userId: string,
  input: PushSubscriptionInput,
  userAgent?: string | null,
): Promise<void> {
  const ua = userAgent?.trim().slice(0, 255) || null;
  await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: {
      userId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent: ua,
    },
    update: {
      userId,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent: ua,
    },
  });
}

/** Removes only the caller's own registration for that endpoint. */
export async function removePushSubscription(
  userId: string,
  endpoint: string,
): Promise<number> {
  const result = await prisma.pushSubscription.deleteMany({
    where: { userId, endpoint },
  });
  return result.count;
}
