import { expect, test } from '@playwright/test';

// The design playgrounds are only reachable outside a production build; CI
// serves `next start`, where the gate must answer with a real 404.
const runsProductionBuild = Boolean(
  process.env.CI || process.env.E2E_SERVER_COMMAND?.includes('start'),
);

test.describe('HTTP status codes', () => {
  // Route-level `loading.tsx` boundaries wrap pages in Suspense. If one sits
  // above a page that calls notFound(), Next streams the skeleton with a 200
  // before the page resolves and the response becomes a soft 404.
  const missingRoutes = [
    '/u/no-such-hunter-http-status',
    '/platinum/no-such-plate-http-status',
    '/games/no-such-game-http-status',
    '/hall-of-fame/1999-01',
    '/u/e2e-runner/recap/1999',
  ];

  for (const path of missingRoutes) {
    test(`${path} returns a real 404`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    });
  }

  test('design previews return a real 404 in production', async ({ page }) => {
    test.skip(!runsProductionBuild, 'Design previews are enabled in dev');
    for (const path of ['/design/prism-gallery', '/design/trophy-hero']) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
    }
  });

  test('auth guards answer with a real redirect instead of a streamed 200', async ({
    request,
  }) => {
    for (const [path, callbackUrl] of [
      ['/upload', '/upload'],
      ['/admin/reports', '/admin/reports'],
    ] as const) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      const location = new URL(response.headers()['location']!, 'http://localhost');
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('callbackUrl')).toBe(callbackUrl);
    }
  });
});
