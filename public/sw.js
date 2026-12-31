/*
 * Platinum Showcase service worker.
 *
 * Hand-written on purpose: no build plugin, no dependency on the bundler.
 * Goals: precache the app shell, serve an offline fallback and saved public
 * pages for navigations, cache static assets and public media, prompt the user
 * when an update is waiting, and receive Web Push notifications.
 *
 * Cache rules that keep it safe:
 * - The Cache API is shared across accounts on the same device, so ONLY
 *   responses that are explicitly cacheable are stored: media needs
 *   `Cache-Control: public`, and navigations need the server's `X-PWA-Page:
 *   public` marker (only issued for anonymous visitors on read-only pages).
 *   Private images (`private, no-store`) and signed-in HTML never enter caches.
 * - HTML navigations are network-first; cache is only an offline fallback.
 * - Non-GET requests (Server Actions) and API/auth traffic are untouched.
 */

const VERSION = 'v2';
const STATIC_CACHE = `plat-static-${VERSION}`;
const IMAGE_CACHE = `plat-images-${VERSION}`;
const PAGES_CACHE = `plat-pages-${VERSION}`;
const OFFLINE_URL = '/offline.html';
const NAVIGATION_TIMEOUT_MS = 4000;
const MAX_IMAGES = 150;
const MAX_PAGES = 20;

const PRECACHE = [
  '/manifest.json',
  OFFLINE_URL,
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
];

// A new worker waits until the page asks for it (SKIP_WAITING), so the user
// gets a "new version ready" banner instead of a silent swap mid-session.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE)),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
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
                key !== IMAGE_CACHE &&
                key !== PAGES_CACHE,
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

function isCacheablePublicPage(response) {
  if (!response || !response.ok || response.redirected) return false;
  if (response.headers.get('x-pwa-page') !== 'public') return false;
  const contentType = response.headers.get('content-type') || '';
  return contentType.includes('text/html');
}

async function pruneCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  await Promise.all(
    keys.slice(0, keys.length - maxEntries).map((key) => cache.delete(key)),
  );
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

async function cachePublicImage(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (isCacheablePublic(response)) {
      await cache.put(request, response.clone());
      await pruneCache(cache, MAX_IMAGES);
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
  const cache = await caches.open(PAGES_CACHE);
  try {
    const response = await fetchWithTimeout(request);
    if (isCacheablePublicPage(response)) {
      await cache.put(request.url, response.clone());
      await pruneCache(cache, MAX_PAGES);
    }
    return response;
  } catch {
    // Offline: prefer the saved anonymous copy of this public page, then the
    // generic offline fallback.
    const cached = await cache.match(request.url, { ignoreVary: true });
    if (cached) return cached;
    const staticCache = await caches.open(STATIC_CACHE);
    const offline = await staticCache.match(OFFLINE_URL);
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

  const title = data.title || 'MyPlatinumShowcase';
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
