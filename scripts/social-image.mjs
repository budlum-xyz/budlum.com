/**
 * The picture that stands beside a link to the site: its own first page, at the
 * size such a picture has, without what can be pressed. It is taken from the
 * page as it is built:
 *
 *   npm run build && npm run preview &
 *   npm run social:image
 */
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const site = process.env.WEBSITE_URL ?? 'http://127.0.0.1:8787/';
const place = fileURLToPath(new URL('../public/assets/budlum-com-social.jpg', import.meta.url));
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await page.goto(site); await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '.top-key, .top-garden, .top-docs, .top-flower, .skip-link { visibility: hidden; }' });
  // Without what is hidden its cubes are back.
  await page.locator('.top-key, .top-garden, .top-docs, .top-flower').evaluateAll((all) => all.forEach((one) => one.removeAttribute('data-hole')));
  await page.locator('.hero-picture.is-art').evaluate((picture) => picture.decode()); await page.waitForTimeout(600);
  // Messengers leave out a picture that is too heavy, and its grain is heavy without loss.
  await page.screenshot({ path: place, type: 'jpeg', quality: 84 });
  console.log('The first page is the picture beside its links.');
} finally { await browser.close(); }
