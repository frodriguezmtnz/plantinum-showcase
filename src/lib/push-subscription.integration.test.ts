import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('push-subscription.ts — Postgres integration', () => {
  let prisma: (typeof import('@/lib/prisma'))['prisma'];
  let subscriptions: typeof import('@/lib/push-subscription');

  const stamp = Date.now();
  const u = {
    alice: `it-push-${stamp}-alice`,
    bob: `it-push-${stamp}-bob`,
  };
  const endpoint = {
    alice: `https://push.example.test/${stamp}/alice-device`,
    shared: `https://push.example.test/${stamp}/shared-browser`,
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = (await import('@/lib/prisma')).prisma;
    subscriptions = await import('@/lib/push-subscription');

    await prisma.user.createMany({
      data: [
        { id: u.alice, email: `it-push-alice-${stamp}@test.local`, username: `it_push_alice_${stamp}` },
        { id: u.bob, email: `it-push-bob-${stamp}@test.local`, username: `it_push_bob_${stamp}` },
      ],
    });
  });

  afterAll(async () => {
    await prisma.pushSubscription.deleteMany({
      where: { userId: { in: [u.alice, u.bob] } },
    });
    await prisma.user.deleteMany({ where: { id: { in: [u.alice, u.bob] } } });
    await prisma.$disconnect();
  });

  it('stores a registration and refreshes its keys on the same endpoint', async () => {
    await subscriptions.savePushSubscription(
      u.alice,
      { endpoint: endpoint.alice, keys: { p256dh: 'first-key', auth: 'first-auth' } },
      'TestAgent/1.0',
    );

    await subscriptions.savePushSubscription(u.alice, {
      endpoint: endpoint.alice,
      keys: { p256dh: 'second-key', auth: 'second-auth' },
    });

    const rows = await prisma.pushSubscription.findMany({
      where: { endpoint: endpoint.alice },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: u.alice,
      p256dh: 'second-key',
      auth: 'second-auth',
    });
  });

  it('re-points a shared browser to the account that just signed in', async () => {
    await subscriptions.savePushSubscription(u.alice, {
      endpoint: endpoint.shared,
      keys: { p256dh: 'k', auth: 'a' },
    });
    await subscriptions.savePushSubscription(u.bob, {
      endpoint: endpoint.shared,
      keys: { p256dh: 'k2', auth: 'a2' },
    });

    const row = await prisma.pushSubscription.findUnique({
      where: { endpoint: endpoint.shared },
      select: { userId: true, p256dh: true },
    });
    expect(row).toEqual({ userId: u.bob, p256dh: 'k2' });
  });

  it('only lets the owner remove a registration', async () => {
    expect(await subscriptions.removePushSubscription(u.bob, endpoint.alice)).toBe(0);
    expect(
      await prisma.pushSubscription.count({ where: { endpoint: endpoint.alice } }),
    ).toBe(1);

    expect(await subscriptions.removePushSubscription(u.alice, endpoint.alice)).toBe(1);
    expect(
      await prisma.pushSubscription.count({ where: { endpoint: endpoint.alice } }),
    ).toBe(0);
  });

  it('cascades registrations when the account is deleted', async () => {
    const temp = `it-push-${stamp}-temp`;
    await prisma.user.create({
      data: { id: temp, email: `it-push-temp-${stamp}@test.local`, username: `it_push_temp_${stamp}` },
    });
    await subscriptions.savePushSubscription(temp, {
      endpoint: `https://push.example.test/${stamp}/temp-device`,
      keys: { p256dh: 'k', auth: 'a' },
    });

    await prisma.user.delete({ where: { id: temp } });
    expect(
      await prisma.pushSubscription.count({
        where: { endpoint: `https://push.example.test/${stamp}/temp-device` },
      }),
    ).toBe(0);
  });
});
