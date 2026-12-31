import { expect, test, type Page } from '@playwright/test';
import { STORAGE_STATE } from './storage-state';

// The service worker only registers in production builds; CI serves `next start`.
const runsProductionBuild = Boolean(
  process.env.CI || process.env.E2E_SERVER_COMMAND?.includes('start'),
);
const hasCredentials = Boolean(process.env.E2E_EMAIL && process.env.E2E_PASSWORD);

async function waitForActiveWorker(page: Page) {
  await page.waitForFunction(
    async () => {
      const registration = await navigator.serviceWorker.getRegistration('/');
      return Boolean(registration?.active);
    },
    undefined,
    { timeout: 15_000 },
  );
  await page.waitForFunction(
    async () => {
      const registration = await navigator.serviceWorker.getRegistration('/');
      if (
        !registration?.active ||
        registration.active.state !== 'activated' ||
        !navigator.serviceWorker.controller
      ) {
        return false;
      }
      const keys = await caches.keys();
      return keys.includes('plat-static-v2');
    },
    undefined,
    { timeout: 15_000 },
  );
  // Let clients.claim() settle so the next navigation is never aborted by it.
  await page.waitForTimeout(1000);
}

test.describe('PWA shell', () => {
  test('serves a valid manifest, icons, offline page and a revalidating worker', async ({
    request,
  }) => {
    const manifestResponse = await request.get('/manifest.json');
    expect(manifestResponse.ok()).toBe(true);
    const manifest = await manifestResponse.json();

    expect(manifest.name).toBe('MyPlatinumShowcase');
    expect(manifest.short_name).toBe('MyPlatinumShowcase');
    expect(manifest.id).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable')).toBe(true);
    expect(Array.isArray(manifest.shortcuts)).toBe(true);
    expect(manifest.shortcuts.length).toBeGreaterThan(0);

    for (const icon of manifest.icons as { src: string }[]) {
      const response = await request.get(icon.src);
      expect(response.ok()).toBe(true);
      expect(response.headers()['content-type']).toContain('image/png');
    }

    for (const shot of manifest.screenshots as { src: string }[]) {
      const response = await request.get(shot.src);
      expect(response.ok()).toBe(true);
      expect(response.headers()['content-type']).toContain('image/jpeg');
    }

    const offline = await request.get('/offline.html');
    expect(offline.ok()).toBe(true);
    expect(await offline.text()).toContain("You're offline");

    const worker = await request.get('/sw.js');
    expect(worker.ok()).toBe(true);
    expect(worker.headers()['cache-control']).toContain('no-cache');
    expect(worker.headers()['service-worker-allowed']).toBe('/');

    // Anonymous read-only pages are marked as cacheable offline copies;
    // private paths never carry the marker.
    const home = await request.get('/');
    expect(home.headers()['x-pwa-page']).toBe('public');
    const explore = await request.get('/explore');
    expect(explore.headers()['x-pwa-page']).toBe('public');
    const notifications = await request.get('/notifications', { maxRedirects: 0 });
    expect(notifications.headers()['x-pwa-page']).toBeUndefined();
  });

  test('renders the boot curtain only for the installed app', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.headers()['x-pwa-page']).toBe('public');
    const html = await response!.text();
    expect(html).toContain('apple-mobile-web-app-title');
    expect(html).toContain('MyPlatinumShowcase');

    // The curtain ships in the HTML but CSS keeps it out of normal browser
    // tabs (`display-mode: standalone` controls it).
    await expect(page.locator('.app-boot')).toHaveCount(1);
    const display = await page
      .locator('.app-boot')
      .evaluate((element) => getComputedStyle(element).display);
    expect(display).toBe('none');
    // The loading shells carry the animated brand mark.
    await expect(page.locator('.loading-mark').first()).toBeAttached();
  });

  test.describe('service worker', () => {
    test.skip(
      !runsProductionBuild,
      'service worker registers only on a production build (CI runs next start)',
    );

    test('registers, precaches the shell and falls back to the offline page', async ({
      page,
      context,
    }) => {
      await page.goto('/');
      await waitForActiveWorker(page);

      const precached = await page.evaluate(async () => {
        const cache = await caches.open('plat-static-v2');
        const keys = await cache.keys();
        return keys.map((request) => new URL(request.url).pathname);
      });
      expect(precached).toContain('/offline.html');
      expect(precached).toContain('/manifest.json');
      expect(precached).toContain('/icons/icon-maskable-512.png');

      // A private route is never cached, so offline it lands on the fallback.
      await context.setOffline(true);
      await page.goto('/notifications').catch(() => undefined);
      await expect(
        page.getByRole('heading', { name: "You're offline" }),
      ).toBeVisible();
      await context.setOffline(false);
    });

    test('keeps anonymous public pages for offline reading', async ({
      page,
      context,
    }) => {
      await page.goto('/');
      await waitForActiveWorker(page);

      const response = await page.goto('/explore');
      expect(response?.headers()['x-pwa-page']).toBe('public');

      const cachedPages = await page.evaluate(async () => {
        const cache = await caches.open('plat-pages-v2');
        return (await cache.keys()).map((request) => new URL(request.url).pathname);
      });
      expect(cachedPages).toContain('/explore');

      await context.setOffline(true);
      await page.goto('/explore').catch(() => undefined);
      await expect(
        page.getByRole('heading', { name: "You're offline" }),
      ).toHaveCount(0);
      // The saved Explore document is rendered instead of the fallback page.
      await expect(page.getByRole('link', { name: 'Explore' }).first()).toBeVisible();
      await context.setOffline(false);
    });
  });
});

test.describe('app badge', () => {
  test.skip(!hasCredentials, 'Set E2E_EMAIL and E2E_PASSWORD to run these specs');
  test.use({ storageState: STORAGE_STATE });

  test('mirrors the unread count on the app icon and never marks signed-in HTML', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const calls: (number | null)[] = [];
      Object.defineProperty(window, '__badgeCalls', { value: calls, configurable: true });
      Object.defineProperty(navigator, 'setAppBadge', {
        configurable: true,
        value: async (count?: number) => {
          calls.push(typeof count === 'number' ? count : 0);
        },
      });
      Object.defineProperty(navigator, 'clearAppBadge', {
        configurable: true,
        value: async () => {
          calls.push(null);
        },
      });
    });

    const response = await page.goto('/');
    // Signed-in HTML must never be advertised as an offline-cacheable page.
    expect(response?.headers()['x-pwa-page']).toBeUndefined();

    await page.waitForFunction(
      () =>
        (window as unknown as { __badgeCalls: (number | null)[] }).__badgeCalls
          .length > 0,
      undefined,
      { timeout: 15_000 },
    );
  });
});
