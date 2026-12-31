'use client';

import { isIosDevice, isStandaloneMode } from '@/lib/pwa-client';

/**
 * Client-side Web Push helpers. Safe to import from client components: no
 * server modules and no build-time secrets (only the public VAPID key).
 */

export type PushSubscribeResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'denied' | 'dismissed' | 'server' | 'subscription' };

export function getVapidPublicKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  return key || null;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** iOS only allows Web Push from an installed (Home Screen) PWA. */
export function pushNeedsInstall(): boolean {
  return isIosDevice() && !isStandaloneMode();
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index);
  }
  return output;
}

export function toServerPayload(
  subscription: PushSubscription,
): { endpoint: string; keys: { p256dh: string; auth: string } } | null {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) return null;
  return { endpoint: json.endpoint, keys: { p256dh, auth } };
}

async function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return existing;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

export async function getActivePushSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

export async function subscribeToPush(
  vapidKey: string,
): Promise<PushSubscribeResult> {
  if (!isPushSupported()) return { ok: false, reason: 'unsupported' };
  if (!('Notification' in window)) return { ok: false, reason: 'unsupported' };

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      reason: permission === 'denied' ? 'denied' : 'dismissed',
    };
  }

  const registration = await getRegistration();
  if (!registration) return { ok: false, reason: 'unsupported' };

  let subscription: PushSubscription | null = null;
  let created = false;
  try {
    const existing = await registration.pushManager.getSubscription();
    if (existing) {
      subscription = existing;
    } else {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      created = true;
    }
  } catch {
    return { ok: false, reason: 'subscription' };
  }

  const payload = toServerPayload(subscription);
  if (!payload) {
    if (created) await subscription.unsubscribe().catch(() => undefined);
    return { ok: false, reason: 'subscription' };
  }

  try {
    const response = await fetch('/api/push/subscription', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      if (created) await subscription.unsubscribe().catch(() => undefined);
      return { ok: false, reason: 'server' };
    }
  } catch {
    if (created) await subscription.unsubscribe().catch(() => undefined);
    return { ok: false, reason: 'server' };
  }

  return { ok: true };
}

export async function unsubscribeFromPush(): Promise<boolean> {
  const subscription = await getActivePushSubscription();
  if (!subscription) return true;

  let serverOk = true;
  try {
    const response = await fetch('/api/push/subscription', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    serverOk = response.ok;
  } catch {
    serverOk = false;
  }

  await subscription.unsubscribe().catch(() => undefined);
  return serverOk;
}
