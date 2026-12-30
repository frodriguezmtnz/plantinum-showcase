/*
 * Platinum Showcase service worker.
 *
 * Hand-written on purpose: no build plugin, no dependency on the bundler.
 * Goals: precache the app shell, serve an offline fallback for navigations,
 * cache static assets and public media, and receive Web Push notifications.
 *
 * Cache rules that keep it safe:
 * - The Cache API is shared across accounts on the same device, so ONLY
 *   responses that are explicitly cacheable (`Cache-Control: public`) are
 *   stored. Private images (`private, no-store`) never enter the cache.
 * - HTML navigations are never cached (Next.js HTML embeds a per-request CSP
 *   nonce and session data). Network-first, fallback to `/offline.html`.
 * - Non-GET requests (Server Actions) and API/auth traffic are untouched.
 */

const VERSION = 'v1';
const STATIC_CACHE = `plat-static-${VERSION}`;
const IMAGE_CACHE = `plat-images-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const NAVIGATION_TIMEOUT_MS = 4000;
const MAX_IMAGES = 150;

const PRECACHE = [
  '/manifest.json',
  OFFLINE_URL,
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith('plat-') &&
                key !== STATIC_CACHE &&
                key !== IMAGE_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheablePublic(response) {
  if (!response || !response.ok || response.type !== 'basic') return false;
  const cacheControl = response.headers.get('cache-control') || '';
  return /(?:^|,)\s*public\b/i.test(cacheControl);
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return Response.error();
  }
}

async function pruneImageCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_IMAGES) return;
  const excess = keys.length - MAX_IMAGES;
  await Promise.all(
    keys.slice(0, excess).map((key) => cache.delete(key)),
  );
}

async function cachePublicImage(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (isCacheablePublic(response)) {
      await cache.put(request, response.clone());
      await pruneImageCache(cache);
    }
    return response;
  } catch {
    return Response.error();
  }
}

function fetchWithTimeout(request) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('navigation timed out')),
      NAVIGATION_TIMEOUT_MS,
    );
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function handleNavigation(request) {
  try {
    return await fetchWithTimeout(request);
  } catch {
    const cache = await caches.open(STATIC_CACHE);
    const offline = await cache.match(OFFLINE_URL);
    if (offline) return offline;
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // React Server Component payloads and auth traffic stay network-only.
  if (request.headers.get('RSC') === '1' || url.searchParams.has('_rsc')) {
    return;
  }
  if (url.pathname.startsWith('/api/auth/')) return;
  if (url.pathname.startsWith('/api/push/')) return;

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/assets/')
  ) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  if (
    url.pathname.startsWith('/api/images/') ||
    url.pathname.startsWith('/api/avatars/') ||
    url.pathname.startsWith('/api/generated-avatars/')
  ) {
    if (request.headers.has('range')) return;
    event.respondWith(cachePublicImage(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Platinum Showcase';
  const options = {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-maskable-192.png',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    data: { url: data.url || '/notifications' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || '/';
  const target = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clients) {
        if (client.url === target && 'focus' in client) {
          return client.focus();
        }
      }
      for (const client of clients) {
        if (new URL(client.url).origin === self.location.origin) {
          if ('navigate' in client) {
            try {
              await client.navigate(target);
            } catch {
              /* fall through to focus */
            }
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});

// Best-effort renewal: if the browser rotates the push subscription, re-register
// it while the session cookie is still valid. If this fails (signed out), the
// client repairs it on the next visit.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      const applicationServerKey =
        old && old.options ? old.options.applicationServerKey : null;
      if (!applicationServerKey) return;
      const subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
      await fetch('/api/push/subscription', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
      });
    })().catch(() => undefined),
  );
});
