import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

const { sendNotification, setVapidDetails } = vi.hoisted(() => ({
  sendNotification: vi.fn(),
  setVapidDetails: vi.fn(),
}));

vi.mock('web-push', () => ({
  default: { setVapidDetails, sendNotification },
}));

describe.skipIf(!url)('push.ts — Postgres integration', () => {
  let prisma: (typeof import('@/lib/prisma'))['prisma'];
  let push: typeof import('@/lib/push');

  const stamp = Date.now();
  const userId = `it-push-send-${stamp}`;
  const endpointA = `https://push.example.test/${stamp}/a`;
  const endpointB = `https://push.example.test/${stamp}/b`;
  const savedEnv = {
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
    subject: process.env.VAPID_SUBJECT,
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = (await import('@/lib/prisma')).prisma;
    push = await import('@/lib/push');

    await prisma.user.create({
      data: {
        id: userId,
        email: `it-push-send-${stamp}@test.local`,
        username: `it_push_send_${stamp}`,
      },
    });
    await prisma.pushSubscription.createMany({
      data: [
        { userId, endpoint: endpointA, p256dh: 'ka', auth: 'aa' },
        { userId, endpoint: endpointB, p256dh: 'kb', auth: 'ab' },
      ],
    });

    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public-key';
    process.env.VAPID_PRIVATE_KEY = 'test-private-key';
    process.env.VAPID_SUBJECT = 'mailto:test@example.test';
  });

  beforeEach(() => {
    sendNotification.mockReset();
    setVapidDetails.mockReset();
  });

  afterAll(async () => {
    await prisma.pushSubscription.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();

    for (const [key, value] of [
      ['NEXT_PUBLIC_VAPID_PUBLIC_KEY', savedEnv.publicKey],
      ['VAPID_PRIVATE_KEY', savedEnv.privateKey],
      ['VAPID_SUBJECT', savedEnv.subject],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('sends to each registration and prunes endpoints the push service reports gone', async () => {
    sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint === endpointB) {
        throw Object.assign(new Error('gone'), { statusCode: 410 });
      }
      return { statusCode: 201 };
    });

    const result = await push.sendPushToUsers([userId, userId], {
      title: 'New follower',
      body: 'Open their profile.',
      url: '/u/alice',
      tag: 'NEW_FOLLOWER:/u/alice',
    });

    expect(result).toEqual({ sent: 1, removed: 1, failed: 1 });
    expect(sendNotification).toHaveBeenCalledTimes(2);

    const rows = await prisma.pushSubscription.findMany({
      where: { userId },
      select: { endpoint: true },
    });
    expect(rows).toEqual([{ endpoint: endpointA }]);
  });

  it('is a no-op when VAPID keys are missing', async () => {
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    expect(push.isPushConfigured()).toBe(false);
    expect(
      await push.sendPushToUsers([userId], {
        title: 'x',
        url: '/notifications',
        tag: 'x',
      }),
    ).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public-key';
  });
});
