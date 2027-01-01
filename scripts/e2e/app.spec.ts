import { expect, test, type Page } from '@playwright/test';
import { STORAGE_STATE } from './storage-state';

const EMAIL = process.env.E2E_EMAIL;
const PASSWORD = process.env.E2E_PASSWORD;
const hasCredentials = Boolean(EMAIL && PASSWORD);
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:9002';

async function login(page: Page) {
  await page.goto('/login');
  await page.fill('#email', EMAIL!);
  await page.fill('#password', PASSWORD!);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL(baseURL + '/');
}

test.describe('public pages', () => {
  test('home CTA copy is centred in its column', async ({ page }) => {
    await page.goto('/');
    const heading = page.getByRole('heading', { name: /Your platinum belongs on this row/i });
    await heading.scrollIntoViewIfNeeded();
    const diff = await heading.evaluate((el) => {
      const parent = el.parentElement!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      return Math.round(text.x + text.width / 2 - (parent.x + parent.width / 2));
    });
    expect(Math.abs(diff)).toBeLessThan(6);
  });

  test('header idle links get a visible hover background in light mode', async ({ page }) => {
    await page.goto('/');
    const link = page.locator('header nav a', { hasText: 'Explore' }).first();
    const before = await link.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(before).toBe('rgba(0, 0, 0, 0)');
    await link.hover();
    await expect
      .poll(() => link.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toBe(before);
  });

  test('above-the-fold cards are preloaded, not lazy', async ({ page }) => {
    await page.goto('/');
    const firstImage = page.locator('#latest img').first();
    test.skip((await firstImage.count()) === 0, 'No gallery plates in this dataset');
    const preloads = await page.locator('link[rel="preload"][as="image"]').count();
    expect(preloads).toBeGreaterThanOrEqual(1);
    expect(await firstImage.getAttribute('loading')).not.toBe('lazy');
  });

  test('footer is a compact centred row with an animated hover', async ({ page }) => {
    await page.goto('/');
    const footer = page.locator('footer');
    await footer.scrollIntoViewIfNeeded();

    const layout = await footer.evaluate((el) => {
      const links = [...el.querySelectorAll<HTMLElement>('.footer-link')];
      const rows = new Set(links.map((a) => Math.round(a.getBoundingClientRect().top)));
      const first = links[0]!.getBoundingClientRect();
      const last = links[links.length - 1]!.getBoundingClientRect();
      return {
        rows: rows.size,
        centered: Math.abs((first.left + last.right) / 2 - window.innerWidth / 2) < 12,
        labels: el.querySelectorAll('.field-mark').length,
      };
    });
    expect(layout).toEqual({ rows: 1, centered: true, labels: 0 });

    const link = footer.locator('.footer-link').first();
    const colorBefore = await link.evaluate((el) => getComputedStyle(el).color);
    const underlineBefore = await link.evaluate((el) => getComputedStyle(el, '::after').transform);
    await link.hover();
    await expect.poll(() => link.evaluate((el) => getComputedStyle(el).color)).not.toBe(colorBefore);
    expect(await link.evaluate((el) => getComputedStyle(el, '::after').transform)).not.toBe(underlineBefore);
  });

  test('Ko-fi tip jar is reachable from pricing and the footer', async ({ page }) => {
    await page.goto('/pricing');
    // Scope to the main content and take the first match: a transition/refresh
    // can briefly leave a second copy of the section in the DOM.
    const tipjar = page.locator('#main section.tipjar-panel').first();
    await expect(tipjar).toBeVisible();
    const pricingLink = tipjar.locator('a[href="https://ko-fi.com/myplatinumshowcase"]');
    await expect(pricingLink).toHaveCount(1);
    await expect(pricingLink).toHaveAttribute('target', '_blank');

    const footerLink = page.locator(
      'footer .footer-support a[href="https://ko-fi.com/myplatinumshowcase"]'
    );
    await expect(footerLink).toHaveCount(1);
    await expect(page.locator('footer .footer-support')).toContainText(
      /tip jar keeps the servers humming/i
    );
  });

  test('login page links to a working forgot-password page', async ({ page }) => {
    await page.goto('/login');
    await expect(
      page.getByRole('button', { name: 'Sign In', exact: true }),
    ).toBeVisible();

    const link = page.getByRole('link', { name: /forgot your password/i });
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send reset link' })).toBeVisible();
  });

  test('forgot password returns a generic confirmation', async ({ page }) => {
    await page.goto('/forgot-password');
    await page.fill('#email', process.env.E2E_EMAIL ?? 'e2e@platinum-showcase.test');
    await page.getByRole('button', { name: 'Send reset link' }).click();

    await expect(
      page.getByText(/if that email belongs to an account/i),
    ).toBeVisible({ timeout: 20_000 });
  });

  test('account utility routes render without site chrome', async ({ page }) => {
    for (const path of [
      '/forgot-password',
      '/reset-password',
      '/verify-email',
      '/confirm-email-change',
    ]) {
      await page.goto(path);
      await expect(page.locator('header')).toHaveCount(0);
      await expect(page.locator('footer')).toHaveCount(0);
    }

    await page.goto('/forgot-password');
    await expect(page.getByText('Locked out? Sorted.')).toBeVisible();
    await expect(page.getByText(/Your platinum trophy showcase/i)).toHaveCount(0);
  });

  test('registration rejects disposable email domains', async ({ page }) => {
    await page.goto('/register');

    const username = `e2e_disp_${Date.now().toString().slice(-8)}`;
    await page.fill('#username', username);
    await expect(page.getByText(new RegExp(`${username} is available`, 'i'))).toBeVisible({
      timeout: 20_000,
    });

    await page.fill('#email', `someone@mailinator.com`);
    await page.fill('#password', 'PwTest12345!Abc');
    await page.fill('#confirmPassword', 'PwTest12345!Abc');
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(
      page.getByText(/permanent email address/i),
    ).toBeVisible({ timeout: 20_000 });
  });

  test('spoiler cards hide the image until revealed', async ({ page }) => {
    await page.goto('/explore');
    const spoilers = page.locator('.platinum-card-spoiler');
    // The gallery can take a beat on a cold Turbopack compile.
    await expect(spoilers.first()).toBeVisible({ timeout: 20_000 });
    const count = await spoilers.count();
    test.skip(count === 0, 'No spoiler plates in this dataset');

    const handle = await spoilers.first().elementHandle();
    expect(handle).not.toBeNull();

    const hidden = await handle!.evaluate((el) => {
      const img = el.querySelector('img')!;
      return { src: img.getAttribute('src') ?? '', filter: getComputedStyle(img).filter };
    });
    if (hidden.src.includes('/api/images/')) {
      expect(hidden.src).toContain('fx=pixel');
    } else {
      expect(hidden.filter).toContain('blur');
    }

    const reveal = await handle!.$('button:has-text("Reveal screenshot")');
    expect(reveal).not.toBeNull();
    await reveal!.click();

    await expect
      .poll(() => handle!.evaluate((el) => el.className))
      .not.toContain('platinum-card-spoiler');

    const shown = await handle!.evaluate((el) => ({
      overlay: el.querySelectorAll('.spoiler-frost-strong').length,
      filter: getComputedStyle(el.querySelector('img')!).filter,
    }));
    expect(shown.overlay).toBe(0);
    expect(shown.filter).not.toContain('blur');
  });
});

test.describe('authenticated', () => {
  test.skip(!hasCredentials, 'Set E2E_EMAIL and E2E_PASSWORD to run these specs');
  test.use({ storageState: STORAGE_STATE });

  test.describe('logged out', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('sign-in does not loop on session refreshes', async ({ page }) => {
      let sessionRequests = 0;
      let rscRequests = 0;
      page.on('request', (req) => {
        if (req.url().includes('/api/auth/session')) sessionRequests += 1;
        if (req.url().includes('_rsc=')) rscRequests += 1;
      });

      await login(page);
      // Let the router's link prefetches finish, then watch for the loop: an
      // endless session refresh keeps firing requests forever, a healthy page
      // settles.
      await page.waitForTimeout(4000);
      const sessionsAfterSettle = sessionRequests;
      const rscAfterSettle = rscRequests;
      await page.waitForTimeout(3000);

      expect(sessionRequests - sessionsAfterSettle).toBeLessThan(3);
      expect(rscRequests - rscAfterSettle).toBeLessThan(3);
      await expect(page.locator('header button[aria-label^="Account menu"]')).toHaveCount(1);
    });
  });

  test('date picker shows one month/year label and arrows above the grid', async ({ page }) => {
    await page.goto('/upload');
    await page.locator('button:has-text("Pick a date")').first().click();

    const dialog = page.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();

    const labels = await dialog.locator('select + span[aria-hidden="true"]').allInnerTexts();
    expect(labels).toHaveLength(2);

    // While the calendar shows the current month the next arrow is disabled on
    // purpose: platinum dates in the future are not allowed, so the whole next
    // month is disabled. Navigate backwards to check the arrows flip the label.
    const next = dialog.locator('button[aria-label*="Next" i]').first();
    await expect(next).toHaveAttribute('aria-disabled', 'true');

    const prev = dialog.locator('button[aria-label*="Previous" i]').first();
    const prevBox = await prev.boundingBox();
    const gridBox = await dialog.locator('table').first().boundingBox();
    expect(prevBox).not.toBeNull();
    expect(gridBox).not.toBeNull();
    expect(prevBox!.y + prevBox!.height).toBeLessThanOrEqual(gridBox!.y + 2);

    let overlaps = 0;
    for (const cell of await dialog.locator('table button[data-day]').all()) {
      const b = await cell.boundingBox();
      if (
        b &&
        b.x < prevBox!.x + prevBox!.width &&
        b.x + b.width > prevBox!.x &&
        b.y < prevBox!.y + prevBox!.height &&
        b.y + b.height > prevBox!.y
      ) {
        overlaps += 1;
      }
    }
    expect(overlaps).toBe(0);

    const before = labels[0];
    await prev.click();
    await expect
      .poll(async () => (await dialog.locator('select + span[aria-hidden="true"]').allInnerTexts())[0])
      .not.toBe(before);
  });

  test('upload quota spells out used and remaining', async ({ page }) => {
    await page.goto('/upload');

    // The quota line is fetched client-side; wait until it (or the blocked
    // banner) settles before deciding which branch we are on.
    const quota = page.locator('p[aria-live="polite"]', { hasText: 'left this month' }).first();
    const blocked = page.getByText(/You've used all \d+ uploads this month\./);
    await expect(quota.or(blocked)).toBeVisible();
    test.skip((await blocked.count()) > 0, 'Quota exhausted for the E2E account');

    await expect(quota).toHaveText(/\d+ of \d+ used · \d+ uploads? left this month\.$/);

    const counts = (await quota.innerText())
      .match(/(\d+) of (\d+) used · (\d+)/)!
      .slice(1)
      .map(Number);
    expect(counts[0]! + counts[2]!).toBe(counts[1]!);
  });

  test('notification filters are linkable and keep the URL', async ({ page }) => {
    await page.goto('/notifications?filter=all');

    const filters = page.getByRole('navigation', { name: 'Notification filters' });
    await expect(filters).toBeVisible();
    await expect(filters.getByRole('link', { name: /^All/ })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await filters.getByRole('link', { name: /^Unread/ }).click();
    await expect(page).toHaveURL(/\/notifications\?filter=unread$/);
    await expect(
      filters.getByRole('link', { name: /^Unread/ }),
    ).toHaveAttribute('aria-current', 'page');
  });

  test('All stays reachable with unread notices and the row check marks one read', async ({
    page,
  }) => {
    await page.goto('/notifications');

    const filters = page.getByRole('navigation', { name: 'Notification filters' });
    await expect(filters.getByRole('link', { name: /^Unread/ })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await filters.getByRole('link', { name: /^All/ }).click();
    await expect(page).toHaveURL(/\/notifications\?filter=all$/);
    await expect(filters.getByRole('link', { name: /^All/ })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const row = page.locator('li', {
      hasText: 'E2E Follower started following you',
    });
    await expect(row.getByText('New', { exact: true })).toBeVisible();
    await row.getByRole('button', { name: 'Mark notification as read' }).click();

    await expect(row.getByText('New', { exact: true })).toBeHidden();
    await expect(filters.getByRole('link', { name: /^Unread/ })).toContainText('0');
  });

  test('notification bell refetches when the tab becomes visible', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(800);

    let posts = 0;
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().startsWith(baseURL)) posts += 1;
    });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => posts, { timeout: 5000 }).toBeGreaterThan(0);
  });

  test('session revalidates on focus and across tabs', async ({
    page,
    context,
  }) => {
    await page.clock.install();
    await page.goto('/');
    await page.waitForTimeout(1500);

    let focusPosts = 0;
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/api/auth/session')) {
        focusPosts += 1;
      }
    });

    await page.clock.fastForward(31_000);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => focusPosts, { timeout: 5000 }).toBeGreaterThan(0);

    const other = await context.newPage();
    await other.goto('/');
    await other.waitForTimeout(800);

    let tabPosts = 0;
    other.on('request', (req) => {
      if (req.method() === 'POST' && req.url().includes('/api/auth/session')) {
        tabPosts += 1;
      }
    });

    await page.evaluate(() => {
      const channel = new BroadcastChannel('platinum-showcase:session');
      channel.postMessage('refresh');
    });

    await expect.poll(() => tabPosts, { timeout: 5000 }).toBeGreaterThan(0);
    await other.close();
  });

  test('notification bell polls once a minute', async ({ page }) => {
    // Install the fake clock before the app boots so the interval can be
    // fast-forwarded instead of making the suite wait a real minute.
    await page.clock.install();
    await page.goto('/');
    await page.waitForTimeout(1500);

    let posts = 0;
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().startsWith(baseURL)) posts += 1;
    });
    await page.clock.fastForward(61_000);
    await expect.poll(() => posts, { timeout: 5000 }).toBeGreaterThan(0);
  });
});
