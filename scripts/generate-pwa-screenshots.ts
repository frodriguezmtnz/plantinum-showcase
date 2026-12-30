/**
 * Captures the manifest `screenshots` entries (home + explore, narrow + wide)
 * from a running server (production build recommended: `pnpm build` then
 * `pnpm start`). Re-run after visible redesigns so the install sheet stays
 * current.
 *
 *   pnpm screenshots:pwa
 *   PWA_SCREENSHOTS_BASE_URL=https://myplatinumshowcase.com pnpm screenshots:pwa
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = (
  process.env.PWA_SCREENSHOTS_BASE_URL ?? 'http://localhost:9002'
).replace(/\/+$/, '');

const SHOTS = [
  { path: '/', file: 'home-wide.jpg', width: 1280, height: 720 },
  { path: '/', file: 'home-narrow.jpg', width: 750, height: 1334 },
  { path: '/explore', file: 'explore-narrow.jpg', width: 750, height: 1334 },
];

async function main() {
  mkdirSync('public/screenshots', { recursive: true });
  const browser = await chromium.launch({
    channel: process.env.PW_CHANNEL || 'msedge',
    headless: true,
  });

  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
    });
    const page = await context.newPage();
    await page.goto(base + shot.path, { waitUntil: 'networkidle' });
    // Let the GSAP boot/entrance animations settle before the capture.
    await page.waitForTimeout(2500);
    await page.screenshot({
      path: `public/screenshots/${shot.file}`,
      type: 'jpeg',
      quality: 82,
      fullPage: false,
    });
    console.log(`saved public/screenshots/${shot.file} (${shot.width}x${shot.height})`);
    await context.close();
  }

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
