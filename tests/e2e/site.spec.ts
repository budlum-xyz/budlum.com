import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { NEEDS, newer } from '../../src/garden/release';

const pageTitle = 'Build with Budlum';
/** The word in the corner; the foot of the page has one of its own. */
const docs = (page: Page) => page.getByRole('banner').locator('.docs-link');

test('the landing page loads its original artwork and brand identity', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  await expect(page).toHaveTitle('Budlum · Consensus of consensuses');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Consensus of consensuses');
  await expect(docs(page)).toBeVisible();
  // Garden is a word in the corner of this page and nothing else on it.
  await expect(page.getByRole('link', { name: 'Open Garden', exact: true })).toHaveText('Garden');
  await expect(page.locator('a[href="/garden/"]')).toHaveCount(1);
  await expect(page.locator('main ~ section, .drawing')).toHaveCount(0);
  await expect(page.locator('footer')).toContainText('budlum.com');
  // The picture of this ground is there; the one of another ground is fetched when that is put on.
  await expect.poll(() => page.locator('img').evaluateAll((images) => images.filter((image) => image instanceof HTMLImageElement && image.offsetParent !== null).map((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))).toEqual([true]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('navigation opens, closes with Escape, and reaches documentation', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Open the menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open the menu' })).toBeFocused();
  await page.getByRole('button', { name: 'Open the menu' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Docs' }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(pageTitle);
  await expect(docs(page)).toHaveAttribute('aria-current', 'page');
});

test('the word in the corner opens the usable Garden application', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('link', { name: 'Open Garden', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Grow and cultivate. Explore Budlum documentation.' })).toHaveAttribute('href', '/docs/#start');
  await page.getByRole('link', { name: 'Open Garden', exact: true }).click();
  await expect(page).toHaveURL(/\/garden\/$/);
  // A first visit sees the garden, one sentence, and where the app is, if there is one to have.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Garden'); await expect(page.locator('.entry-garden canvas')).toBeVisible();
  await expect(page.getByText('A garden for you and your friends, kept on your own phones.')).toBeVisible(); await expect(page.locator('.know details')).not.toHaveAttribute('open', '');
  const release = await (await page.request.get(new URL('release.json', page.url()).href)).json() as { published: boolean; version?: string; file?: string };
  // A computer shows the code for a phone first, and the file beside it: one this page can talk to.
  if (release.published && !newer(NEEDS, release.version ?? '')) await expect(page.locator('a[download]').first()).toHaveAttribute('href', `/garden/${release.file}`);
  else await expect(page.getByText(release.published ? 'The new version is on its way.' : 'The app is not here yet.').first()).toBeVisible();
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
  await expect(page.locator('.ways-in a')).toHaveCount(6);
  for (const card of await page.locator('.ways-in a').all()) {
    await expect(card).toHaveAttribute('href', /^https:\/\/github\.com\/budlum-xyz\/budlum/);
    await expect(card).toHaveAttribute('rel', /noopener/);
  }
});

test('unknown and retired internal routes return the product not-found page', async ({ page }) => {
  for (const route of ['not-a-page', 'garden/retired-lab', 'verification/RESULTS.md', 'api/health']) {
    const response = await page.goto(route);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle('Page not found · Budlum');
    await expect(page.getByRole('main').getByRole('link', { name: 'Back to Budlum' })).toBeVisible();
  }
  await page.getByRole('main').getByRole('link', { name: 'Back to Budlum' }).click();
  await expect(page).toHaveTitle('Budlum · Consensus of consensuses');
});

test('keyboard skip navigation and automatic accessibility checks work', async ({ page }) => {
  test.slow();
  await page.goto('./');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  for (const look of ['dark', 'light', 'colored']) for (const route of ['./', 'docs/', 'not-a-page', 'garden/']) {
    await page.goto(`${route}?look=${look}`); await expect(page.locator('html')).toHaveAttribute('data-ground', look);
    const see = async (where: string) => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze(); expect(violations.map((one) => `${where}: ${one.id} ${one.nodes.map((node) => `${node.target.join(' ')} ${node.any[0]?.message ?? ''}`).join(', ')}`)).toEqual([]); };
    await see(`${route} on ${look}`); await page.getByRole('button', { name: 'Open the menu' }).click(); await see(`${route} on ${look}, its menu`);
  }
});

test('phone and tablet layouts have no horizontal overflow', async ({ page }) => {
  test.slow();
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['./', 'docs/', 'not-a-page', 'garden/']) for (const spoken of ['', '?lang=tr']) {
      await page.goto(`${route}${spoken}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const menu = page.locator('#site-navigation'); await page.locator('.flower-button').click(); await expect(menu).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route} at ${width}, its menu`).toBe(true);
      await page.locator('main').click({ position: { x: 2, y: 260 } }); await expect(menu).toBeHidden();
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
    await page.getByRole('button', { name: 'Open the menu' }).click();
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
  await page.getByRole('button', { name: 'Open the menu' }).click();
  await expect.poll(angle).toBe(0);
  await page.getByRole('button', { name: 'Close the menu' }).click();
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
    await page.getByRole('button', { name: 'Open the menu' }).click();
  }
  expect(errors).toEqual([]);
});

test('the site remains readable and navigable without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Consensus of consensuses');
    await docs(page).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(pageTitle);
    await expect(page.locator('.ways-in a')).toHaveCount(6);
  } finally { await context.close(); }
});

test('the site is English for whoever comes, and Turkish for whoever asks, from page to page', async ({ browser, baseURL }) => {
  // A browser that prefers Turkish changes nothing: it is asked for in the menu.
  const context = await browser.newContext({ locale: 'tr-TR', baseURL });
  try {
    const page = await context.newPage(); await page.goto('./'); await expect(page.getByRole('heading', { level: 1 })).toHaveText('Consensus of consensuses'); await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.getByRole('button', { name: 'Open the menu' }).click(); await page.getByRole('radio', { name: 'T\u00fcrk\u00e7e' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('konsens\u00fcslerin konsens\u00fcs\u00fc'); await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
    await page.getByRole('banner').getByRole('link', { name: 'Belgeler', exact: true }).first().click(); await expect(page.getByRole('heading', { level: 1 })).toHaveText('Budlum ile kur');
    // Loaded again it still is, and nothing of it is kept in the browser.
    await page.reload(); await expect(page.getByRole('heading', { level: 1 })).toHaveText('Budlum ile kur'); expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, '']);
  } finally { await context.close(); }
});

test('three cubes turn the ground, the writing and the colour, and the next page has them', async ({ page }) => {
  await page.goto('./'); const html = page.locator('html'); await expect(html).toHaveAttribute('data-ground', 'dark'); await page.getByRole('button', { name: 'Open the menu' }).click();
  const [ground, ink, colour] = ['Colour of the ground', 'Colour of the writing', 'Colour ring'].map((name) => page.getByRole('button', { name, exact: true }));
  // Each cube is a cell of the grid, and the three stand side by side.
  const boxes = await page.locator('.choose-cube').evaluateAll((all) => all.map((one) => { const { left, right, width, height } = one.getBoundingClientRect(); return [left, right, width, height]; })); expect(boxes).toHaveLength(3); for (const [i, [left, , width, height]] of boxes.entries()) { expect(Math.abs(width - height)).toBeLessThan(0.6); if (i) expect(left).toBeCloseTo(boxes[i - 1][1], 0); }
  const seen: (string | null)[] = []; for (let i = 0; i < 3; i++) { await ground.click(); seen.push(await html.getAttribute('data-ground')); } expect([...seen].sort()).toEqual(['colored', 'dark', 'light']); expect(seen[2]).toBe('dark');
  const wrote = await html.getAttribute('data-ink'); await ink.click(); await expect(html).not.toHaveAttribute('data-ink', wrote ?? '');
  // Nothing is ever written in the colour it stands on.
  for (let i = 0; i < 7; i++) { await (i % 2 ? ground : ink).click(); expect(await html.getAttribute('data-ink')).not.toBe(await html.getAttribute('data-ground')); }
  await colour.click(); const ring = page.getByRole('slider', { name: 'Colour' }); await expect(ring).toBeVisible(); await ring.press('ArrowRight'); expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--hue'))).toBe('108');
  // A finger on the right side of the ring takes the colour that is there.
  const box = await ring.boundingBox(); if (!box) throw new Error('no ring'); await page.mouse.click(box.x + box.width * 0.92, box.y + box.height / 2); expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--hue'))).toBe('144');
  const now = [await html.getAttribute('data-ground'), await html.getAttribute('data-ink')]; await docs(page).click(); await expect(page).toHaveURL(/\/docs\//); expect([await html.getAttribute('data-ground'), await html.getAttribute('data-ink')]).toEqual(now); expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--hue'))).toBe('144');
});

test('the stones give way to the mouse and lie down again', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a finger scrolls the page');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const [look, name] of [['dark', 'art'], ['light', 'white']]) {
    await page.goto(`./?look=${look}`); await expect(page.locator('.stone')).toHaveCount(0); await page.mouse.move(700, 300); await page.mouse.move(720, 320); await expect(page.locator('.stone')).toHaveCount(73);
    // They lie in the picture of this ground, each cut out of it.
    expect(await page.locator('.stone > span').first().evaluate((one) => getComputedStyle(one).backgroundImage)).toContain(`hero-${name}-`);
    const moved = () => page.locator('.stone').evaluateAll((all) => all.filter((one) => one instanceof HTMLElement && one.style.transform !== '').length);
    const stone = await page.locator('.stone').nth(20).boundingBox(); if (!stone) throw new Error('no stone'); await page.mouse.move(stone.x - 6, stone.y + stone.height / 2, { steps: 4 }); await expect.poll(moved).toBeGreaterThan(0);
    await page.mouse.move(720, 8); await expect.poll(moved).toBe(0);
  }
});

test('whoever wants no movement gets the picture as it is', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a finger scrolls the page');
  await page.goto('./'); await page.mouse.move(200, 500); await page.mouse.move(300, 520); await page.waitForTimeout(400); await expect(page.locator('.stone')).toHaveCount(0); await expect(page.locator('.hero-picture.is-art')).toBeVisible();
});
