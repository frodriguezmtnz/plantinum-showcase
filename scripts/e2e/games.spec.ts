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
    await expect(counter).toContainText(
      "Showing 1 of 1 games — you've reached the end.",
    );
    await expect(
      page.getByRole('link', { name: 'View E2E Game 25 platinums' }),
    ).toBeVisible();
  });
});
