import { expect, test } from '@playwright/test';

// The service worker only registers in production builds; CI serves `next start`.
const runsProductionBuild = Boolean(
  process.env.CI || process.env.E2E_SERVER_COMMAND?.includes('start'),
);

test.describe('PWA shell', () => {
  test('serves a valid manifest, icons, offline page and a revalidating worker', async ({
    request,
  }) => {
    const manifestResponse = await request.get('/manifest.json');
    expect(manifestResponse.ok()).toBe(true);
    const manifest = await manifestResponse.json();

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
      await page.waitForFunction(
        async () => {
          const registration = await navigator.serviceWorker.getRegistration('/');
          return Boolean(registration?.active);
        },
        undefined,
        { timeout: 15_000 },
      );
      await page.waitForFunction(
        () => Boolean(navigator.serviceWorker.controller),
        undefined,
        { timeout: 15_000 },
      );

      const precached = await page.evaluate(async () => {
        const cache = await caches.open('plat-static-v1');
        const keys = await cache.keys();
        return keys.map((request) => new URL(request.url).pathname);
      });
      expect(precached).toContain('/offline.html');
      expect(precached).toContain('/manifest.json');
      expect(precached).toContain('/icons/icon-maskable-512.png');

      await context.setOffline(true);
      await page.goto('/explore').catch(() => undefined);
      await expect(
        page.getByRole('heading', { name: "You're offline" }),
      ).toBeVisible();
      await context.setOffline(false);
    });
  });
});
