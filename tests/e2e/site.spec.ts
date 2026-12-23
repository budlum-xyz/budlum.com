import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { NEEDS, newer } from '../../src/garden/release';

const pageTitle = 'Build with Budlum';

test('the landing page loads its original artwork and brand identity', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  await expect(page).toHaveTitle('Budlum · Consensus of consensuses');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Consensus of consensuses');
  await expect(page.getByRole('link', { name: 'Docs', exact: true })).toBeVisible();
  // Garden is a word in the corner of this page and nothing else on it.
  await expect(page.getByRole('link', { name: 'Open Garden', exact: true })).toHaveText('Garden');
  await expect(page.locator('a[href="/garden/"]')).toHaveCount(1);
  await expect(page.locator('main ~ section, .drawing')).toHaveCount(0);
  await expect(page.locator('footer')).toContainText('budlum.com');
  await expect.poll(() => page.locator('img').evaluateAll((images) => images.every((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('navigation opens, closes with Escape, and reaches documentation', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeFocused();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Documentation' }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(pageTitle);
  await expect(page.getByRole('link', { name: 'Docs', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('the word in the corner opens the usable Garden application', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('link', { name: 'Open Garden', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Grow and cultivate. Explore Budlum documentation.' })).toHaveAttribute('href', '/docs/#start');
  await page.getByRole('link', { name: 'Open Garden', exact: true }).click();
  await expect(page).toHaveURL(/\/garden\/$/);
  // A first visit says what Garden is, how it begins, and where the app is, if there is one to have.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Garden');
  await expect(page.getByRole('region', { name: 'How it begins' }).getByRole('listitem')).toHaveCount(3);
  const release = await (await page.request.get(new URL('release.json', page.url()).href)).json() as { published: boolean; version?: string; file?: string };
  // A computer shows the code for a phone first, and the file beside it: one this page can talk to.
  if (release.published && !newer(NEEDS, release.version ?? '')) await expect(page.getByRole('link', { name: /^Download the (app|APK here)$/ }).first()).toHaveAttribute('href', `/garden/${release.file}`);
  else await expect(page.getByText(release.published ? 'The new version will be here shortly.' : 'The app is not published yet.').first()).toBeVisible();
});

test('public pages contain product resources rather than internal status or deployment notes', async ({ page }) => {
  const apiRequests: string[] = [];
  page.on('request', (request) => { if (new URL(request.url()).pathname.includes('/api/')) apiRequests.push(request.url()); });
  for (const route of ['./', 'docs/']) {
    await page.goto(route);
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/Garden unavailable|No live result|No mainnet launch|sandbox|Vercel|Docker|local lab/i);
    await expect(page.getByRole('link', { name: 'Open Garden', exact: true })).toBeVisible();
    await expect(page.locator('a[href*="/verification"], a[href*="/server"]')).toHaveCount(0);
  }
  expect(apiRequests).toEqual([]);
  await expect(page.locator('.resource-card')).toHaveCount(6);
  for (const card of await page.locator('.resource-card').all()) {
    await expect(card).toHaveAttribute('href', /^https:\/\/github\.com\/budlum-xyz\/budlum/);
    await expect(card).toHaveAttribute('rel', /noopener/);
  }
});

test('unknown and retired internal routes return the product not-found page', async ({ page }) => {
  for (const route of ['not-a-page', 'garden/retired-lab', 'verification/RESULTS.md', 'api/health']) {
    const response = await page.goto(route);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle('Page not found · Budlum');
    await expect(page.getByRole('link', { name: 'Return home' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Return home' }).click();
  await expect(page).toHaveTitle('Budlum · Consensus of consensuses');
});

test('keyboard skip navigation and automatic accessibility checks work', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  for (const route of ['./', 'docs/', 'not-a-page']) {
    await page.goto(route);
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(result.violations).toEqual([]);
  }
});

test('phone and tablet layouts have no horizontal overflow', async ({ page }) => {
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['./', 'docs/']) {
      await page.goto(route);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
      await page.locator('main').click({ position: { x: 2, y: 2 } });
      await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
    }
  }
});

/** Where an element stands, in cells of the grid behind it. */
async function cells(page: import('@playwright/test').Page, selector: string) {
  return page.locator(selector).evaluate((element) => {
    const width = document.documentElement.clientWidth; const compact = matchMedia('(max-width: 600px)').matches;
    const cell = width * (compact ? 1.9 : 1) / 64; const from = compact ? -0.45 * width : 0; const box = element.getBoundingClientRect();
    return { cell, edges: [(box.left - from) / cell, (box.top + scrollY) / cell, (box.right - from) / cell, (box.bottom + scrollY) / cell] };
  });
}

test('the boxes, the flower and its menu fill whole cells of the grid at every width', async ({ page }) => {
  for (const width of [320, 360, 390, 430, 520, 600, 640, 768, 899, 900, 1024, 1199, 1200, 1366, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('./');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    let last = 0;
    for (const selector of ['.garden-launch', '.docs-link', '.flower-button', '.cell-panel']) {
      const { cell, edges } = await cells(page, selector);
      for (const edge of edges) expect(Math.abs(edge - Math.round(edge)) * cell, `${selector} at ${width}`).toBeLessThan(0.1);
      // They stand side by side, each beginning where the one before it ends.
      if (selector !== '.cell-panel') { if (last) expect(Math.round(edges[0])).toBe(last); last = Math.round(edges[2]); }
      else expect(Math.round(edges[2])).toBe(last);
    }
    for (const text of ['.garden-launch > span', '.docs-link > span']) expect(await page.locator(text).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.querySelector('.brand-wordmark')!.getBoundingClientRect().right < document.querySelector('.garden-launch')!.getBoundingClientRect().left)).toBe(true);
  }
});

test('the flower rests as a plus and stands as an X while its menu is open', async ({ page }) => {
  await page.goto('./');
  const angle = () => page.locator('.flower g').evaluate((element) => { const m = new DOMMatrix(getComputedStyle(element).transform); return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI); });
  expect(await angle()).toBe(45);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect.poll(angle).toBe(0);
  await page.getByRole('button', { name: 'Close navigation' }).click();
  await expect.poll(angle).toBe(45);
});

test('the logo stays on the screen while the page moves', async ({ page }) => {
  for (const route of ['./', 'docs/']) {
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.goto(route);
    const before = await page.locator('.brand-wordmark').boundingBox();
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(page.locator('.brand-fixed')).toHaveClass(/is-moved/);
    const after = await page.locator('.brand-wordmark').boundingBox();
    expect(after).toEqual(before);
    await expect(page.locator('.brand-wordmark')).toBeInViewport();
  }
});

test('metadata and hydration remain correct on direct page loads', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && /hydration|did not match|Minified React/i.test(message.text())) errors.push(message.text()); });
  for (const [route, canonical] of [['./', 'https://budlum.com/'], ['docs/', 'https://budlum.com/docs/']]) {
    await page.goto(route);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
    await page.getByRole('button', { name: 'Open navigation' }).click();
  }
  expect(errors).toEqual([]);
});

test('the site remains readable and navigable without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Consensus of consensuses');
    await page.getByRole('link', { name: 'Docs', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(pageTitle);
    await expect(page.locator('.resource-card')).toHaveCount(6);
  } finally { await context.close(); }
});
