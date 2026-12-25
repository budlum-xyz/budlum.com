/**
 * The Garden page in a browser, with a stand-in for the app on the other side
 * of the loopback address (fake-node.mjs): what a user does, and what they
 * see of it. Most of it runs on a wide screen and on a phone.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NEEDS } from '../../src/garden/release';
import { plan } from '../../src/garden/tabs';
import { CODE, INVITE, NOBODYS, SECRET } from './fake-node.mjs';

const APP = 'http://127.0.0.1:47613';
const root = fileURLToPath(new URL('../../', import.meta.url));
let app: ChildProcess;

test.use({ locale: 'en-GB', colorScheme: 'dark' });
test.beforeAll(async () => {
  app = spawn(process.execPath, [fileURLToPath(new URL('./fake-node.mjs', import.meta.url))], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve) => app.stdout?.once('data', () => resolve()));
});
test.afterAll(() => { app?.kill(); });
const control = (change: object) => fetch(`${APP}/control`, { method: 'POST', body: JSON.stringify(change) });
const asked = async () => await (await fetch(`${APP}/asked`)).json() as string[];
test.beforeEach(async () => { await control({ reset: true }); });

/** Open the page the way the app opens it. The browser may want a word from the user first. */
async function pair(page: Page, more = '') {
  await page.goto(`garden/#paired=${SECRET}${more}`);
  const inside = page.locator('.garden.is-inside'); const ask = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(inside.or(ask).first()).toBeVisible();
  if (await ask.isVisible()) await ask.click();
  await expect(inside).toBeVisible();
}
const open = (page: Page, path: string) => page.evaluate((to) => { location.hash = `/${to}`; }, path);
const session = async () => await (await fetch(`${APP}/session`)).json() as { chat: string; milo: string; rosa: string };
/** The tab of a kind that is seen, whichever lie behind it. */
const tab = (page: Page, kind: string) => page.locator(`.tab.is-${kind}.is-top`);
const garden = (page: Page) => tab(page, 'garden');
const card = (page: Page, text: string) => garden(page).locator('.post').filter({ hasText: text });
/** One of the five buttons: what is new is said after its name. */
const rail = (page: Page, name: string) => page.locator('.rail').getByRole('button', { name: new RegExp(`^${name}(,|$)`) });
const choice = (place: Locator, name: string) => place.locator('.menu').getByRole('button', { name, exact: true });
const cube = (page: Page, name: string) => tab(page, 'settings').getByRole('button', { name, exact: true });
/** The first of the three cubes, pressed until the page stands on `ground`. */
async function stand(page: Page, ground: string) {
  const html = page.locator('html'); for (let i = 0; i < 3 && await html.getAttribute('data-ground') !== ground; i++) { const before = await html.getAttribute('data-ground') ?? ''; await cube(page, await html.getAttribute('lang') === 'en' ? 'Colour of the ground' : 'Zeminin rengi').click(); await expect(html).not.toHaveAttribute('data-ground', before); }
  await expect(html).toHaveAttribute('data-ground', ground);
}

/** Every tab, by its address, and something that is only in it. */
const TABS: [path: string, kind: string, text: string][] = [
  ['wallet', 'wallet', '1,000'], ['search', 'search', 'Who has the long ladder?'], ['lists', 'lists', 'Path'], ['list=6', 'list', 'The first tomatoes'], ['me', 'me', 'Tomatoes, mostly'], ['people', 'people', 'Theo'], ['people=chat', 'people', 'With whom?'],
  ['invite', 'invite', `budlum.com/g#${CODE}`], ['gardens', 'gardens', 'The workshop'], ['garden', 'garden', 'Stones for the path'], ['settings', 'settings', 'Only on Wi-Fi'], ['keys', 'keys', 'They bring you back'], ['node', 'node', '34'], ['chats', 'chats', 'Found the ladder'], ['words=3', 'words', 'Coffee is on me'], ['write', 'write', ''],
];

test('garden_web_stores_nothing', async ({ page, context }) => {
  await pair(page);
  // The secret left the address bar and the history at once.
  expect(page.url()).not.toContain(SECRET);
  for (const [path, kind] of TABS) { await open(page, path); await expect(tab(page, kind)).toBeVisible(); }
  await open(page, 'settings'); const settings = tab(page, 'settings'); await stand(page, 'light');
  await settings.getByRole('slider', { name: 'Colour' }).press('ArrowRight');
  await settings.getByRole('radio', { name: 'T\u00fcrk\u00e7e' }).click(); await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
  await settings.getByRole('radio', { name: 'English' }).click(); await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await settings.getByRole('button', { name: 'Backup words' }).click(); await tab(page, 'keys').getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page.locator('.key-words li')).toHaveCount(24); await expect(page.locator('.key-words li').first()).toHaveText('word1');
  const kept = await page.evaluate(async () => ({
    databases: (await indexedDB.databases()).length, local: localStorage.length, session: sessionStorage.length, cookie: document.cookie, caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length, files: await (async () => { let n = 0; for await (const _ of (await navigator.storage.getDirectory() as unknown as { keys(): AsyncIterable<string> }).keys()) n += 1; return n; })(),
  }));
  expect(kept).toEqual({ databases: 0, local: 0, session: 0, cookie: '', caches: 0, workers: 0, files: 0 });
  expect(await context.cookies()).toEqual([]);
  // The app remembers how it looks, and a page that is loaded again knows nothing.
  await page.goto('garden/'); await page.reload();
  await expect(page.locator('.outside')).toBeVisible(); await expect(page.locator('html')).toHaveAttribute('data-ground', 'dark');
  await pair(page);
  await expect(page.locator('html')).toHaveAttribute('data-ground', 'light'); expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--hue'))).toBe('108');
});

test('garden_web_connects_only_to_loopback', async ({ page, baseURL }) => {
  const hosts = new Set<string>();
  page.on('request', (request) => { if (!request.url().startsWith('blob:') && !request.url().startsWith('data:')) hosts.add(new URL(request.url()).host); });
  page.on('websocket', (socket) => hosts.add(new URL(socket.url()).host));
  await pair(page);
  for (const [path, kind, text] of TABS) { await open(page, path); await expect(tab(page, kind)).toContainText(text); }
  expect([...hosts].sort()).toEqual([new URL(baseURL ?? 'http://127.0.0.1:8787/').host, '127.0.0.1:47613'].sort());
});

test('garden_waits_for_the_user_before_it_reaches_for_the_app', async ({ page }) => {
  const state = (value: string) => page.addInitScript((said) => Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: said }) } }), value);
  const reached: string[] = [];
  page.on('request', (request) => { if (request.url().startsWith(APP)) reached.push(new URL(request.url()).pathname); });
  await state('prompt');
  await page.goto(`garden/#paired=${SECRET}`);
  const go = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(go).toBeVisible();
  expect(reached).toEqual([]);
  await go.click();
  await expect(page.locator('.garden.is-inside')).toBeVisible();
  // A browser that was told no says how to change that, and asks for nothing.
  await state('denied');
  await page.goto('about:blank'); reached.length = 0; await page.goto(`garden/#paired=${SECRET}`);
  await expect(page.locator('.entry.is-blocked')).toBeVisible();
  expect(reached).toEqual([]);
});

test('garden_download_is_one_click', async ({ page, isMobile }) => {
  const apk = Buffer.from('PK\u0003\u0004 a stand-in for a signed release');
  const file = 'budlum-garden-9.9.9.apk';
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { published: true, version: '9.9.9', file, bytes: 21_500_000, sha256: 'a'.repeat(64), certificate: 'b'.repeat(64) } }));
  await page.route(`**/garden/${file}`, (route) => route.fulfill({ body: apk, contentType: 'application/vnd.android.package-archive' }));
  await page.goto('garden/');
  const link = page.getByRole('link', { name: isMobile ? 'Download' : 'Download the file', exact: true });
  await expect(link).toBeInViewport();
  await expect(page.locator('.entry-words')).toContainText('9.9.9');
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  expect(download.suggestedFilename()).toBe(file);
  // What the file can be checked against stands on the same page.
  await page.getByText('If you want to know').click();
  await expect(page.locator('.digest .copy').first()).toContainText('a'.repeat(64)); await expect(page.locator('.digest .copy').last()).toContainText('b'.repeat(64));
});

test('garden_invite_leads_through_the_app_into_the_garden', async ({ page, isMobile }) => {
  await page.goto(`garden/#invite=${INVITE}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kiraz Street');
  if (isMobile) await expect(page.getByRole('link', { name: 'Join', exact: true })).toHaveAttribute('href', new RegExp(`^intent://pair\\?invite=${INVITE}#Intent;scheme=budlum-garden;package=com\\.budlum\\.garden;`));
  await control({ closed: true });
  await page.goto('about:blank');
  await pair(page, `&invite=${INVITE}`);
  const gardens = tab(page, 'gardens'); await expect(gardens.locator('.invited strong')).toHaveText('Kiraz Street');
  await gardens.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(card(page, 'The first tomatoes are ripe')).toBeVisible();
});

test('garden_invite_is_twelve_letters', async ({ page, isMobile }) => {
  // The link can be read aloud, and leads to the garden's own page; what is typed small is read as well.
  await page.goto(`g/#${CODE.toLowerCase()}`);
  await expect(page.getByText('You are invited.')).toBeVisible();
  if (isMobile) await expect(page.getByRole('link', { name: 'Join', exact: true })).toHaveAttribute('href', new RegExp(`^intent://pair\\?invite=${CODE}#Intent;`));
  else await expect(page.getByRole('img', { name: 'Code that opens this page on a phone' })).toBeVisible();
  // A code nobody answers to says so, and the garden stays where it is.
  await control({ closed: true }); await page.goto('about:blank'); await pair(page, `&invite=${NOBODYS}`);
  await expect(page.locator('.invited strong')).toHaveText('An invite'); await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('No phone answers to this code. The one that invited you has to be on.');
  await page.getByRole('button', { name: 'Not now' }).click();
  // Typed or pasted, as a link or as its letters, it is the same invite.
  await page.getByRole('button', { name: 'I have an invite' }).click();
  await page.getByLabel('Invite link').fill(`https://budlum.com/g#${CODE}`); await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(card(page, 'The first tomatoes are ripe')).toBeVisible();
});

test('garden_asks_for_a_newer_app', async ({ page }) => {
  await control({ version: '1.0.0' }); const release = (version: string) => ({ json: { published: true, version, file: `budlum-garden-${version}.apk`, bytes: 21_500_000, sha256: 'a'.repeat(64), certificate: 'b'.repeat(64) } });
  await page.route('**/garden/release.json', (route) => route.fulfill(release('1.0.0')));
  await page.goto(`garden/#paired=${SECRET}`); const ask = page.getByRole('button', { name: 'Continue', exact: true }); const old = page.getByText('This page needs a newer app.');
  await expect(old.or(ask).first()).toBeVisible(); if (await ask.isVisible()) await ask.click();
  await expect(old).toBeVisible(); await expect(page.getByText('The new version is on its way.')).toBeVisible(); await expect(page.locator('.garden.is-inside')).toHaveCount(0);
  expect(await asked()).toEqual([]);
  // Nobody is offered the older one either.
  await page.goto('about:blank'); await page.goto('garden/'); await expect(page.getByText('The new version is on its way.')).toBeVisible(); await expect(page.locator('a[download]')).toHaveCount(0); await expect(page.locator('.digest')).toHaveCount(0);
  // The site has it: one touch away.
  await page.unroute('**/garden/release.json'); await page.route('**/garden/release.json', (route) => route.fulfill(release(NEEDS)));
  await page.goto('about:blank'); await page.goto(`garden/#paired=${SECRET}`); await expect(old.or(ask).first()).toBeVisible(); if (await ask.isVisible()) await ask.click();
  await expect(page.getByRole('link', { name: 'Update', exact: true })).toHaveAttribute('href', new RegExp(`budlum-garden-${NEEDS.replaceAll('.', '\\.')}\\.apk$`));
});

test('garden_begins_with_a_name', async ({ page }) => {
  await control({ closed: true });
  await pair(page);
  // Its place is there already, bare, and on a phone the way to one stands in front of it.
  await expect(tab(page, 'gardens')).toBeVisible(); await tab(page, 'gardens').getByRole('button', { name: 'New garden' }).click();
  await page.getByLabel('Name of the garden').fill('Allotment');
  await page.getByRole('button', { name: 'Found it' }).click();
  await expect(garden(page).locator('.named strong')).toHaveText('Allotment'); await expect(garden(page).locator('.post')).toHaveCount(0);
  // Whoever founded it is the one flower in it.
  await expect(garden(page).getByRole('img', { name: 'Allotment, 1 person' })).toBeVisible(); await garden(page).locator('.named').click(); await expect(tab(page, 'people').locator('.row strong')).toHaveText(['You']); await expect(tab(page, 'people').getByRole('button', { name: 'Invite' })).toBeVisible();
});

test('garden_has_five_buttons_where_the_design_has_them', async ({ page, isMobile }) => {
  await pair(page);
  const keys = page.locator('.rail-key'); await expect(keys).toHaveCount(5);
  expect(await keys.evaluateAll((all) => all.map((key) => key.getAttribute('title')))).toEqual(['Wallet', 'Search', 'Gardens', 'You', 'Chats']);
  const view = page.viewportSize() ?? { width: 0, height: 0 }; const { cell, row } = plan(view.width, view.height);
  const at = await keys.evaluateAll((all) => all.map((key) => { const box = key.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, wide: box.width, high: box.height }; }));
  // Each takes two cells of the grid, large enough for a finger, and its drawing is one and a half.
  for (const one of at) { expect(one.wide).toBeCloseTo(cell * 2, 0); expect(one.high).toBeCloseTo(row * 2, 0); expect(one.wide).toBeGreaterThanOrEqual(42); }
  for (const key of await page.locator('.rail .key').all()) expect((await key.boundingBox())?.width).toBeCloseTo(cell * 1.5, 0);
  if (isMobile) {
    // The sparkle stands in the left corner above, the glass in the right one, and B, U and D close together in the middle below.
    expect(at[0].x).toBeLessThan(60); expect(at[0].y).toBeLessThan(60); expect(at[1].x).toBeGreaterThan(view.width - 60); expect(at[1].y).toBeLessThan(60);
    for (const one of at.slice(2)) expect(one.y).toBeGreaterThan(view.height - 80);
    expect(at[3].x - at[2].x).toBeCloseTo(cell * 2, 0); expect(at[4].x - at[3].x).toBeCloseTo(cell * 2, 0); expect(at[3].x).toBeCloseTo(view.width / 2, 0);
  } else {
    for (const one of at) expect(one.x).toBeLessThan(cell * 4);
    expect(at[2].y - at[1].y).toBeGreaterThan((at[1].y - at[0].y) * 2); expect(at[3].y - at[2].y).toBeCloseTo(row * 2, 0);
  }
  // Nothing lies behind them.
  for (const part of ['.rail-above', '.rail-below', '.rail-key']) expect(await page.locator(part).first().evaluate((bar) => { const { backgroundColor, backgroundImage, boxShadow } = getComputedStyle(bar); return [backgroundColor, backgroundImage, boxShadow]; })).toEqual(['rgba(0, 0, 0, 0)', 'none', 'none']);
});

test('garden_buttons_are_lines_at_rest_and_the_same_drawing_in_planes_when_pressed', async ({ page, isMobile }) => {
  await pair(page); await open(page, '');
  for (const [name, kind, thing] of [['Wallet', 'wallet', 'sparkle'], ['Search', 'search', 'lens'], ['Gardens', 'gardens', 'blender'], ['You', 'me', 'usb'], ['Chats', 'chats', 'book']]) {
    const key = rail(page, name); await expect(key).toHaveClass(new RegExp(`is-${thing}`)); await expect(key).toHaveAttribute('aria-expanded', 'false');
    // Off, its lines alone; on, the same outlines cut into planes of light and shade, and nothing beside them.
    await expect(key.locator('.key-rest')).toHaveCSS('opacity', '1'); await expect(key.locator('.key-on')).toHaveCSS('opacity', '0');
    const drawn = (of: string) => key.locator(of).evaluateAll((all) => all.map((path) => path.getAttribute('d')).sort()); expect(await drawn('.key-on .key-line')).toEqual(await drawn('.key-rest .sign-line'));
    await key.click(); await expect(tab(page, kind)).toBeVisible(); await expect(key).toHaveAttribute('aria-expanded', 'true'); await expect(key.locator('.key-rest')).toHaveCSS('opacity', '0'); await expect(key.locator('.key-on')).toHaveCSS('opacity', '1'); expect(await key.locator('.plane').count()).toBeGreaterThan(4);
    // The search takes the keyboard on a wide screen; on a phone the buttons stay where a finger finds them.
    if (isMobile) await expect(page.locator('.nest')).not.toHaveClass(/is-moving/);
    await key.click(); await expect(page.locator('.tab.is-top')).toHaveCount(0); await expect(key.locator('.key-rest')).toHaveCSS('opacity', '1');
  }
});

test('garden_buttons_leave_while_the_page_moves', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a wide screen they stand beside the garden');
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await pair(page); await expect(card(page, 'Who has the long ladder?')).toBeVisible();
  const below = rail(page, 'You'); await expect(below).toBeInViewport({ ratio: 1 });
  await page.mouse.move(180, 400); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(40); }
  await expect(page.locator('.nest')).toHaveClass(/is-moving/); await expect(below).not.toBeInViewport();
  // The page rests, and they are back.
  await expect(page.locator('.nest')).not.toHaveClass(/is-moving/); await expect(below).toBeInViewport({ ratio: 1 });
  // They make room for the keyboard as well, and sending leaves it where it is.
  await open(page, `chat=${(await session()).chat}`); const chat = tab(page, 'chat'); const field = chat.getByLabel('Message', { exact: true }); await field.click(); await expect(page.locator('.nest')).toHaveClass(/is-writing/); await expect(below).not.toBeInViewport();
  await field.fill('One'); await chat.getByRole('button', { name: 'Send', exact: true }).tap(); await expect(chat.locator('.said-line').last()).toContainText('One'); await expect(field).toBeFocused();
});

test('garden_arrow_closes_and_a_button_closes_all_of_its_own', async ({ page, isMobile }) => {
  await pair(page); const people = await session();
  // There is no first page: the gardens stand beside the one that was open, and a phone shows that one.
  await expect(garden(page)).toBeVisible(); await expect(tab(page, 'gardens')).toHaveCount(isMobile ? 0 : 1);
  await rail(page, 'Gardens').click(); await expect(page.locator('.tab')).toHaveCount(0);
  await rail(page, 'Chats').click(); await expect(tab(page, 'chats')).toBeVisible();
  await tab(page, 'chats').getByRole('button', { name: /Milo/ }).click(); await expect(tab(page, 'chat')).toBeVisible();
  // Two at most are seen: the newest, and on a wide screen the one before it. Nothing says how many lie behind them.
  await expect(page.locator('.tab.is-top')).toHaveCount(isMobile ? 1 : 2);
  await tab(page, 'chat').locator('.named').click(); await expect(tab(page, 'member')).toBeVisible(); await expect(page.locator('.tab.is-top')).toHaveCount(isMobile ? 1 : 2);
  await rail(page, 'Wallet').click(); await expect(tab(page, 'wallet')).toBeVisible(); await expect(page.locator('.tab.is-top')).toHaveCount(isMobile ? 1 : 2);
  if (!isMobile) { const [a, b] = await page.locator('.tab.is-top').evaluateAll((all) => all.map((one) => { const { left, right } = one.getBoundingClientRect(); return [left, right]; })); expect(Math.min(a[1], b[1])).toBeLessThan(Math.max(a[0], b[0])); }
  // The arrow stands over the middle of its tab, on the grid itself, and closes it for good; the one behind it is there.
  const fold = tab(page, 'wallet').getByRole('button', { name: 'Close Wallet' }); const [arrow, place] = [await fold.locator('svg').boundingBox(), await tab(page, 'wallet').boundingBox()]; if (!arrow || !place) throw new Error('no arrow'); expect(arrow.x + arrow.width / 2).toBeCloseTo(place.x + place.width / 2, 0); expect(arrow.y + arrow.height).toBeLessThanOrEqual(place.y + 1);
  await fold.click(); await expect(page.locator('.tab.is-wallet')).toHaveCount(0); await expect(rail(page, 'Wallet')).toHaveAttribute('aria-expanded', 'false');
  if (isMobile) await expect(tab(page, 'member')).toBeVisible(); else await expect(page.locator('.tab.is-top')).toHaveCount(2);
  // The way back undoes the last step.
  await page.goBack(); await expect(tab(page, 'wallet')).toBeVisible();
  // The button closes everything that came out of it, however far the way led, and nothing else.
  await rail(page, 'Chats').click(); await expect(page.locator('.tab')).toHaveCount(1); await expect(tab(page, 'wallet')).toBeVisible();
  await rail(page, 'Wallet').click(); await expect(page.locator('.tab')).toHaveCount(0);
  // Escape closes the last one, too.
  await open(page, `chats/chat=${people.chat}`); await expect(tab(page, 'chat')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('.tab.is-chat')).toHaveCount(0); await expect(tab(page, 'chats')).toBeVisible();
});

test('garden_tab_behind_another_keeps_what_was_written_in_it', async ({ page }) => {
  await pair(page); await open(page, `chats/chat=${(await session()).chat}`); const field = tab(page, 'chat').getByLabel('Message', { exact: true }); await field.fill('Half a sen'); await field.blur();
  for (const name of ['Wallet', 'Search', 'You']) await rail(page, name).click();
  await expect(tab(page, 'chat')).toHaveCount(0);
  for (const [kind, name] of [['me', 'You'], ['search', 'Search'], ['wallet', 'Wallet']]) await tab(page, kind).getByRole('button', { name: `Close ${name}` }).click();
  await expect(tab(page, 'chat').getByLabel('Message', { exact: true })).toHaveValue('Half a sen');
});

test('garden_text_is_small_and_in_the_brand_s_face', async ({ page }) => {
  await pair(page); const view = page.viewportSize() ?? { width: 0, height: 0 }; const { cell } = plan(view.width, view.height);
  for (const [path, kind, text] of TABS) {
    await open(page, path); await expect(tab(page, kind)).toContainText(text);
    // Two sizes, a little over half a cell and two thirds of one; and the brand's own letters for a number that is the whole point, and for somebody's first letter.
    const found = await page.locator('.nest').evaluate((nest, wide) => { const other: string[] = []; const walk = document.createTreeWalker(nest, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) { const box = walk.currentNode.parentElement; if (!walk.currentNode.textContent?.trim() || !box || box.closest('svg, .garden-sr, [hidden]') || !box.getClientRects().length) continue; const style = getComputedStyle(box); const size = parseFloat(style.fontSize); const own = box.closest('.figure strong, .person, .chain strong') !== null;
        if (!style.fontFamily.startsWith(own ? 'Budlum' : '"Bricolage Grotesque"') || size < 12 || (!own && size > Math.max(16.5, wide * 0.7))) other.push(`${walk.currentNode.textContent.trim().slice(0, 30)} ${style.fontSize} ${style.fontFamily}`); } return other; }, cell);
    expect(found, path).toEqual([]);
  }
});

test('garden_is_its_layers_with_a_flower_for_everybody', async ({ page }) => {
  await pair(page); const people = await session(); const land = garden(page).getByRole('img', { name: 'Kiraz Street, 4 people' }); await expect(land).toBeVisible(); await expect(garden(page).locator('.post').first()).toBeVisible();
  // It lies in the cells of the page, and there are its green, its soil and its white flowers.
  const box = await land.boundingBox(); if (!box) throw new Error('no garden'); const colours = await land.evaluate((canvas: HTMLCanvasElement) => { const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? []; const near = (at: number, [r, g, b]: number[]) => Math.abs(data[at] - r) + Math.abs(data[at + 1] - g) + Math.abs(data[at + 2] - b) < 24 && data[at + 3] > 250; const all = [[152, 174, 137], [174, 168, 137], [251, 252, 250]].map(() => 0); for (let i = 0; i < data.length; i += 4) [[152, 174, 137], [174, 168, 137], [251, 252, 250]].forEach((colour, k) => { if (near(i, colour)) all[k] += 1; }); return all.map((n) => n / (data.length / 4)); });
  expect(colours[0]).toBeGreaterThan(0.08); expect(colours[1]).toBeGreaterThan(0.02); expect(colours[2]).toBeGreaterThan(0.05);
  // Four stand as in the drawing; the one in front is touched, and whose it is opens beside the garden.
  const k = box.width / 2076; await page.mouse.click(box.x + (1018 + 20) * k, box.y + (887 - 1.42 * 259.6 + 390) * k); await expect(tab(page, 'member').or(tab(page, 'me')).first()).toBeVisible(); expect(people.milo).toBeTruthy();
});

test('garden_phone_validates_where_its_user_says', async ({ page }) => {
  await pair(page); await open(page, 'gardens'); const gardens = tab(page, 'gardens'); const of = (name: string) => gardens.getByRole('switch', { name: `Validator in ${name}`, exact: true });
  await expect(gardens.locator('.row strong')).toHaveText(['Kiraz Street', 'The workshop', 'Budlum']); await expect(of('Kiraz Street')).toHaveAttribute('aria-checked', 'true'); await expect(of('The workshop')).toHaveAttribute('aria-checked', 'false'); await expect(of('Budlum')).toHaveAttribute('aria-checked', 'true');
  await of('The workshop').click(); await expect(of('The workshop')).toHaveAttribute('aria-checked', 'true'); await of('Kiraz Street').click(); await expect(of('Kiraz Street')).toHaveAttribute('aria-checked', 'false'); expect((await asked()).filter((one) => one === 'garden.serve')).toHaveLength(2);
  // Its cube is a cell of the grid. The other garden opens with a touch, whether this phone is a validator of it or not.
  await gardens.getByRole('button', { name: /^The workshop/ }).click(); await expect(garden(page).locator('.named strong')).toHaveText('The workshop'); await expect(garden(page).locator('.post')).toHaveCount(1); await expect(garden(page)).toContainText('The saw is sharp again.');
});

test('garden_share_goes_into_the_garden_and_back_out', async ({ page, isMobile }) => {
  await pair(page);
  // The full sparkle opens three small signs beside each other, and one of them is a post.
  const add = garden(page).getByRole('button', { name: 'Something new' }); await add.click(); const signs = garden(page).locator('.signs button'); await expect(signs).toHaveCount(3); const tops = await signs.evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top))); expect(new Set(tops).size).toBe(1);
  await add.click(); await expect(signs).toHaveCount(0); await add.click(); await garden(page).getByRole('button', { name: 'Text', exact: true }).click();
  const write = tab(page, 'write'); const share = write.getByRole('button', { name: 'Share', exact: true }); await expect(share).toBeDisabled();
  await write.getByLabel('Title').fill('The path'); await write.getByLabel('Write something').fill('A photograph of the stones');
  await write.locator('input[type="file"]').first().setInputFiles({ name: 'path.webp', mimeType: 'image/webp', buffer: await readFile(root + 'tests/garden/picture.webp') });
  // It is written the way it will stand: the picture, the title, the words, and the sparkle that shares it.
  await expect(write.locator('.write-picture img')).toBeVisible(); await expect(share).toBeEnabled(); await expect(share.locator('.quarter.is-full')).toHaveCount(4); await share.click();
  await expect(write).toHaveCount(0); const mine = card(page, 'A photograph of the stones'); await expect(mine).toBeVisible(); await expect(mine.locator('img').first()).toBeVisible();
  // It is put into a list from the tab beside it, and taken back from there.
  await mine.locator('.post-said').click(); const words = tab(page, 'words'); const gear = words.getByRole('button', { name: 'What to do with it' });
  await gear.click(); await choice(words, 'Put into a list').click(); const list = choice(words, 'Path'); await expect(list).toHaveAttribute('aria-pressed', 'false'); await list.click(); await expect(list).toHaveAttribute('aria-pressed', 'true');
  await open(page, 'list=6'); await expect(tab(page, 'list')).toContainText('The path'); await open(page, 'garden');
  await mine.locator('.post-said').click(); await gear.click(); await choice(words, 'Take back').click();
  await expect(words).toHaveCount(0); if (isMobile) await expect(garden(page)).toBeVisible(); await expect(card(page, 'The first tomatoes')).toBeVisible(); await expect(mine).toHaveCount(0);
});

test('garden_sparkle_fills_in_four_and_empties', async ({ page }) => {
  await pair(page);
  const post = card(page, 'long ladder'); const seam = post.locator('.seam'); const full = post.locator('.quarter.is-full'); const marks = post.locator('.post-marks');
  await expect(full).toHaveCount(0); await expect(marks).toHaveText('3.1');
  for (const step of [1, 2, 3, 4]) { await seam.click(); await expect(full).toHaveCount(step); }
  await expect(marks).toHaveText('3.8');
  await seam.click(); await expect(full).toHaveCount(0);
  await expect(marks).toHaveText('3.1');
});

test('garden_words_stand_under_a_post', async ({ page }) => {
  await pair(page);
  await card(page, 'Stones for the path').locator('.post-said').click(); const words = tab(page, 'words');
  await expect(words.locator('.answers .word')).toHaveCount(2);
  await words.locator('.word').first().getByRole('button', { name: 'Answer' }).click();
  await words.getByLabel('Answer Ines').fill('Bring the cart'); await words.getByRole('button', { name: 'Send' }).click();
  await expect(words.locator('.answers .word')).toHaveCount(3); await expect(words.locator('.answers .word').last()).toContainText('Bring the cart');
  await words.locator('.answers .word').last().getByRole('button', { name: 'Take back' }).click(); await expect(words.locator('.answers .word')).toHaveCount(2);
});

/** What a canvas shows, as a short text, and how many colours are in it. */
const seen = (canvas: Locator) => canvas.first().evaluate((one: HTMLCanvasElement) => { const data = one.getContext('2d')?.getImageData(0, 0, one.width, one.height).data ?? []; const colours = new Set<number>(); let dark = 0; let sum = 0; for (let i = 0; i < data.length; i += 4) { colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]); if (data[i] < 128) { dark += 1; sum = (sum * 31 + i) % 1_000_003; } } return { size: one.width, dark, sum, colours: colours.size }; });

test('garden_everything_is_seen_as_qr_codes', async ({ page }) => {
  await pair(page);
  await card(page, 'Stones for the path').locator('.post-said').click(); const words = tab(page, 'words');
  await words.getByRole('button', { name: 'What to do with it' }).click(); await choice(words, 'Watch as QR codes').click();
  await expect(words.locator('.film figcaption')).toContainText('/ 27');
  // Nine codes stand in every picture, each in a colour of its own.
  const film = words.locator('.film canvas'); const first = await seen(film); expect(first.dark).toBeGreaterThan(200); expect(first.colours).toBeGreaterThan(100);
  await expect.poll(async () => (await seen(film)).sum).not.toBe(first.sum);
  // And a message as well. What fits into one code is one, and black.
  await open(page, `chat=${(await session()).chat}`); const line = tab(page, 'chat').locator('.said-line').last();
  await line.locator('.bubble').click(); await choice(line, 'Watch as QR codes').click();
  await expect(line.locator('.film figcaption')).toHaveText('1 / 1');
});

test('garden_message_comes_through_nine_colours', async ({ page }) => {
  // With movement: whoever wants none gets the words at once.
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await pair(page); const { chat: id } = await session();
  // Every picture that comes is looked at for as long as it is there: how many colours it has at most.
  await page.evaluate(() => {
    const all = window as unknown as { came: number[] }; all.came = [];
    const count = (canvas: HTMLCanvasElement) => { const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? []; const colours = new Set<number>(); for (let i = 0; i < data.length; i += 4) colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]); return colours.size; };
    const watch = (canvas: HTMLCanvasElement) => { const at = all.came.push(0) - 1; const look = () => { if (!canvas.isConnected) return; all.came[at] = Math.max(all.came[at], count(canvas)); if (all.came[at] < 60) requestAnimationFrame(look); }; look(); };
    new MutationObserver((changes) => { for (const change of changes) for (const node of change.addedNodes) if (node instanceof HTMLElement) for (const one of node.matches('.scene.is-passing') ? [node] : node.querySelectorAll('.scene.is-passing')) watch(one as HTMLCanvasElement); }).observe(document.body, { childList: true, subtree: true });
  });
  const came = () => page.evaluate(() => (window as unknown as { came: number[] }).came);
  // Entering a chat, every message is first the picture of the codes it travelled as.
  await open(page, `chat=${id}`); const chat = tab(page, 'chat'); await expect.poll(async () => (await came()).filter((colours) => colours > 60).length).toBe(4);
  await expect(chat.locator('.scene.is-passing')).toHaveCount(0); await expect(chat.locator('.bubble').last()).toHaveCSS('opacity', '1');
  // So is what is sent, and what comes in.
  await chat.getByLabel('Message', { exact: true }).fill('Coming'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); await expect.poll(async () => (await came()).filter((colours) => colours > 60).length).toBe(5);
  await control({ message: 'I am at the gate' }); await expect.poll(async () => (await came()).filter((colours) => colours > 60).length).toBe(6); expect(await came()).toHaveLength(6);
  await expect(chat.locator('.scene.is-passing')).toHaveCount(0); await expect(chat.locator('.said-line').last()).toContainText('I am at the gate');
});

test('garden_chat_goes_both_ways', async ({ page, isMobile }) => {
  await pair(page);
  // Something new is a ribbon in the book, and how many chats have it is said to whoever cannot see it.
  const book = rail(page, 'Chats'); await expect(book).toHaveAttribute('aria-label', 'Chats, 1 unread'); await expect(book.locator('.ribbon')).toBeVisible();
  await control({ message: 'I am at the gate' }); await expect(book).toHaveAttribute('aria-label', 'Chats, 2 unread');
  await book.click();
  await tab(page, 'chats').getByRole('button', { name: /Milo/ }).click(); const chat = tab(page, 'chat'); const field = chat.getByLabel('Message', { exact: true }); const send = chat.getByRole('button', { name: 'Send', exact: true });
  await expect(chat.locator('.said')).toContainText('I am at the gate');
  // Whoever wants no movement gets none.
  expect(await page.evaluate(() => document.getAnimations().filter((one) => one.playState === 'running').length)).toBe(0); await expect(chat.locator('.scene')).toHaveCount(0);
  await expect(book).toHaveAttribute('aria-label', 'Chats, 1 unread');
  // Over the talk there is no bar: a small box with the name, and three signs with nothing behind them.
  expect(await chat.locator('.top').evaluate((top) => { const { backgroundColor, boxShadow } = getComputedStyle(top); return [backgroundColor, boxShadow]; })).toEqual(['rgba(0, 0, 0, 0)', 'none']); for (const name of ['Call', 'Video', 'Chat settings']) expect(await chat.getByRole('button', { name, exact: true }).evaluate((one) => { const { backgroundColor, boxShadow, borderStyle } = getComputedStyle(one); return [backgroundColor, boxShadow, borderStyle]; })).toEqual(['rgba(0, 0, 0, 0)', 'none', 'none']);
  await field.fill('Coming'); await send.click();
  const last = chat.locator('.said-line').last(); await expect(last).toContainText('Coming'); await expect(last).toHaveClass(/is-mine/);
  // An answer to one message carries it.
  await chat.locator('.said-line').filter({ hasText: 'at the gate' }).locator('.bubble').click(); await choice(chat.locator('.said'), 'Answer').click();
  await field.fill('Which one?'); await send.click();
  await expect(chat.locator('.said-line').last().locator('.said-to')).toContainText('I am at the gate');
  // What is taken back is gone.
  await chat.locator('.said-line').last().locator('.bubble').click(); await choice(chat.locator('.said'), 'Delete for everyone').click(); await expect(chat.locator('.said')).not.toContainText('Which one?');
  // A voice: recorded, sent, and heard again from the chat.
  await chat.getByRole('button', { name: 'Add something' }).click(); await chat.locator('.signs').getByRole('button', { name: 'Voice' }).click();
  await expect(chat.locator('.recording')).toContainText('0:0'); await page.waitForTimeout(1500);
  await send.click();
  const voice = chat.locator('.said-line.is-mine .sound').last();
  await expect(voice.locator('.sound-clock')).toHaveText(/0:0[1-9]/);
  await voice.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => voice.locator('input').evaluate((line: HTMLInputElement) => Number(line.value))).toBeGreaterThan(0.2);
  if (!isMobile) await expect(tab(page, 'chats')).toBeVisible();
});

test('garden_tabs_fit_at_every_width', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a window that changes its size');
  await pair(page); await open(page, 'wallet/me/lists/chats');
  for (const width of [320, 340, 390, 600, 699, 700, 820, 875, 900, 1024, 1180, 1280, 1366, 1440, 1600, 1657, 1920, 2299, 2560, 3440]) for (const height of [560, 1000]) {
    await page.setViewportSize({ width, height }); await expect.poll(() => page.evaluate(() => [window.innerWidth, window.innerHeight].join())).toBe(`${width},${height}`); await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 40)))));
    const found = await page.evaluate(() => {
      const box = (element: Element) => { const { left, right, top, bottom } = element.getBoundingClientRect(); return { left, right, top, bottom }; };
      return { tabs: [...document.querySelectorAll('.tab.is-top')].map(box).sort((a, b) => a.left - b.left), panels: [...document.querySelectorAll('.tab.is-top .panel')].map(box), folds: [...document.querySelectorAll('.tab.is-top')].map((tab) => { const [a, b] = [box(tab), box(tab.querySelector('.fold svg') ?? tab)]; return (b.left + b.right) / 2 - (a.left + a.right) / 2; }), keys: [...document.querySelectorAll('.rail-key')].map(box), wide: document.documentElement.scrollWidth, over: Math.max(...[...document.querySelectorAll('.tab.is-top .scroll, .tab.is-top .open')].map((one) => one.scrollWidth - one.clientWidth)) };
    });
    const where = `${width} by ${height}: ${JSON.stringify(found)}`; const { cell, row, one: single, phone, tall, top } = plan(width, height); expect(found.wide, where).toBeLessThanOrEqual(width); expect(found.over, where).toBeLessThanOrEqual(0);
    // One tab where two do not fit beside the buttons, and every edge on a line of the grid.
    expect(found.tabs.length, where).toBe(single ? 1 : 2); for (const one of found.tabs) for (const [at, of] of [[one.left, cell], [one.right, cell], [one.top, row]]) expect(Math.abs((at / of) * 2 - Math.round((at / of) * 2)), where).toBeLessThan(0.05); for (const off of found.folds) expect(Math.abs(off), where).toBeLessThan(0.6);
    let end = phone ? 0 : Math.max(...found.keys.map((key) => key.right)); for (const one of found.tabs) { expect(one.left, where).toBeGreaterThanOrEqual(end - 0.5); expect(one.right - one.left, where).toBeGreaterThanOrEqual(Math.min(width - 1, 320)); expect(one.bottom, where).toBeLessThanOrEqual((top + tall) * row + 0.5); end = one.right; } for (const one of found.panels) expect(one.bottom, where).toBeLessThanOrEqual(height + 0.5);
    expect(end, where).toBeLessThanOrEqual(width + 0.5);
    // No button stands over another one, or outside the window.
    for (const [i, a] of found.keys.entries()) { expect(a.left >= -0.5 && a.right <= width + 0.5 && a.top >= -0.5 && a.bottom <= height + 0.5, where).toBe(true); for (const b of found.keys.slice(i + 1)) expect(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, where).toBe(true); }
  }
});

test('garden_chats_are_pinned_muted_named_and_blocked', async ({ page }) => {
  await pair(page); await open(page, 'chats'); const chats = tab(page, 'chats');
  // The pinned ones stand above the rest.
  const pinned = chats.getByRole('list', { name: 'Pinned' }); await expect(pinned.locator('.row')).toHaveCount(1); await expect(pinned).toContainText('Milo');
  // A row that is held is chosen, and what can be done with it stands in the head.
  await chats.getByRole('button', { name: /^Ines/ }).click({ button: 'right' }); const tools = chats.getByRole('toolbar'); await expect(tools.getByRole('button')).toHaveCount(4);
  await tools.getByRole('button', { name: 'Pin to the top' }).click(); await expect(pinned.locator('.row')).toHaveCount(2); await expect(tools).toHaveCount(0);
  await open(page, `chat=${(await session()).chat}`); const chat = tab(page, 'chat'); const gear = chat.getByRole('button', { name: 'Chat settings', exact: true }); const lines = chat.locator('.top .menu button');
  await gear.click(); await expect(lines).toHaveText(['Nickname', 'Mute', 'Mark as unread', 'Unpin', 'Block']);
  await choice(chat, 'Nickname').click(); await chat.getByLabel('Nickname').fill('Neighbour'); await chat.getByRole('button', { name: 'Save' }).click();
  await expect(chat.locator('.named')).toContainText('Neighbour');
  await gear.click(); await choice(chat, 'Mute').click(); await expect(lines).toHaveText(['1 hour', '8 hours', '1 day', 'Until I unmute it']);
  await choice(chat, '8 hours').click(); await expect(lines).toHaveCount(0); await gear.click(); await expect(choice(chat, 'Unmute')).toBeVisible();
  // Blocked, there is nothing to write and nobody to call, and one button that undoes it.
  await choice(chat, 'Block').click(); await expect(chat.getByLabel('Message', { exact: true })).toHaveCount(0); await expect(chat.getByRole('button', { name: 'Call', exact: true })).toHaveCount(0);
  await chat.getByRole('button', { name: 'Unblock' }).click(); await expect(chat.getByLabel('Message', { exact: true })).toBeVisible();
});

test('garden_list_is_filled_from_the_garden', async ({ page }) => {
  await pair(page); await open(page, 'lists'); const lists = tab(page, 'lists');
  await lists.getByLabel('New list').fill('Winter'); await lists.getByRole('button', { name: 'Make' }).click(); await expect(lists.locator('.row')).toHaveCount(2); await expect(lists).toContainText('Winter');
  await lists.getByRole('button', { name: /^Path/ }).click(); const list = tab(page, 'list'); await expect(list.locator('.small')).toHaveCount(1);
  await list.getByRole('button', { name: 'Choose from the garden' }).click(); await expect(list.locator('.small')).toHaveCount(3);
  const post = list.locator('.small').filter({ hasText: 'Who has the long ladder?' }); await post.getByRole('button', { name: 'Put into the list' }).click(); await expect(post.getByRole('button', { name: 'Take out of the list' })).toHaveAttribute('aria-pressed', 'true');
  await list.getByRole('button', { name: 'Done' }).click(); await expect(list.locator('.small')).toHaveCount(2);
  await list.getByRole('button', { name: 'What to do with this list' }).click(); await choice(list, 'Delete the list').click(); await expect(list).toHaveCount(0); await expect(lists).not.toContainText('Path');
});

test('garden_a_new_chat_begins_with_people', async ({ page }) => {
  await pair(page); await open(page, 'chats');
  await tab(page, 'chats').getByRole('button', { name: 'New chat' }).click(); const people = tab(page, 'people'); const begin = people.getByRole('button', { name: 'New chat' }); await expect(people.locator('.row')).toHaveCount(3); await expect(begin).toHaveCount(0);
  await people.getByRole('button', { name: /Ines/ }).click(); await people.getByRole('button', { name: /Milo/ }).click(); await expect(people.locator('.row.is-on')).toHaveCount(2);
  await begin.click();
  // The chat takes the place of the choosing.
  await expect(tab(page, 'chat').locator('.named')).toContainText('Ines, Milo'); await expect(page.locator('.tab.is-people')).toHaveCount(0);
});

test('garden_bud_is_given_in_the_tab_it_is_in', async ({ page }) => {
  await pair(page); await rail(page, 'Wallet').click(); const wallet = tab(page, 'wallet'); const people = await session();
  await expect(wallet.locator('.figure')).toHaveText('1,000BUD'); await expect(wallet.locator('.key-cell')).toHaveText(['Receive', 'Send']);
  await wallet.getByRole('button', { name: 'Receive', exact: true }).click(); await expect(wallet.getByRole('img', { name: 'Your address' })).toBeVisible(); await expect(wallet.locator('.copy')).toContainText(people.rosa.slice(0, 6));
  // Nothing opens for it: one line unfolds under the number, whom and how much.
  const tabs = await page.locator('.tab').count(); await wallet.getByRole('button', { name: 'Send', exact: true }).click(); const give = wallet.locator('form.give'); await expect(give.getByRole('radio')).toHaveCount(3); await expect(wallet.getByRole('img', { name: 'Your address' })).toHaveCount(0); expect(await page.locator('.tab').count()).toBe(tabs);
  const go = give.getByRole('button', { name: 'Send', exact: true }); await expect(go).toBeDisabled(); await give.getByRole('radio', { name: 'Milo' }).click(); await expect(give.getByRole('radio', { name: 'Milo' })).toHaveAttribute('aria-checked', 'true'); await expect(give.locator('.give-to')).toHaveText('Milo'); await expect(go).toBeDisabled();
  await give.getByLabel('Amount in BUD').fill('5'); await go.click(); await expect(wallet.getByRole('status').filter({ hasText: 'Sent' })).toBeVisible(); await expect(give).toHaveCount(0);
  // Whoever is no member has an address.
  await wallet.getByRole('button', { name: 'Send', exact: true }).click(); await give.getByRole('button', { name: 'Address', exact: true }).click(); await give.getByLabel('Address').last().fill('0x12'); await give.getByLabel('Amount in BUD').fill('5'); await expect(go).toBeDisabled(); await give.getByLabel('Address').last().fill(people.milo); await expect(go).toBeEnabled();
});

test('garden_is_a_validator_of_the_testnet', async ({ page }) => {
  await pair(page); await open(page, 'gardens'); const net = tab(page, 'gardens').getByRole('switch', { name: 'Validator in Budlum' }); await expect(net).toHaveAttribute('aria-checked', 'true'); await expect(tab(page, 'gardens').locator('.row.is-net')).toContainText('2 of 3 here');
  // Nowhere does the page say that it is still to come.
  await expect(page.locator('body')).not.toContainText(/not open|not yet open/i);
  await net.click(); await expect(net).toHaveAttribute('aria-checked', 'false'); expect(await asked()).toContain('testnet.exit'); await net.click(); await expect(net).toHaveAttribute('aria-checked', 'true');
});

test('garden_phone_confirms_while_the_app_is_not_in_front', async ({ page }) => {
  await control({ asks: true }); await pair(page); await open(page, 'keys'); const keys = tab(page, 'keys'); const show = keys.getByRole('button', { name: 'Show', exact: true }); const asking = keys.getByRole('alertdialog', { name: 'Waiting for your phone' });
  // The page waits beside the phone's notification, and is a way to it: nothing fails because the app is not on the screen.
  await show.click(); await expect(asking).toBeVisible(); await expect(asking).toContainText('Show the backup words'); await expect(asking).toContainText('Confirm it on your phone'); await expect(asking.getByRole('link', { name: 'Open the app', exact: true })).toHaveAttribute('href', /^intent:\/\/yes#Intent;scheme=budlum-garden;package=com\.budlum\.garden;end$/);
  await page.waitForTimeout(2600); await expect(asking).toBeVisible(); await expect(page.locator('.reason')).toHaveCount(0);
  await control({ says: 'yes' }); await expect(asking).toHaveCount(0); await expect(keys.locator('.key-words li').first()).toHaveText('word1'); await keys.getByRole('button', { name: 'Hide' }).click();
  // No is an answer too, and no fault.
  await show.click(); await expect(asking).toBeVisible(); await control({ says: 'no' }); await expect(asking).toHaveCount(0); await expect(show).toBeEnabled(); await expect(page.locator('.reason')).toHaveCount(0); await expect(keys.locator('.key-words li.is-free')).toHaveCount(24);
  // And whoever changes their mind on the page takes the question off the phone.
  await show.click(); await expect(asking).toBeVisible(); await asking.getByRole('button', { name: 'Cancel' }).click(); await expect(asking).toHaveCount(0); await expect.poll(asked).toContain('confirm.stop');
});

test('garden_search_begins_with_what_is_new', async ({ page }) => {
  await pair(page); await rail(page, 'Search').click(); const search = tab(page, 'search'); await expect(search.locator('.small')).toHaveCount(3);
  await search.getByRole('searchbox', { name: 'Search' }).fill('ladder'); await expect(search.locator('.small')).toHaveCount(1); await search.getByRole('searchbox', { name: 'Search' }).fill('ine'); await expect(search.locator('.rows')).toContainText('Ines');
  await search.getByRole('button', { name: 'Clear' }).click(); await search.getByRole('button', { name: 'Pictures' }).click(); await expect(search.locator('.small')).toHaveCount(1); await expect(search.locator('.small')).toContainText('The path');
  await search.getByRole('searchbox', { name: 'Search' }).fill('nothing of the kind'); await expect(search).toContainText('Nothing found');
});

test('garden_screens_show_every_state', async ({ page }) => {
  await pair(page);
  await control({ mode: 'empty' });
  await open(page, 'chats'); await expect(tab(page, 'chats')).toContainText('No chat yet'); await open(page, 'lists'); await expect(tab(page, 'lists')).toContainText('No list yet'); await open(page, 'words=3'); await expect(tab(page, 'words').locator('.word')).toHaveCount(0);
  await control({ mode: 'broken' });
  await open(page, 'node'); const node = tab(page, 'node');
  await expect(node.getByRole('alert')).toContainText('It took too long.');
  await control({ mode: 'ready' });
  await node.getByRole('button', { name: 'Try again' }).click();
  await expect(node.locator('.chain li').first()).toContainText('34');
  await control({ mode: 'slow' });
  await open(page, 'invite');
  await expect(tab(page, 'invite').getByRole('status', { name: 'One moment' })).toBeVisible();
  // The app went away: the page says so and is back by itself.
  await control({ mode: 'gone', reset: true }); await control({ mode: 'gone' });
  await expect(page.locator('.away')).toHaveText('The app is closed.');
  await control({ mode: 'ready' });
  await expect(page.locator('.away')).toBeHidden({ timeout: 15_000 });
});

/** Nothing sticks out of its place, and what a hand needs is large enough for it: with the room round it that also answers. */
const stands = (page: Page) => page.evaluate(() => {
  const out: string[] = []; const name = (one: Element) => `${one.tagName.toLowerCase()}.${one.className} ${one.getAttribute('aria-label') ?? one.textContent?.slice(0, 24) ?? ''}`;
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page scrolls sideways');
  for (const one of document.querySelectorAll('.tab.is-top :is(.scroll, .open)')) if (one.scrollWidth > one.clientWidth) out.push(`${name(one.closest('.tab') ?? one).slice(0, 40)} scrolls sideways`);
  for (const place of document.querySelectorAll('.tab.is-top')) { const box = place.getBoundingClientRect(); for (const one of place.querySelectorAll('button, a, input, textarea, strong, .bubble, .top, .title, .cube')) { if (one.closest('.garden-sr, [hidden]')) continue; const { left, right, width, height } = one.getBoundingClientRect(); if (width && height && (left < box.left - 1 || right > box.right + 1)) out.push(`${name(one)} leaves its tab`); } }
  for (const one of document.querySelectorAll('.tab.is-top button, .tab.is-top a, .rail button')) { const { width, height } = one.getBoundingClientRect(); if (!width || !height) continue; const after = getComputedStyle(one, '::after'); const more = after.content !== 'none' && after.position === 'absolute'; const by = (side: 'left' | 'right' | 'top' | 'bottom') => (more ? Math.max(0, -parseFloat(after[side]) || 0) : 0);
    // The three cubes of the colours are each a cell of the grid, side by side as on his pages.
    const [wide, high] = [width + by('left') + by('right'), height + by('top') + by('bottom')]; if ((wide < (one.matches('.choose-cube') ? 21 : 23.5) || high < 23.5) && !one.closest('.room, .said-line')) out.push(`${name(one)} is ${Math.round(wide)} by ${Math.round(high)}`); }
  return out;
});

test('garden_holds_the_longest_and_the_most', async ({ page }) => {
  test.slow(); await control({ crowd: 90 }); await control({ extreme: true }); await pair(page); const people = await session();
  const all = [...TABS.map(([path, kind]) => [path, kind]), [`member=${people.milo}`, 'member'], [`chat=${people.chat}`, 'chat']];
  await expect(garden(page).locator('.post').first()).toBeVisible(); expect(await stands(page), 'the garden').toEqual([]);
  for (const [path, kind] of all) { await open(page, path); await expect(tab(page, kind)).toBeVisible(); await page.waitForTimeout(120); expect(await stands(page), path).toEqual([]); }
  // Ninety-four are in it: they are all found.
  await open(page, 'people'); await expect(tab(page, 'people').locator('.row')).toHaveCount(94); await tab(page, 'people').getByRole('textbox', { name: 'Search people' }).fill('Somebody 88'); await expect(tab(page, 'people').locator('.row')).toHaveCount(1);
});

for (const ground of ['dark', 'colored', 'light']) for (const ink of ground === 'light' ? ['dark', 'colored'] : ground === 'dark' ? ['light', 'colored'] : ['light', 'dark']) {
  test(`garden_is_readable_and_fits_in_${ground}_written_in_${ink}`, async ({ page }) => {
    test.slow();
    const look = async (where: string) => {
      await page.waitForTimeout(300);
      // How large a target is, `stands` measures with the room round it that answers too; the rule knows only the box that is drawn.
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).disableRules(['target-size']).analyze();
      expect.soft(violations.map((one) => `${where}: ${one.id} ${one.nodes.map((node) => `${node.target.join(' ')} ${node.any[0]?.message ?? ''}`).join(', ')}`)).toEqual([]);
      expect.soft(await stands(page), where).toEqual([]);
    };
    await pair(page); await open(page, 'settings'); await stand(page, ground); const html = page.locator('html');
    for (let i = 0; i < 3 && await html.getAttribute('data-ink') !== ink; i++) { await cube(page, 'Colour of the writing').click(); await stand(page, ground); } await expect(html).toHaveAttribute('data-ink', ink); const people = await session();
    await open(page, 'garden'); await expect(card(page, 'The first tomatoes')).toBeVisible(); await look('the garden');
    for (const [path, kind, text] of [...TABS, [`member=${people.milo}`, 'member', 'Night shifts'], [`chat=${people.chat}`, 'chat', 'wheelbarrow']]) { await open(page, path); await expect(tab(page, kind)).toContainText(text); await look(path); }
    await open(page, 'wallet'); await tab(page, 'wallet').getByRole('button', { name: 'Send', exact: true }).click(); await look('giving');
    await open(page, `chat=${people.chat}`); await tab(page, 'chat').getByRole('button', { name: 'Chat settings', exact: true }).click(); await look('a menu');
    await control({ asks: true }); await open(page, 'keys'); await tab(page, 'keys').getByRole('button', { name: 'Show', exact: true }).click(); await expect(page.locator('.asking')).toBeVisible(); await look('asking');
  });
}

test('garden_call_carries_sound_and_picture_as_qr_codes', async ({ page, isMobile }) => {
  test.slow();
  await page.addInitScript(() => {
    const heard = window as unknown as { heard: number }; heard.heard = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...at: []) { heard.heard += 1; return start.apply(this, at); };
  });
  const heard = () => page.evaluate(() => (window as unknown as { heard: number }).heard); const call = tab(page, 'call');
  const goesOn = async () => {
    // The stand-in sends back what it is sent, so what is heard and seen here went both ways, each piece as the codes the app made of it.
    await expect(call.locator('.stage-picture canvas')).toBeVisible(); await expect(call.locator('.stage-own canvas')).toBeVisible();
    await expect(call.locator('.named-sub')).toContainText(/0:0[2-9]/);
    const before = await heard();
    expect(before).toBeGreaterThan(10);
    await expect.poll(heard).toBeGreaterThan(before + 20); expect(await asked()).toEqual(expect.arrayContaining(['call.push', 'call.next']));
    // Everything that can be done stands beside the name; nothing at the foot, and nothing over the picture.
    const [stage, signs] = [await call.locator('.stage').boundingBox(), await call.locator('.top-signs').boundingBox()]; if (!stage || !signs) throw new Error('no call'); const place = await call.locator('.panel').boundingBox(); expect(await call.locator('.low, .stage button').count()).toBe(0); expect(signs.y + signs.height).toBeLessThan((place?.y ?? 0) + 90);
    await call.getByRole('button', { name: 'Mute', exact: true }).click(); await expect(call.getByRole('button', { name: 'Unmute' })).toBeVisible();
    await call.getByRole('button', { name: 'Hide yourself' }).click(); await expect(call.locator('.stage-own')).toHaveCount(0);
  };
  await pair(page); const people = await session();
  await open(page, `chats/chat=${people.chat}`); const chat = tab(page, 'chat'); await chat.getByRole('button', { name: 'Video', exact: true }).click(); await expect(call).toBeVisible();
  await goesOn();
  // It stands in a tab, and one goes on writing beside it.
  if (!isMobile) {
    await expect(chat).toBeVisible(); await chat.getByLabel('Message', { exact: true }).fill('I see you'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); await expect(chat.locator('.said-line').last()).toContainText('I see you'); await expect(call).toBeVisible();
    // The screen is shown the same way.
    await call.getByRole('button', { name: 'Show your screen' }).click(); await expect(call.locator('.stage-own.is-screen canvas')).toBeVisible(); await expect(call.locator('.stage-picture.is-screen canvas')).toBeVisible(); await call.getByRole('button', { name: 'Hide your screen' }).click();
  }
  // Another tab over it does not end it; closing it does, and so does the button it came out of.
  await call.getByRole('button', { name: 'Unmute' }).click(); await rail(page, 'Wallet').click(); if (!isMobile) await rail(page, 'Search').click(); const before = await heard(); await expect.poll(heard).toBeGreaterThan(before + 5);
  await rail(page, 'Chats').click(); await expect(page.locator('.tab.is-call')).toHaveCount(0); await expect.poll(asked).toContain('call.end');
  // And the other way round: Milo calls.
  await control({ event: { type: 'ring', session: 'a call of his', from: people.milo, with: [people.rosa, people.milo], video: true } });
  await expect(call.locator('.named')).toContainText('Is calling'); await call.getByRole('button', { name: 'Answer', exact: true }).click();
  await goesOn(); await call.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0);
});

test('garden_call_without_a_camera_is_flowers_that_talk', async ({ page }) => {
  await pair(page); const people = await session(); await open(page, `chat=${people.chat}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); const call = tab(page, 'call');
  await expect(call.locator('.stage-garden')).toHaveAttribute('data-people', '2'); await expect(call.locator('.stage-picture, .stage-own')).toHaveCount(0); await expect(call.locator('.named-sub')).toContainText(/0:0[1-9]/); await call.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0); await expect(tab(page, 'chat')).toBeVisible();
});

/**
 * The page beside its frame in the design file. Both are reduced to a coarse
 * grey grid and compared cell by cell, so the lettering does not count, and
 * where things stand and how dark they are does.
 */
test('garden_screens_match_figma', async ({ page, isMobile }) => {
  test.slow();
  const map = JSON.parse(await readFile(root + 'docs/garden/figma-map.json', 'utf8')) as { frames: Record<string, { png: string; tabs?: string }> };
  const size = isMobile ? 'phone' : 'desktop'; const names = { light: 'Beyaz', dark: 'Siyah', colored: 'Renkli' } as const;
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await control({ reset: true, turkish: true });
  await pair(page); await open(page, 'settings'); await page.getByRole('radio', { name: 'T\u00fcrk\u00e7e' }).click();
  for (const ground of ['light', 'dark', 'colored'] as const) {
    const frames = Object.entries(map.frames).filter(([key, frame]) => key.endsWith(`/${size}/${ground}`) && frame.tabs !== undefined); if (!frames.length) continue;
    await open(page, 'settings'); await page.getByRole('radio', { name: names[ground], exact: true }).click(); await expect(page.locator('html')).toHaveAttribute('data-ground', ground);
    for (const [name, frame] of frames) {
      await open(page, (frame.tabs ?? '').replaceAll('CHAT', (await session()).chat).replaceAll('MEMBER', (await session()).milo)); await expect(frame.tabs ? page.locator('.tab.is-top').first() : page.locator('.column')).toBeVisible(); await page.waitForTimeout(700);
      const pictures = [(await page.screenshot({ animations: 'disabled' })).toString('base64'), (await readFile(root + frame.png)).toString('base64')];
      const [far, alike] = await page.evaluate(async ([a, b]) => {
        const grid = async (data: string) => {
          const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = 24; canvas.height = 24;
          const context = canvas.getContext('2d'); if (!context) return [];
          context.imageSmoothingQuality = 'high'; context.drawImage(image, 0, 0, 24, 24);
          const { data: pixels } = context.getImageData(0, 0, 24, 24);
          return Array.from({ length: 576 }, (_, i) => (pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2]) / 3);
        };
        const [x, y] = [await grid(a), await grid(b)]; const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
        const [mx, my] = [mean(x), mean(y)]; let both = 0; let one = 0; let two = 0;
        for (let i = 0; i < x.length; i++) { both += (x[i] - mx) * (y[i] - my); one += (x[i] - mx) ** 2; two += (y[i] - my) ** 2; }
        return [mean(x.map((value, i) => Math.abs(value - y[i]))), both / Math.sqrt(one * two || 1)];
      }, pictures as [string, string]);
      expect.soft(far, `${name} differs from its frame by ${far.toFixed(1)} grey levels a cell`).toBeLessThan(10);
      expect.soft(alike, `${name} is not laid out like its frame (${alike.toFixed(2)})`).toBeGreaterThan(0.7);
    }
  }
});
