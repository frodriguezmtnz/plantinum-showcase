import { describe, expect, it } from 'vitest';
import { toServerPayload, urlBase64ToUint8Array } from '@/lib/push-client';

describe('urlBase64ToUint8Array', () => {
  it('decodes URL-safe base64 with and without padding', () => {
    // "hello" in base64url is "aGVsbG8" (no padding).
    const bytes = urlBase64ToUint8Array('aGVsbG8');
    expect(Array.from(bytes)).toEqual(Array.from(new TextEncoder().encode('hello')));

    const padded = urlBase64ToUint8Array('aGVsbG8=');
    expect(Array.from(padded)).toEqual(Array.from(bytes));
  });

  it('maps - and _ like + and /', () => {
    // bytes [0xfb, 0xff] => "+/8" in base64 => "-_8" in base64url.
    const bytes = urlBase64ToUint8Array('-_8');
    expect(Array.from(bytes)).toEqual([0xfb, 0xff]);
  });
});

describe('toServerPayload', () => {
  it('extracts endpoint and keys from a browser subscription', () => {
    const subscription = {
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        expirationTime: null,
        keys: { p256dh: 'pkey', auth: 'akey' },
      }),
    } as unknown as PushSubscription;

    expect(toServerPayload(subscription)).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: 'pkey', auth: 'akey' },
    });
  });

  it('returns null when the keys are missing', () => {
    const subscription = {
      toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc' }),
    } as unknown as PushSubscription;
    expect(toServerPayload(subscription)).toBeNull();
  });
});
