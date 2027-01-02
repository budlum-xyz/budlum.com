import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { NEEDS, newer } from '../../src/garden/release';

const top = (page: Page) => page.getByRole('banner');
const garden = (page: Page) => top(page).getByRole('link', { name: 'Open Garden', exact: true });
const docs = (page: Page) => top(page).locator('.top-docs');
const flower = (page: Page) => page.locator('.top-flower');
const menu = (page: Page) => page.locator('#site-menu .menu-more');
const routes = ['./', 'docs/', 'garden/', 'not-a-page'];

test('the first page is his picture, his words and a way to each part', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./'); await expect(page).toHaveTitle('Budlum · Consensus of consensuses');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Consensus of consensuses');
  await expect(garden(page)).toHaveText('Garden'); await expect(garden(page)).toHaveAttribute('href', '/garden/'); await expect(docs(page)).toHaveAttribute('href', '/docs/');
  await expect(page.locator('.grow')).toHaveAttribute('href', '/docs/');
  // What Garden is stands on its own page: here it is a word above, and its sign below.
  await expect(page.locator('a[href="/garden/"]')).toHaveCount(2); await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Open Garden', exact: true })).toHaveClass('low-garden'); expect(await page.locator('main').innerText()).not.toMatch(/garden/i);
  // The picture of this ground is there; the one of another ground is fetched when that is put on.
  await expect.poll(() => page.locator('.hero-picture').evaluateAll((all) => all.filter((one) => one instanceof HTMLImageElement && one.offsetParent !== null).map((one) => one instanceof HTMLImageElement && one.complete && one.naturalWidth > 0))).toEqual([true]);
  expect(errors).toEqual([]);
});

for (const [look, own, other] of [['dark', 'art', 'white'], ['light', 'white', 'art'], ['colored-276', 'art', 'white']]) {
  test(`the first page asks for the picture of its ground alone, once, and for the other one with the colours: ${look}`, async ({ page }) => {
    const asked: string[] = []; page.on('request', (request) => { const found = /hero-((?:art|white)-\d+\.\w+)$/.exec(request.url()); if (found) asked.push(found[1]); });
    await page.goto(look === 'dark' ? './' : `./?look=${look}`); await expect(page.locator(`.hero-picture.is-${own}`)).toBeVisible(); await expect.poll(() => page.locator(`.hero-picture.is-${own}`).evaluate((one) => one instanceof HTMLImageElement && one.complete && one.naturalWidth > 0)).toBe(true);
    await page.waitForTimeout(300); expect(asked).toEqual([expect.stringMatching(new RegExp(`^${own}-\\d+\\.avif$`))]);
    // Whoever opens the menu may want another ground: its picture is there by then.
    await flower(page).click(); await expect.poll(() => page.locator(`.hero-picture.is-${other}`).evaluate((one) => one instanceof HTMLImageElement && one.complete && one.naturalWidth > 0)).toBe(true); expect(asked.slice(1)).toEqual([expect.stringMatching(new RegExp(`^${other}-\\d+\\.avif$`))]);
  });
}

test('the stones take their colour only once they are there', async ({ page }) => {
  let come = () => {}; const held = new Promise<void>((done) => { come = done; }); await page.route(/hero-art-\d+\.\w+$/, async (route) => { await held; await route.continue(); });
  const colour = page.waitForResponse(/hero-stones\.webp$/); await page.goto('./?look=colored', { waitUntil: 'commit' }); await colour; const tint = page.locator('.hero-tint').first(); await page.waitForTimeout(400);
  await expect(tint).toBeAttached(); await expect(tint).toBeHidden(); come(); await expect(tint).toBeVisible();
});

test('whoever wants no movement has the whole story as five pictures, one under the other', async ({ page, isMobile }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message)); await page.goto('./'); await expect(page.locator('.page')).toHaveClass(/is-still/); await expect(page.locator('.stage-card')).toBeHidden();
  for (const one of ['Every network trusts its own consensus', 'Budlum brought them together', 'Every system is a domain', 'Not a shared platform', 'A shared proof']) await expect(page.getByText(one)).toBeVisible();
  // The land, the world and the heart are drawn where they belong, and nothing is drawn beside the world but the name.
  const drawn = (selector: string) => page.locator(selector).evaluate((one) => { const canvas = one as HTMLCanvasElement; const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? []; let some = 0; for (let i = 3; i < data.length; i += 4) if (data[i]) some++; return some / (data.length / 4); });
  for (const one of ['.still-world', '.still-heart']) await expect.poll(() => drawn(one), { message: one }).toBeGreaterThan(0.1); await page.locator('.still-land').scrollIntoViewIfNeeded(); await expect.poll(() => page.locator('.still-land').evaluate((one) => one instanceof HTMLImageElement && one.complete && one.naturalWidth > 0)).toBe(true);
  const tops = await page.locator('.say, .tale').evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top + scrollY))); expect(tops).toHaveLength(5); expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  const world = page.getByRole('link', { name: 'Open budlum.xyz' }); await expect(world).toHaveAttribute('href', /^https:\/\/budlum\.xyz\//); const box = await world.boundingBox(); if (!box) throw new Error('no world'); const screen = page.viewportSize(); if (!screen) throw new Error('no screen'); expect(Math.abs(box.x + box.width / 2 - screen.width / 2)).toBeLessThan(1); expect(Math.abs(box.width - box.height)).toBeLessThan(isMobile ? 1 : 2);
  // The arrow in the last row leads back.
  await page.getByRole('button', { name: 'Back to the top' }).click(); await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  // For a picture of all of it the browser makes its window one point wide for a moment: nothing falls over that.
  await page.screenshot({ fullPage: true }); await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); expect(errors).toEqual([]);
});

test('the longest sentence keeps as far away from the stones round it on every page that is wider than a phone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'on a phone it stands under them');
  // Where the design has it, on a page of 1440, it is three eighths as long as his picture. At 0.42 it would touch a stone, and one browser sets small letters up to two hundredths wider than another. The picture grows with the page.
  for (const width of [700, 740, 844, 1024, 1100, 1181, 1280, 1366, 1440, 1920, 2560]) { await page.setViewportSize({ width, height: 720 }); await page.goto('./'); await page.evaluate(() => document.fonts.ready); const [long, size] = await page.locator('[data-said="hands1"] .said-line').first().evaluate((one) => { const range = document.createRange(); range.selectNodeContents(one.firstChild!); return [range.getBoundingClientRect().width / document.querySelector<HTMLElement>('.hero')!.offsetWidth, parseFloat(getComputedStyle(one).fontSize)]; }); expect(long, `${width}`).toBeLessThan(0.39); expect(size, `${width}`).toBeGreaterThanOrEqual(16); }
});

test('his name stands exactly in the middle, on every page and at every width', async ({ page }) => {
  test.slow(); // Forty-four pages are opened.
  for (const width of [320, 360, 390, 430, 600, 768, 1024, 1366, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) { await page.goto(route); const [middle, wide] = await page.locator('.top-name .logo').evaluate((one) => { const box = one.getBoundingClientRect(); return [box.left + box.width / 2, document.documentElement.clientWidth]; }); expect(Math.abs(middle - wide / 2), `${route} at ${width}`).toBeLessThan(0.6); }
  }
});

test('Garden and Docs stand beside the flower, above each other on a phone', async ({ page }) => {
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto('./'); const box = (selector: string) => page.locator(selector).evaluate((one) => { const style = getComputedStyle(document.documentElement); const [c, r] = ['--c', '--r'].map((name) => parseFloat(style.getPropertyValue(name))); const at = one.getBoundingClientRect(); return [at.left / c, at.top / r, at.width / c, at.height / r].map((n) => Math.round(n * 20) / 20); });
    const [one, two, bud] = [await box('.top-garden'), await box('.top-docs'), await box('.top-flower')]; expect(two[2]).toBe(one[2]); expect(two[3]).toBe(one[3]);
    if (width < 700) { expect([one[2], one[3]]).toEqual([3, 1]); expect(two[0]).toBe(one[0]); expect(two[1]).toBeGreaterThan(one[1]); } else { expect(two[1]).toBe(one[1]); expect(two[0]).toBeGreaterThan(one[0]); }
    expect(bud[0]).toBeGreaterThanOrEqual(two[0] + two[2]);
    for (const text of ['.top-garden', '.top-docs']) expect(await page.locator(text).evaluate((one) => one.scrollWidth <= Math.ceil(one.clientWidth))).toBe(true);
  }
});

test('nothing at the head of a page lies over anything else, at any width', async ({ page }) => {
  for (const width of [320, 390, 600, 700, 740, 768, 810, 820, 900, 1100, 1440]) { await page.setViewportSize({ width, height: 900 }); await page.goto('docs/');
    const over = await page.evaluate(() => { const all = [...document.querySelectorAll('.top-key .logo, .top-name .logo, .top-garden, .top-docs, .top-flower')].map((one) => { const range = document.createRange(); range.selectNodeContents(one); const box = (one.textContent ? range : one).getBoundingClientRect(); return { name: one.className, l: box.left, t: box.top, r: box.right, b: box.bottom }; }); return all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.l < b.r + 2 && a.r + 2 > b.l && a.t < b.b && a.b > b.t).map((b) => `${a.name} and ${b.name}`)); }); expect(over, `${width}`).toEqual([]); }
});

test('the menu opens, closes with Escape or beside it, and has three things in it', async ({ page }) => {
  await page.goto('./'); await expect(menu(page)).toBeHidden(); await flower(page).click(); await expect(menu(page)).toBeVisible(); await expect(flower(page)).toHaveAttribute('aria-expanded', 'true');
  // The colours, the other language and the code: no list of what the docs have.
  await expect(page.locator('#site-menu').locator('button, a, [role="slider"]')).toHaveCount(6); await expect(menu(page).locator('.menu-words')).toHaveText('T\u00fcrk\u00e7eGitHub');
  await page.keyboard.press('Escape'); await expect(menu(page)).toBeHidden(); await expect(flower(page)).toBeFocused();
  await flower(page).click(); await page.mouse.click(4, 480); await expect(menu(page)).toBeHidden();
  await docs(page).click(); await expect(page).toHaveURL(/\/docs\/$/); await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Docs'); await expect(docs(page)).toHaveAttribute('aria-current', 'page');
});

test('nothing of a page can be read under its open menu', async ({ page }) => {
  for (const route of ['./', 'garden/', 'docs/', 'nothing-here']) {
    await page.goto(route); await flower(page).click(); await expect(menu(page)).toBeVisible();
    const under = () => page.evaluate(() => {
      const over = [...document.querySelectorAll('.menu-words > *, .menu-more .ring, .choose-cube')].map((one) => one.getBoundingClientRect()); const found: string[] = []; const walk = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) { const box = walk.currentNode.parentElement; if (!walk.currentNode.textContent?.trim() || !box || box.closest('.sr-only') || getComputedStyle(box).visibility === 'hidden') continue; const range = document.createRange(); range.selectNodeContents(walk.currentNode); for (const a of range.getClientRects()) if (over.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)) found.push(walk.currentNode.textContent); }
      return found;
    }); await expect.poll(under, { message: route }).toEqual([]);
    await flower(page).click(); await expect(menu(page)).toBeHidden(); await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

test('the flower rests as a plus and turns flat into an X', async ({ page }) => {
  await page.goto('./'); const drawn = () => page.locator('.top-flower .filled-turns').evaluate((one) => { const m = new DOMMatrix(getComputedStyle(one).transform); return [Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI), Number(Math.hypot(m.a, m.b).toFixed(3)), Number(Math.hypot(m.c, m.d).toFixed(3))]; });
  const [rest, size] = await drawn(); await flower(page).click(); await expect.poll(async () => Math.abs((await drawn())[0] - rest) % 90).toBe(45);
  // It turns as a sheet does: as large as before, and no side of it goes away from the eye.
  const [, wide, high] = await drawn(); expect([wide, high]).toEqual([size, size]); await flower(page).click(); await expect.poll(async () => (await drawn())[0]).toBe(rest);
});

test('the word above opens Garden, which says in a line what it is and has the app', async ({ page, isMobile }) => {
  await page.goto('./'); await garden(page).click(); await expect(page).toHaveURL(/\/garden\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Garden'); await expect(page.getByText('With your friends, on your own devices only')).toBeVisible(); await expect(page.locator('.entry-code')).toBeVisible();
  const release = await (await page.request.get(new URL('release.json', page.url()).href)).json() as { published: boolean; version?: string; file?: string; desktop?: { version: string; files: { kind: string; file: string }[] } };
  // An app this page cannot talk to is not offered.
  const { desktop } = release; const own = isMobile || !desktop || newer(NEEDS, desktop.version) ? undefined : desktop.files.find((one) => one.kind === 'exe')?.file;
  // The computer these tests are is one with Windows: it is offered its own file as soon as there is one, and a phone the app.
  if (own) await expect(page.locator('.entry-ways a[download]').first()).toHaveAttribute('href', `/garden/${own}`); else if (release.published && !newer(NEEDS, release.version ?? '')) await expect(page.locator('.entry-ways a[download]').first()).toHaveAttribute('href', `/garden/${release.file}`); else await expect(page.getByText('The app is on its way')).toBeVisible();
  // To open an app is offered only where there is one.
  await expect(page.getByRole('link', { name: 'I have the app' })).toHaveCount(isMobile || own ? 1 : 0);
});

test('public pages contain what the product is, and nothing of how it is run', async ({ page }) => {
  const asked: string[] = []; page.on('request', (request) => { if (new URL(request.url()).pathname.includes('/api/')) asked.push(request.url()); });
  for (const route of ['./', 'docs/']) { await page.goto(route); expect(await page.locator('body').innerText()).not.toMatch(/Garden unavailable|No live result|No mainnet launch|sandbox|Vercel|Docker|local lab/i); await expect(garden(page)).toBeVisible(); await expect(page.locator('a[href*="/verification"], a[href*="/server"]')).toHaveCount(0); }
  expect(asked).toEqual([]);
});

/** Something on the map of the docs, by its name in the page; and everything that is seen there. */
const slip = (page: Page, name: string) => page.locator(`[data-spot="${name}"]`); const slips = (page: Page) => page.locator('.slip:visible');
test('the docs are his map: a heading opens with its documents round it, and the sparkle leads back', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.goto('docs/'); const map = page.getByRole('navigation', { name: 'Subjects' }); await expect(slips(page)).toHaveCount(11); const networks = map.getByRole('link', { name: 'Networks', exact: true }); await expect(networks).toHaveAttribute('aria-expanded', 'false');
  await networks.click(); await expect(page).toHaveURL(/\/docs\/#networks$/); await expect(networks).toHaveAttribute('aria-expanded', 'true'); await expect(networks).toBeFocused(); await expect(slips(page)).toHaveCount(isMobile ? 10 : 20); await expect(page.locator('.docs-name')).toHaveText('docs/ Networks');
  // It has gone below the sparkle, its documents are all round it, and a line leads to each.
  const middle = (name: string) => slip(page, name).evaluate((one) => { const box = one.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; }); await expect.poll(async () => (await middle('networks'))[1] - (await middle('root'))[1]).toBeGreaterThan(100);
  const own = ['adapters', 'gateways', 'solana', 'aptos', 'ethereum', 'objects', 'bridge', 'standards', 'apps']; await expect.poll(async () => { const [x, y] = await middle('networks'); const round = await Promise.all(own.map(middle)); return [round.some(([a]) => a < x - 40), round.some(([a]) => a > x + 40), round.some(([, b]) => b < y - 40), round.some(([, b]) => b > y + 40)]; }).toEqual([true, true, true, true]);
  await expect.poll(() => page.evaluate((names) => { const box = document.querySelector('.map')!.getBoundingClientRect(); const at = (name: string) => { const one = document.querySelector(`[data-spot="${name}"]`)!.getBoundingClientRect(); return [one.left + one.width / 2, one.top + one.height / 2]; }; return names.filter((name) => { const line = document.querySelector(`.map-ties > g:last-child > [data-tie="${name}"]`)!; const [a, b, c, d] = ['x1', 'y1', 'x2', 'y2'].map((one, i) => (Number(line.getAttribute(one)) / 100) * (i % 2 ? box.height : box.width) + (i % 2 ? box.top : box.left)); const [from, to] = [at('networks'), at(name)]; return Math.max(Math.abs(a - from[0]), Math.abs(b - from[1]), Math.abs(c - to[0]), Math.abs(d - to[1])) > 1; }); }, own)).toEqual([]);
  // The way back of the browser, the sparkle, the heading itself and Escape all close it, and the heading has the focus again.
  await page.goBack(); await expect(networks).toHaveAttribute('aria-expanded', 'false'); await expect(slips(page)).toHaveCount(11); expect(new URL(page.url()).hash).toBe('');
  await networks.click(); await page.getByRole('button', { name: 'All subjects' }).click(); await expect(slips(page)).toHaveCount(11); await expect(networks).toBeFocused(); await networks.click(); await networks.click(); await expect(networks).toHaveAttribute('aria-expanded', 'false'); await networks.click(); await page.keyboard.press('Escape'); await expect(slips(page)).toHaveCount(11); await expect(networks).toBeFocused();
  // A heading has an address of its own.
  await page.goto('about:blank'); await page.goto('docs/#validators'); await expect(map.getByRole('link', { name: 'Running a node' })).toBeVisible(); await expect(map.getByRole('link', { name: 'Validators' })).toHaveAttribute('aria-expanded', 'true');
});

test('what one has to know stands on the map itself: a document opens with its words, and they lead on', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.goto('docs/'); const map = page.getByRole('navigation', { name: 'Subjects' }); const told = page.locator('.told.is-on'); await expect(told).toHaveCount(0);
  // No word on the map leads away from it, and what is not open is not read either.
  expect(await page.locator('.slip').evaluateAll((all) => all.filter((one) => one.getAttribute('href') !== `#${one.getAttribute('data-spot')}`).length)).toBe(0); await expect(map.getByRole('heading')).toHaveCount(0);
  await map.getByRole('link', { name: 'Networks', exact: true }).click(); await expect(told).toHaveAttribute('id', 'networks'); await map.getByRole('link', { name: 'Solana', exact: true }).click(); await expect(page).toHaveURL(/\/docs\/#solana$/); await expect(slip(page, 'solana')).toBeFocused(); await expect(slip(page, 'solana')).toHaveAttribute('aria-expanded', 'true');
  await expect(told).toHaveCount(1); await expect(told).toHaveAttribute('id', 'solana'); await expect(told.getByRole('heading', { level: 2 })).toBeVisible(); const whole = told.getByRole('link', { name: 'The whole document on GitHub' }); await expect(whole).toHaveAttribute('href', 'https://github.com/budlum-xyz/budlum/blob/main/docs/SOLANA_RPC.md'); await expect(whole).toHaveAttribute('target', '_blank'); await expect(whole).toHaveAttribute('rel', /noopener/);
  // Its words stand under its own name, on the left, and it can be read to its end.
  await expect.poll(async () => { const [name, said] = [await slip(page, 'solana').boundingBox(), await told.boundingBox()]; return name && said ? [Math.abs(name.x - said.x) < 24, name.y + name.height <= said.y + 1] : []; }).toEqual([true, true]); await expect.poll(() => told.evaluate((one) => [...one.querySelectorAll('.told-letter, .told-word, .told-whole')].every((part) => getComputedStyle(part).opacity === '1'))).toBe(true);
  // Escape goes back the way one came, step by step; and so does the browser.
  await page.keyboard.press('Escape'); await expect(page).toHaveURL(/#networks$/); await expect(slip(page, 'networks')).toHaveAttribute('aria-expanded', 'true'); await page.keyboard.press('Escape'); await expect(slips(page)).toHaveCount(11); await expect(told).toHaveCount(0);
  // One word of a text leads to another text, and that has an address which can be sent.
  await page.goto('about:blank'); await page.goto('docs/#settlement'); await expect(told).toHaveAttribute('id', 'settlement'); await told.getByRole('link', { name: 'adapter', exact: true }).click(); await expect(page).toHaveURL(/#adapters$/); await expect(told).toHaveAttribute('id', 'adapters'); await expect(slip(page, 'networks')).toBeVisible(); await page.goBack(); await expect(told).toHaveAttribute('id', 'settlement');
  // Those four that lead nowhere else before have their words here as well.
  for (const name of ['bud', 'testnet', 'questions', 'contributing']) { await page.goto('about:blank'); await page.goto(`docs/#${name}`); await expect(told, name).toHaveAttribute('id', name); await expect(slip(page, name)).toHaveAttribute('aria-expanded', 'true'); } expect(await slips(page).count()).toBeGreaterThanOrEqual(isMobile ? 1 : 11);
});

test('the Turkish words of the documents come when somebody asks for them, and not before', async ({ page }) => {
  const asked: string[] = []; page.on('request', (request) => { if (/\/told-[\w-]{8}\.js$/.test(request.url())) asked.push(request.url()); }); await page.goto('docs/#solana'); const told = page.locator('.told.is-on'); await expect(told.getByRole('link', { name: 'The whole document on GitHub' })).toBeVisible(); const english = await told.getByRole('heading').innerText(); expect(asked).toEqual([]);
  await flower(page).click(); await menu(page).getByRole('button', { name: 'T\u00fcrk\u00e7e' }).click(); await expect(told.getByRole('link', { name: 'Belgenin tamam\u0131 GitHub\u2019da' })).toBeVisible(); expect(await told.getByRole('heading').innerText()).not.toBe(english); expect(asked).toHaveLength(1);
  await page.goto('about:blank'); await page.goto('docs/?lang=tr#solana'); await expect(told.getByRole('link', { name: 'Belgenin tamam\u0131 GitHub\u2019da' })).toBeVisible();
});

test('what is asked for comes out round the sparkle, the best of it first', async ({ page }) => {
  await page.goto('docs/'); const ask = page.getByRole('searchbox', { name: 'Search the docs' }); const map = page.getByRole('navigation', { name: 'Subjects' }); await expect(page.getByRole('button', { name: 'Open the first one found' })).toBeDisabled();
  await ask.fill('valid'); await expect(slips(page)).toHaveText(['Validators', 'Validator guide', 'Validator roles']); await expect(map.getByRole('status')).toHaveText('3 found');
  // Enter opens the first, and so does the arrow: a heading with what belongs to it, a document with its words.
  await ask.press('Enter'); await expect(page).toHaveURL(/#validators$/); await expect(ask).toHaveValue(''); await expect(slip(page, 'validators')).toBeFocused(); await expect(slip(page, 'delegation')).toBeVisible();
  await ask.fill('solana'); await page.getByRole('button', { name: 'Open the first one found' }).click(); await expect(page).toHaveURL(/#solana$/); await expect(page.locator('#solana')).toHaveClass(/is-on/); await expect(ask).toHaveValue('');
  await ask.fill('zebra'); await expect(slips(page)).toHaveCount(0); await expect(map.getByText('Not found')).toBeVisible();
  // Whoever takes the words away is where they were.
  await ask.press('Escape'); await expect(ask).toHaveValue(''); await expect(slip(page, 'solana')).toHaveAttribute('aria-expanded', 'true'); await page.keyboard.press('Escape'); await expect(slip(page, 'networks')).toHaveAttribute('aria-expanded', 'true'); await page.keyboard.press('Escape'); await expect(slips(page)).toHaveCount(11);
});

test('a word that nothing is called leads to the documents that speak of it, and is fetched only when somebody searches', async ({ page, context }) => {
  const fetched: string[] = []; page.on('request', (request) => { if (/docs-words/.test(request.url())) fetched.push(request.url()); }); await page.goto('docs/'); const ask = page.getByRole('searchbox', { name: 'Search the docs' }); const map = page.getByRole('navigation', { name: 'Subjects' });
  await map.getByRole('link', { name: 'Networks' }).click(); await expect(slip(page, 'solana')).toBeVisible(); expect(fetched).toEqual([]);
  // What is found opens here, and behind its words is the whole document, at the place where it speaks of that.
  await ask.fill('slashing'); const shared = map.getByRole('link', { name: 'Shared security' }); await expect(shared).toHaveAttribute('href', '#shared'); await expect(map.getByRole('link', { name: 'Delegation' })).toHaveAttribute('href', '#delegation'); expect(fetched).toHaveLength(1);
  await shared.click(); await expect(page.locator('#shared.is-on .told-whole a')).toHaveAttribute('href', /\/docs\/SHARED_SECURITY\.md#slashing$/); await ask.fill('slashing'); await map.getByRole('link', { name: 'Delegation' }).click(); await expect(page.locator('#delegation.is-on .told-whole a')).toHaveAttribute('href', /\/docs\/DELEGATION\.md#5-slashing$/);
  await ask.fill('how to run a node'); await expect(slips(page).first()).toHaveText('Running a node');
  // Where it cannot be had, what is called so is found all the same, and nothing else is said to be there.
  await context.route(/docs-words/, (route) => route.abort()); await page.goto('about:blank'); await page.goto('docs/'); await ask.fill('bridge'); await expect(slips(page).first()).toHaveText('Bridge'); await ask.fill('qwertz'); await expect(map.getByText('Not found')).toBeVisible();
});

test('nothing on the map lies over anything else, whatever is open, in either language', async ({ page }) => {
  test.slow();
  const lies = () => page.evaluate(() => {
    type Box = { name: string; l: number; t: number; r: number; b: number }; const box = (one: Element | Range, name: string): Box => { const at = one.getBoundingClientRect(); return { name, l: at.left, t: at.top, r: at.right, b: at.bottom }; }; const letters = (one: Element) => { const range = document.createRange(); range.selectNodeContents(one); return range; };
    const slips = [...document.querySelectorAll('.slip')].filter((one) => one.getClientRects().length).map((one) => box(one, one.textContent ?? '')); const place = box(document.querySelector('.docs')!, 'the map'); const star = box(document.querySelector('.map-spark')!, 'the sparkle'); const heads = [box(document.querySelector('.docs-find')!, 'the search'), ...[...document.querySelector('.docs-name')!.children].map((one) => box(letters(one), one.textContent ?? ''))];
    // And what an open one says, piece by piece.
    const told = [...document.querySelectorAll('.told.is-on')].flatMap((one) => [...one.children].map((part) => box(letters(part.querySelector('[aria-hidden]') ?? part), `what is told: ${part.textContent?.slice(0, 20)}`)));
    const over = (a: Box, b: Box, gap = 1) => a.l < b.r + gap && a.r + gap > b.l && a.t < b.b + gap && a.b + gap > b.t; const found: string[] = []; const all = [...slips, ...heads, ...told]; all.forEach((a, i) => all.slice(i + 1).forEach((b) => { if (over(a, b)) found.push(`${a.name} and ${b.name}`); }));
    for (const one of [...slips, ...told]) { if (one.l < place.l - 0.5 || one.r > place.r + 0.5 || one.t < place.t || one.b > place.b) found.push(`${one.name} leaves the map`); const [x, y, w, h] = [(star.l + star.r) / 2, (star.t + star.b) / 2, (star.r - star.l) / 2, (star.b - star.t) / 2]; if (Math.max(one.l - x, 0, x - one.r) / w + Math.max(one.t - y, 0, y - one.b) / h < 1) found.push(`${one.name} and the sparkle`); }
    return found;
  });
  for (const [width, height] of [[320, 640], [360, 780], [390, 844], [700, 900], [820, 1180], [1024, 768], [1280, 720], [1440, 900], [1920, 1080]]) for (const spoken of ['', '?lang=tr']) {
    await page.setViewportSize({ width, height }); await page.goto(`docs/${spoken}`); const where = `${width} by ${height} ${spoken}`; await expect.poll(lies, { message: where }).toEqual([]);
    for (const name of ['consensus', 'light', 'validators', 'contracts', 'budzero', 'ai', 'security', 'networks', 'ethereum', 'bud', 'questions', 'alone', 'contributing']) { await page.evaluate((hash) => { location.hash = hash; }, name); await expect(slip(page, name)).toHaveAttribute('aria-expanded', 'true'); await expect.poll(lies, { message: `${where}, ${name}` }).toEqual([]); }
    for (const word of ['a', 'e', 's', 'slash']) { await page.getByRole('searchbox').fill(word); await expect.poll(lies, { message: `${where}, ${word}` }).toEqual([]); }
  }
});

test('a page that is not there says so with a cross of cubes, and leads home', async ({ page }) => {
  for (const route of ['not-a-page', 'garden/retired-lab', 'verification/RESULTS.md', 'api/health']) { const response = await page.goto(route); expect(response?.status()).toBe(404); await expect(page).toHaveTitle('Page not found · Budlum'); await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nothing is here'); }
  // Seventeen whole cubes come together: one in the middle, and four on each arm.
  const cubes = () => page.locator('.cross > span').evaluateAll((all) => { const style = getComputedStyle(document.documentElement); const [c, r] = ['--c', '--r'].map((name) => parseFloat(style.getPropertyValue(name))); return all.map((one) => { const box = one.getBoundingClientRect(); return [box.left / c, (box.top + scrollY) / r, box.width / c, box.height / r].map((n) => Math.round(n * 20) / 20); }); });
  await expect.poll(async () => (await cubes())[0].slice(2)).toEqual([1, 1]); const [[x, y]] = await cubes(); await expect.poll(cubes).toEqual([[x, y, 1, 1], ...[1, 2, 3, 4].flatMap((i) => [[x + i, y + i, 1, 1], [x - i, y - i, 1, 1], [x + i, y - i, 1, 1], [x - i, y + i, 1, 1]])]); expect([x % 1, y % 1]).toEqual([0, 0]);
  await page.locator('main').getByRole('link', { name: 'Home' }).click(); await expect(page).toHaveTitle('Budlum · Consensus of consensuses');
});

test('the keyboard goes past the head of the page, and every look of every page can be read', async ({ page }) => {
  test.slow(); await page.goto('./'); await page.keyboard.press('Tab'); await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused(); await page.keyboard.press('Enter'); await expect(page.locator('main')).toBeFocused();
  for (const look of ['dark', 'light', 'colored']) for (const route of routes) {
    await page.goto(`${route}?look=${look}`); await expect(page.locator('html')).toHaveAttribute('data-ground', look);
    const see = async (where: string) => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze(); expect(violations.map((one) => `${where}: ${one.id} ${one.nodes.map((node) => `${node.target.join(' ')} ${node.any[0]?.message ?? ''}`).join(', ')}`)).toEqual([]); };
    await see(`${route} on ${look}`); await flower(page).click(); await see(`${route} on ${look}, its menu`);
    // And what is told on the map, beside the map and in the place of it.
    if (route === 'docs/') for (const name of ['networks', 'solana', 'numbers']) { await page.goto('about:blank'); await page.goto(`docs/?look=${look}#${name}`); await expect(page.locator('.told.is-on')).toHaveAttribute('id', name); await see(`${name} on ${look}`); }
  }
});

test('no page is wider than the screen, in either language, with its menu or without', async ({ page }) => {
  test.slow();
  for (const width of [320, 390, 768, 1024]) { await page.setViewportSize({ width, height: 900 });
    for (const route of routes) for (const spoken of ['', '?lang=tr']) {
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth); await page.goto(`${route}${spoken}`); expect(await fits(), `${route}${spoken} at ${width}`).toBe(true); await flower(page).click(); await expect(menu(page)).toBeVisible(); expect(await fits(), `${route}${spoken} at ${width}, its menu`).toBe(true);
      // Nothing that can be pressed lies under something else.
      await expect.poll(() => page.locator('a, button, [role="slider"]').evaluateAll((all) => all.filter((one) => { const box = one.getBoundingClientRect(); if (!box.width || !box.height || getComputedStyle(one).visibility === 'hidden' || one.classList.contains('skip-link') || box.top > innerHeight - 4 || box.bottom < 4) return false; const hit = document.elementFromPoint(box.left + box.width / 2, Math.min(innerHeight - 3, box.top + box.height / 2)); return !(hit && (one.contains(hit) || hit.contains(one))); }).map((one) => one.className || one.textContent)), { message: `${route}${spoken} at ${width}` }).toEqual([]);
    } }
});

test('no page has anything to complain of in the browser', async ({ page }) => {
  const said: string[] = []; page.on('console', (message) => { if (['error', 'warning'].includes(message.type()) && !/47613|status of 404/.test(message.text() + message.location().url)) said.push(message.text()); }); page.on('pageerror', (error) => said.push(error.message));
  for (const route of ['./', './?look=light', 'docs/', 'scan/', 'garden/', 'g/', 'not-a-page']) { await page.goto(route); await expect(page.locator('main')).toBeAttached(); await page.waitForTimeout(500); expect(said, route).toEqual([]); }
});

test('metadata and hydration remain correct on direct page loads', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message)); page.on('console', (message) => { if (message.type() === 'error' && /hydration|did not match|Minified React/i.test(message.text())) errors.push(message.text()); });
  for (const [route, canonical] of [['./', 'https://budlum.com/'], ['docs/', 'https://budlum.com/docs/'], ['garden/', 'https://budlum.com/garden/']]) { await page.goto(route); await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical); await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical); await flower(page).click(); await expect(menu(page)).toBeVisible(); }
  // On the smallest phones there is less on a page than was written: it is taken over as it is, and laid out for them after that.
  for (const size of [{ width: 375, height: 553 }, { width: 320, height: 480 }]) { await page.setViewportSize(size); for (const route of ['./', 'docs/', 'scan/', 'garden/', 'not-a-page']) { await page.goto(route); await expect(page.locator('html')).toHaveAttribute('style', /--rows/); await page.waitForTimeout(200); } }
  expect(errors).toEqual([]);
});

test('the site can be read and walked through without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try { const page = await context.newPage(); await page.goto('./'); await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Consensus of consensuses'); await docs(page).click(); await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Docs');
    // All that is told is there to be read, each under its name, and behind it the whole document.
    const ways = page.locator('.told-whole a[href^="https://github.com/"]'); await expect(ways).toHaveCount(44); for (const way of await ways.all()) await expect(way).toBeVisible(); await expect(page.locator('.told:visible')).toHaveCount(51); await expect(page.getByRole('searchbox')).toBeHidden(); } finally { await context.close(); }
});

test('the site is English for whoever comes, and Turkish for whoever asks, from page to page', async ({ browser, baseURL }) => {
  // A browser that prefers Turkish changes nothing: it is asked for in the menu.
  const context = await browser.newContext({ locale: 'tr-TR', baseURL });
  try {
    const page = await context.newPage(); await page.goto('./'); await expect(page.locator('html')).toHaveAttribute('lang', 'en'); await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Consensus of consensuses');
    await flower(page).click(); await menu(page).getByRole('button', { name: 'T\u00fcrk\u00e7e' }).click(); await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR'); await page.keyboard.press('Escape'); await expect(page.getByRole('heading', { level: 1 })).toHaveText('konsens\u00fcslerin konsens\u00fcs\u00fc');
    await docs(page).click(); await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Belgeler');
    // Loaded again it still is, and nothing of it is kept in the browser.
    await page.reload(); await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Belgeler'); expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, '']);
  } finally { await context.close(); }
});

test('an address that was sent to somebody brings its look and its language to every page after it', async ({ page }) => {
  const ways = () => page.locator('a[href]').evaluateAll((all) => [...new Set(all.filter((one): one is HTMLAnchorElement => one instanceof HTMLAnchorElement && one.origin === location.origin && !one.hasAttribute('download') && !one.getAttribute('href')?.startsWith('#')).map(({ search }) => search))]);
  for (const [from, more] of [['./', '?look=light'], ['./', '?lang=tr'], ['./docs/', '?look=dark-276&lang=tr'], ['./scan/', '?look=light&lang=tr'], ['./garden/', '?lang=tr'], ['./nothing/', '?look=colored-w&lang=tr']]) { await page.goto(from + more); await expect.poll(ways, { message: from + more }).toEqual([more]); }
  // And so they are still there two pages further on.
  await page.goto('./?look=light&lang=tr'); await expect.poll(ways).toEqual(['?look=light&lang=tr']); await docs(page).click(); await expect(page).toHaveURL(/\/docs\/\?look=light&lang=tr$/); await expect.poll(ways).toEqual(['?look=light&lang=tr']); await page.locator('.top-key, .top-name').first().click();
  await expect(page).toHaveURL(/\/\?look=light&lang=tr$/); await expect(page.locator('html')).toHaveAttribute('data-ground', 'light'); await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
});

test('the bar of a phone has the colour of the ground from the first picture on', async ({ browser, baseURL }) => {
  for (const [colorScheme, from] of [['dark', './'], ['dark', './?look=light'], ['dark', './?look=colored'], ['dark', './docs/?look=colored-276'], ['light', './garden/'], ['dark', './garden/']] as const) {
    // Before the page itself has begun: its own script is not let in.
    const context = await browser.newContext({ baseURL, colorScheme }); try { const page = await context.newPage(); await page.route(/\/assets\/index-.*\.js$/, (route) => route.abort()); await page.goto(from);
      const [bar, ground] = await page.evaluate(() => [document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? '', 'var(--ground)'].map((colour) => { const probe = document.createElement('i'); probe.style.color = colour; document.body.append(probe); const said = getComputedStyle(probe).color; probe.remove(); return said; })); expect(bar, from).toBe(ground); } finally { await context.close(); }
  }
});

test('three cubes turn the ground, the writing and the colour, and the next page has them', async ({ page }) => {
  await page.goto('./'); const html = page.locator('html'); await expect(html).toHaveAttribute('data-ground', 'dark'); await flower(page).click();
  const [ground, ink] = ['Colour of the ground', 'Colour of the writing'].map((name) => page.getByRole('button', { name, exact: true })); const hue = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--hue') || '96');
  // Each cube is a cube of the grid, and the three stand side by side.
  const boxes = await page.locator('.choose-cube').evaluateAll((all) => { const style = getComputedStyle(document.documentElement); const [c, r] = ['--c', '--r'].map((name) => parseFloat(style.getPropertyValue(name))); return all.map((one) => { const { left, top: high, width, height } = one.getBoundingClientRect(); return [left / c, high / r, width / c, height / r]; }); });
  expect(boxes).toHaveLength(3); for (const [i, [left, high, width, height]] of boxes.entries()) { expect(Math.abs(width - 1)).toBeLessThan(0.06); expect(Math.abs(height - 1)).toBeLessThan(0.06); expect(Math.abs(left - boxes[0][0] - i)).toBeLessThan(0.06); expect(Math.abs(high - boxes[0][1])).toBeLessThan(0.06); }
  const seen: (string | null)[] = []; for (let i = 0; i < 3; i++) { const before = await html.getAttribute('data-ground'); await ground.click(); await expect(html).not.toHaveAttribute('data-ground', before ?? ''); seen.push(await html.getAttribute('data-ground')); } expect(seen).toEqual(['colored', 'light', 'dark']);
  // The three are always white, black and the colour: the ground, what is written on it, and what is left.
  const three = async () => new Set(await page.locator('.choose-cube').evaluateAll((all) => all.map((one) => { one.getAnimations().forEach((each) => each.finish()); return getComputedStyle(one).backgroundColor; }))); expect((await three()).size).toBe(3);
  const wrote = await html.getAttribute('data-ink'); await ink.click(); await expect(html).not.toHaveAttribute('data-ink', wrote ?? ''); await expect(html).toHaveAttribute('data-ground', 'dark'); expect((await three()).size).toBe(3);
  // Nothing is ever written in the colour it stands on.
  for (let i = 0; i < 7; i++) { await (i % 2 ? ground : ink).click(); expect(await html.getAttribute('data-ink')).not.toBe(await html.getAttribute('data-ground')); expect((await three()).size).toBe(3); }
  // The third cube leads to the ring, where each colour is where he painted it: the green above on the right.
  await page.getByRole('button', { name: 'Colour ring', exact: true }).click(); const ring = page.getByRole('slider', { name: 'Colour' }); await expect(ring).toBeFocused(); const from = Number(await hue()); await ring.press('ArrowRight'); expect(Number(await hue())).toBe((from + 12) % 360);
  const box = await ring.boundingBox(); if (!box) throw new Error('no ring'); await page.mouse.click(box.x + box.width * (0.5 + 0.42 * Math.SQRT1_2), box.y + box.height * (0.5 - 0.42 * Math.SQRT1_2)); expect(await hue()).toBe('96'); await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.92); const turned = await hue(); expect(turned).not.toBe('96');
  const now = [await html.getAttribute('data-ground'), await html.getAttribute('data-ink')]; await docs(page).click(); await expect(page).toHaveURL(/\/docs\//); expect([await html.getAttribute('data-ground'), await html.getAttribute('data-ink')]).toEqual(now); expect(await hue()).toBe(turned);
});
