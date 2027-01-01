import { expect, test } from '@playwright/test';

const GAMES_QUERY = '/games?q=E2E+Game';

test.describe('games index', () => {
  test('loads 24 games and appends the next page on demand', async ({ page }) => {
    await page.goto(GAMES_QUERY);

    const cards = page.locator('#main a[aria-label^="View E2E Game "]');
    const counter = page
      .locator('#main [aria-live]')
      .filter({ hasText: /Showing/ });

    await expect(cards).toHaveCount(24);
    await expect(counter).toContainText('Showing 24 of 26 games');
    await expect(
      page.getByRole('button', { name: 'Load more games' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Load more games' }).click();

    await expect(cards).toHaveCount(26);
    await expect(counter).toContainText(
      "Showing 26 of 26 games — you've reached the end.",
    );
    await expect(
      page.getByRole('button', { name: 'Load more games' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'View E2E Game 26 platinums' }),
    ).toBeVisible();
    await expect(counter).toBeFocused();
    await expect(page).toHaveURL(/[?&]q=E2E\+Game&page=2$/);

    // Reloading the shared URL renders the same accumulated list server-side.
    await page.reload();
    await expect(cards).toHaveCount(26);
    await expect(counter).toContainText(
      "Showing 26 of 26 games — you've reached the end.",
    );
    await expect(
      page.getByRole('button', { name: 'Load more games' }),
    ).toHaveCount(0);
  });

  test('clamps an out-of-range page in the URL to the last loaded page', async ({
    page,
  }) => {
    await page.goto(`${GAMES_QUERY}&page=99`);

    const cards = page.locator('#main a[aria-label^="View E2E Game "]');
    await expect(cards).toHaveCount(26);
    await expect(
      page.locator('#main [aria-live]').filter({ hasText: /Showing/ }),
    ).toContainText("Showing 26 of 26 games — you've reached the end.");
  });

  test('resets the accumulated list when the search changes', async ({
    page,
  }) => {
    await page.goto(GAMES_QUERY);

    const cards = page.locator('#main a[aria-label^="View E2E Game "]');
    const counter = page
      .locator('#main [aria-live]')
      .filter({ hasText: /Showing/ });

    await page.getByRole('button', { name: 'Load more games' }).click();
    await expect(cards).toHaveCount(26);

    await page.locator('#games-q').fill('E2E Game 25');

    await expect(cards).toHaveCount(1);
    await expect(page).not.toHaveURL(/[?&]page=/);
    await expect(counter).toContainText(
      "Showing 1 of 1 game — you've reached the end.",
    );
    await expect(
      page.getByRole('link', { name: 'View E2E Game 25 platinums' }),
    ).toBeVisible();
  });

  test('keeps the list and shows a toast when the next page fails', async ({
    page,
  }) => {
    await page.goto(GAMES_QUERY);

    const cards = page.locator('#main a[aria-label^="View E2E Game "]');
    const counter = page
      .locator('#main [aria-live]')
      .filter({ hasText: /Showing/ });
    const loadMore = page.getByRole('button', { name: 'Load more games' });

    await expect(cards).toHaveCount(24);
    await expect(loadMore).toBeVisible();

    let failAction = true;
    await page.route('**/games**', async (route) => {
      if (failAction && route.request().method() === 'POST') {
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    // The click can land before React hydrates the button (SSR paints it
    // first), in which case nothing happens at all. Retry until the toast
    // proves the handler ran.
    const failureToast = page.getByText('Could not load more games', {
      exact: true,
    });
    await expect(async () => {
      await loadMore.click();
      await expect(failureToast).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 10_000 });
    await expect(cards).toHaveCount(24);
    await expect(counter).toContainText('Showing 24 of 26 games');
    await expect(loadMore).toBeVisible();
    await expect(loadMore).toBeEnabled();
    await expect(loadMore).toHaveText('Load more games');

    // The loading state was reset, so retrying succeeds once the outage ends.
    failAction = false;
    await loadMore.click();

    await expect(cards).toHaveCount(26);
    await expect(counter).toContainText(
      "Showing 26 of 26 games — you've reached the end.",
    );
  });
});
