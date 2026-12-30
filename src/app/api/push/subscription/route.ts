import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
  removePushSubscription,
  savePushSubscription,
} from '@/lib/push-subscription';

export const runtime = 'nodejs';

const SUBSCRIBE_LIMIT = 30;
const SUBSCRIBE_WINDOW_MS = 60 * 60 * 1000;

async function guard(userId: string) {
  const limit = await checkRateLimit(
    `push-subscribe:${userId}`,
    SUBSCRIBE_LIMIT,
    SUBSCRIBE_WINDOW_MS,
  );
  if (limit.ok) return null;
  return NextResponse.json(
    { error: 'Too many requests' },
    {
      status: 429,
      headers: { 'Retry-After': String(limit.retryAfterSeconds) },
    },
  );
}

export async function POST(request: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const guarded = await guard(userId);
  if (guarded) return guarded;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = pushSubscriptionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid push subscription' },
      { status: 400 },
    );
  }

  await savePushSubscription(
    userId,
    parsed.data,
    request.headers.get('user-agent'),
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const guarded = await guard(userId);
  if (guarded) return guarded;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = pushUnsubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid endpoint' }, { status: 400 });
  }

  const removed = await removePushSubscription(userId, parsed.data.endpoint);
  return NextResponse.json({ ok: true, removed });
}
