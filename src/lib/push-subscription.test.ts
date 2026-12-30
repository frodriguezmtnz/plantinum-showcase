import { describe, expect, it } from 'vitest';
import {
  PUSH_ENDPOINT_MAX_LENGTH,
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
} from '@/lib/push-subscription';

const valid = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

describe('pushSubscriptionSchema', () => {
  it('accepts a standard browser subscription', () => {
    expect(pushSubscriptionSchema.safeParse(valid).success).toBe(true);
  });

  it('ignores extra browser fields like expirationTime', () => {
    const parsed = pushSubscriptionSchema.safeParse({
      ...valid,
      expirationTime: null,
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects non-HTTPS and malformed endpoints', () => {
    expect(
      pushSubscriptionSchema.safeParse({ ...valid, endpoint: 'http://example.com/push' }).success,
    ).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({ ...valid, endpoint: 'not a url' }).success,
    ).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({
        ...valid,
        endpoint: `https://example.com/${'a'.repeat(PUSH_ENDPOINT_MAX_LENGTH)}`,
      }).success,
    ).toBe(false);
  });

  it('requires both encryption keys', () => {
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: valid.endpoint,
        keys: { p256dh: valid.keys.p256dh },
      }).success,
    ).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: valid.endpoint,
        keys: { p256dh: '', auth: valid.keys.auth },
      }).success,
    ).toBe(false);
  });
});

describe('pushUnsubscribeSchema', () => {
  it('only needs an HTTPS endpoint', () => {
    expect(pushUnsubscribeSchema.safeParse({ endpoint: valid.endpoint }).success).toBe(true);
    expect(pushUnsubscribeSchema.safeParse({ endpoint: 'ftp://x' }).success).toBe(false);
  });
});
