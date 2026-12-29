// Renders scripts/og-image/og-image.html to public/og-image.png (1200x630),
// the card social networks show when codeshare.in is shared.
//
//   node scripts/build-og-image.mjs
//
// Uses Playwright's Chromium (your installed Chrome locally, like the browser
// tests) and needs a network connection for the site's Google Fonts.
import { chromium } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = path.join(root, 'scripts/og-image/og-image.html');
const output = path.join(root, 'public/og-image.png');

const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(source).href, { waitUntil: 'networkidle' });
  // Fonts use display=block; wait until every face is ready so nothing
  // renders in a fallback font.
  await page.evaluate(() => document.fonts.ready);
  const missing = await page.evaluate(() =>
    ['800 20px Unbounded', '400 20px "IBM Plex Sans"', '500 20px "IBM Plex Mono"'].filter((f) => !document.fonts.check(f)),
  );
  if (missing.length) throw new Error(`Fonts did not load: ${missing.join(', ')}`);
  await page.screenshot({ path: output, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log(`Wrote ${path.relative(root, output)}`);
} finally {
  await browser.close();
}
