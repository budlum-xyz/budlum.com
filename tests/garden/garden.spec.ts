/**
 * The Garden page in a browser, with a stand-in for the app on the other side
 * of the loopback address (fake-node.mjs): what a user does, and what they
 * see of it. Most of it runs on a wide screen and on a phone.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { NEEDS } from '../../src/garden/release';
import { plan } from '../../src/garden/tabs';
import { readRecipe } from '../../src/soon/recipe';
import { CODE, INVITE, LAND, NOBODYS, NOW, SECRET } from './fake-node.mjs';
import { APP, asked, control, key, more, open, pair, phone, post, root, said, seen, stand, tab, uploads, withApp, type Phone } from './page';
import { PHOTOGRAPH, WRITTEN } from './photographs';

withApp();

/** Every tab, by its address, and something that is only in it. */
const tabs = ({ chain, second, chat, milo }: Phone): [path: string, kind: string, text: string][] => [
  ['wallet', 'wallet', '1,000'], ['search', 'search', ''], ['mix', 'mix', 'The stones for the path'], ['lists', 'lists', 'Garden jobs'], [`list=${chain}.6`, 'list', 'The first tomatoes'], [`pick=${chain}.3`, 'pick', 'Garden jobs'], [`words=${chain}.3`, 'words', 'I bring the tea.'], ['write', 'write', 'The workshop'],
  ['me', 'me', 'Tomatoes, mostly'], ['edit', 'edit', 'Save'], ['settings', 'settings', 'Start with the device'], ['keys', 'keys', 'They bring you back'], ['restore', 'restore', '0 / 24'], ['space', 'space', '2.6'], [`blocks=${chain}`, 'blocks', '48,216'], ['blocks=budlum', 'blocks', '4 / 4'],
  ['chats', 'chats', 'Found the ladder'], [`group=${chain}`, 'group', 'Who has the long ladder?'], [`group=${second}`, 'group', 'The saw is sharp again.'], [`about=${chain}`, 'about', 'Leave the group'], [`invite=${chain}`, 'invite', `budlum.com/g#${CODE}`], ['found', 'found', 'Start'], ['join', 'join', 'Not now'],
  [`chat=${chain}.${chat}`, 'chat', 'They piled the stones'], [`person=${chain}.${milo}`, 'person', 'Night shifts and bread'],
];

test('garden_web_stores_nothing', async ({ page, context }) => {
  await pair(page);
  // The secret left the address bar and the history at once.
  expect(page.url()).not.toContain(SECRET);
  for (const [path, kind] of tabs(await phone())) { await open(page, path); await expect(tab(page, kind)).toBeVisible(); }
  await open(page, 'settings'); const settings = tab(page, 'settings'); await stand(page, 'light', 'dark');
  await settings.getByRole('button', { name: 'Colour ring' }).click(); await settings.getByRole('slider', { name: 'Colour', exact: true }).press('ArrowRight');
  await settings.getByRole('button', { name: /^Language/ }).click(); await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
  await settings.getByRole('button', { name: /^Dil/ }).click(); await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await settings.getByRole('button', { name: 'Backup words' }).click(); await tab(page, 'keys').getByRole('button', { name: 'Show', exact: true }).click();
  await expect(tab(page, 'keys').locator('li')).toHaveCount(24); await expect(tab(page, 'keys').locator('li').first()).toContainText('word1');
  const kept = await page.evaluate(async () => ({
    databases: (await indexedDB.databases()).length, local: localStorage.length, session: sessionStorage.length, cookie: document.cookie, caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length, files: await (async () => { let n = 0; for await (const _ of (await navigator.storage.getDirectory() as unknown as { keys(): AsyncIterable<string> }).keys()) n += 1; return n; })(),
  }));
  expect(kept).toEqual({ databases: 0, local: 0, session: 0, cookie: '', caches: 0, workers: 0, files: 0 });
  expect(await context.cookies()).toEqual([]);
  // The app remembers how it looks, and a page that is loaded again knows nothing.
  await page.goto('garden/'); await page.reload();
  await expect(page.locator('.page.is-entry')).toBeVisible(); await expect(page.locator('html')).toHaveAttribute('data-ground', 'dark');
  await pair(page);
  await expect(page.locator('html')).toHaveAttribute('data-ground', 'light'); expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--hue'))).toBe('108');
});

test('garden_web_connects_only_to_loopback', async ({ page, baseURL }) => {
  const hosts = new Set<string>();
  page.on('request', (request) => { if (!/^(?:blob|data):/.test(request.url())) hosts.add(new URL(request.url()).host); });
  page.on('websocket', (socket) => hosts.add(new URL(socket.url()).host));
  await pair(page);
  for (const [path, kind, text] of tabs(await phone())) { await open(page, path); await expect(tab(page, kind)).toContainText(text); }
  expect([...hosts].sort()).toEqual([new URL(baseURL ?? 'http://127.0.0.1:8787/').host, '127.0.0.1:47613'].sort());
});

test('garden_waits_for_the_user_before_it_reaches_for_the_app', async ({ page }) => {
  const state = (value: string) => page.addInitScript((word) => Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: word }) } }), value);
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
  await expect(page.locator('.one h1')).toHaveText('Your browser does not allow it'); await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(reached).toEqual([]);
});

/** A computer that has the app, and what it is asked to open. */
async function computer(page: Page) { await page.route('**/garden/release.json', (route) => route.fulfill({ json: { ...release('1.3.1'), desktop: windows('1.3.1') } })); }
test('garden_a_computer_connects_the_tab_that_asked', async ({ page, context, isMobile }) => {
  test.skip(isMobile, 'a phone opens the page'); await computer(page); await page.goto('garden/#invite=budlum-com-plays'); const join = page.locator('.entry-ways a[href^="budlum-garden://pair"]'); await expect(join).toHaveAttribute('href', 'budlum-garden://pair?invite=budlum-com-plays');
  // It says that it waits, and goes in from there: the same tab, and no other one.
  await join.click(); await expect(page.locator('.one h1')).toHaveText('Waiting for the app'); await page.waitForTimeout(1600); await expect(page.locator('.one h1')).toHaveText('Waiting for the app'); await control({ lets: true }); await expect(page.locator('.garden.is-inside')).toBeVisible(); const { chain } = await phone(); await expect.poll(() => hash(page)).toBe(`#/d.land=${chain}`); await expect(page.locator('.play')).toBeVisible(); expect(context.pages()).toHaveLength(1); expect(page.url()).not.toContain(SECRET);
  // Whoever does not want to wait is where they were. The browser asks whether the app may be opened, and takes no mouse meanwhile.
  await page.goto('about:blank'); await page.goto('garden/'); await join.click(); await page.getByRole('button', { name: 'Cancel' }).dispatchEvent('click'); await expect(page.locator('.page.is-entry')).toBeVisible();
});

test('garden_a_tab_the_app_opened_hands_over_to_the_one_that_waits', async ({ page, context, isMobile }) => {
  test.skip(isMobile, 'a phone opens the page'); await control({ lets: 'old' }); await computer(page); await page.goto('garden/'); await page.locator('.entry-ways a[href^="budlum-garden://pair"]').click(); await expect(page.locator('.one h1')).toHaveText('Waiting for the app');
  const other = await context.newPage(); await other.goto(`garden/#paired=${SECRET}`).catch(() => undefined); const ask = page.getByRole('button', { name: 'Continue', exact: true }); const inside = page.locator('.garden.is-inside'); await expect(inside.or(ask).first()).toBeVisible(); if (await ask.isVisible()) await ask.dispatchEvent('click'); await expect(inside).toBeVisible();
});

test('garden_two_tabs_are_open_at_once', async ({ page, context }) => {
  await pair(page); const other = await context.newPage(); await other.goto('garden/'); const ask = other.getByRole('button', { name: 'Continue', exact: true }); const inside = other.locator('.garden.is-inside'); await expect(inside.or(ask).first()).toBeVisible(); if (await ask.isVisible()) await ask.click(); await expect(inside).toBeVisible();
  await open(other, 'wallet'); await expect(tab(other, 'wallet')).toContainText('1,000'); await page.bringToFront(); await open(page, 'me'); await expect(tab(page, 'me')).toContainText('Tomatoes, mostly'); await expect(page.locator('.garden.is-inside')).toBeVisible();
  // One that is closed takes nothing from the other.
  await page.close(); await open(other, 'me'); await expect(tab(other, 'me')).toContainText('Tomatoes, mostly');
});

/** What the computer of these tests says it is, and its file. */
const windows = (version: string) => ({ version, files: [{ system: 'windows', kind: 'exe', file: `budlum-garden-${version}-windows-x64.exe`, bytes: 31_457_280, sha256: 'a'.repeat(64) }] });
const release = (version: string) => ({ published: true, version, file: `budlum-garden-${version}.apk`, bytes: 21_500_000, sha256: 'a'.repeat(64), certificate: 'b'.repeat(64) });

test('garden_download_is_one_click', async ({ page, isMobile }) => {
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: release('9.9.9') }));
  await page.route('**/garden/budlum-garden-9.9.9.apk', (route) => route.fulfill({ body: Buffer.from('PK\u0003\u0004 a stand-in for a signed release'), contentType: 'application/vnd.android.package-archive' }));
  await page.goto('garden/');
  const link = page.getByRole('link', { name: isMobile ? 'Download' : 'Download the file', exact: true });
  await expect(link).toHaveAttribute('title', /9\.9\.9/);
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  expect(download.suggestedFilename()).toBe('budlum-garden-9.9.9.apk');
  // Whoever is at a computer takes the page to their phone, and is offered no app that is not there. On a phone the code is for somebody else.
  await expect(page.getByRole('img', { name: 'Code that opens this page on a phone' })).toBeVisible(); await expect(page.locator('.entry-code')).toContainText(isMobile ? 'Touch the file when it has arrived' : 'Scan it with your phone'); await page.reload(); await expect(page.locator('.entry-code')).toContainText(isMobile ? 'Show it to a friend' : 'Scan it with your phone'); await expect(page.locator('a[href^="intent:"]')).toBeVisible({ visible: isMobile });
});

test('garden_computer_is_offered_its_own_app', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has its own'); const sha256 = 'ab'.repeat(32); const file = (system: string, kind: string, end: string) => ({ system, kind, file: `budlum-garden-9.9.9-${end}`, bytes: 31_457_280, sha256 });
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { published: false, desktop: { version: '9.9.9', files: [file('windows', 'exe', 'windows-x64.exe'), file('macos', 'dmg', 'macos-universal.dmg'), file('linux', 'AppImage', 'linux-x64.AppImage'), file('linux', 'deb', 'linux-x64.deb')] } } }));
  const ways = page.locator('.entry-ways');
  for (const [platform, name, end, others] of [['Windows NT 10.0; Win64; x64', 'Windows', 'windows-x64.exe', ['macOS', 'Linux']], ['Macintosh; Intel Mac OS X 10_15_7', 'macOS', 'macos-universal.dmg', ['Windows', 'Linux']], ['X11; Linux x86_64', 'Linux', 'linux-x64.AppImage', ['.deb', 'Windows', 'macOS']]] as const) {
    await page.addInitScript((said) => { Object.defineProperty(navigator, 'userAgent', { get: () => `Mozilla/5.0 (${said}) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36`, configurable: true }); }, platform);
    await page.goto(`garden/?for=${name}#${CODE}`); await page.reload();
    await expect(ways.getByRole('link', { name: `Download for ${name}`, exact: true })).toHaveAttribute('href', new RegExp(`/garden/budlum-garden-9\\.9\\.9-${end.replace(/\./g, '\\.')}$`));
    await expect(ways.getByRole('link', { name: 'Join', exact: true })).toHaveAttribute('href', `budlum-garden://pair?invite=${CODE}`);
    await expect(ways.getByRole('navigation', { name: 'For other systems' }).getByRole('link')).toHaveText([...others]);
  }
});

test('garden_file_that_is_not_signed_says_how_it_is_opened', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has its own'); let unsigned = true; const file = (system: string, kind: string, end: string) => ({ system, kind, file: `budlum-garden-9.9.9-${end}`, bytes: 31_457_280, sha256: 'ab'.repeat(32), ...(unsigned && { unsigned }) });
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { published: false, desktop: { version: '9.9.9', files: [file('windows', 'exe', 'windows-x64.exe'), file('macos', 'dmg', 'macos-universal.dmg')] } } })); await page.route('**/garden/budlum-garden-9.9.9-*', (route) => route.fulfill({ body: Buffer.from('a stand-in'), contentType: 'application/octet-stream' }));
  const code = page.locator('.entry-code'); await page.setViewportSize({ width: 1366, height: 650 });
  for (const [platform, name, how] of [['Windows NT 10.0; Win64; x64', 'Windows', 'Run anyway'], ['Macintosh; Intel Mac OS X 10_15_7', 'macOS', 'Open Anyway']] as const) {
    await page.addInitScript((said) => { Object.defineProperty(navigator, 'userAgent', { get: () => `Mozilla/5.0 (${said}) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36`, configurable: true }); }, platform);
    for (const now of [true, false]) {
      unsigned = now; await page.goto('garden/'); await expect(code).toContainText('Scan it with your phone'); await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: `Download for ${name}`, exact: true }).click()]);
      if (!now) { await expect(code).toContainText('Scan it with your phone'); continue; }
      await expect(code).toContainText(how); await expect(code.locator('.code')).toHaveCount(0); const [text, ways] = await Promise.all([code.locator('p').boundingBox(), page.locator('.entry-ways').boundingBox()]); expect(text!.y + text!.height).toBeLessThanOrEqual(ways!.y + 0.5);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}.png` });
    }
  }
});

test('garden_app_is_offered_on_the_first_screen', async ({ page, isMobile }) => {
  const file = { system: 'linux', kind: 'deb', file: 'budlum-garden-9.9.9-linux-x64.deb', bytes: 33_507_212, sha256: 'ab'.repeat(32) }; await page.route('**/garden/release.json', (route) => route.fulfill({ json: { ...release('9.9.9'), desktop: { version: '9.9.9', files: [file] } } }));
  // What browsers with their bars leave of common phones, and of a laptop's low window.
  for (const [width, height] of isMobile ? [[412, 892], [412, 839], [412, 730], [393, 660], [390, 664], [360, 640], [360, 612], [360, 560], [320, 500]] : [[1920, 1080], [1440, 900], [1440, 780], [1366, 650], [1280, 640]]) {
    await page.setViewportSize({ width, height }); await page.goto('garden/'); const get = page.locator('.entry-ways a[download]').first(); const where = `${width} by ${height}`; await expect(get, where).toBeInViewport({ ratio: 1 });
    const boxes = await page.locator('.entry-name, .entry-code, .entry-ways').evaluateAll((all) => all.map((one) => { const { top, bottom } = one.getBoundingClientRect(); return [top, bottom]; })); for (let i = 1; i < boxes.length; i++) expect(boxes[i][0], where).toBeGreaterThanOrEqual(boxes[i - 1][1] - 0.5);
    expect(await page.evaluate(() => Math.max(...[...document.querySelectorAll('.entry-ways')].map((one) => one.getBoundingClientRect().bottom + scrollY)) <= document.documentElement.scrollHeight + 1), where).toBe(true);
  }
});

test('garden_computer_without_a_file_of_its_own_gets_the_phones', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has its own'); const file = { system: 'linux', kind: 'deb', file: 'budlum-garden-9.9.9-linux-x64.deb', bytes: 33_507_212, sha256: 'ab'.repeat(32) }; await page.route('**/garden/release.json', (route) => route.fulfill({ json: { ...release('9.9.9'), desktop: { version: '9.9.9', files: [file] } } }));
  await page.addInitScript(() => { Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36' }); });
  await page.goto('garden/'); const ways = page.locator('.entry-ways'); await expect(ways.getByRole('link', { name: 'Download for Android', exact: true })).toHaveAttribute('href', /budlum-garden-9\.9\.9\.apk$/); await expect(ways.getByRole('link')).toHaveText(['Download for Android', 'Linux']);
});

test('garden_invite_leads_through_the_app_into_the_garden', async ({ page, isMobile }) => {
  await page.goto(`garden/#invite=${INVITE}`);
  await expect(page.locator('.entry-name')).toContainText('Kiraz Street'); await expect(page.locator('.entry-name')).toContainText('You are invited');
  if (isMobile) await expect(page.locator('.entry-ways a[href^="intent://pair"]')).toHaveAttribute('href', new RegExp(`^intent://pair\\?invite=${INVITE}#Intent;scheme=budlum-garden;package=com\\.budlum\\.garden;`));
  await control({ closed: true });
  await page.goto('about:blank');
  await pair(page, `&invite=${INVITE}`);
  const join = tab(page, 'join'); await expect(join).toContainText('Kiraz Street');
  await join.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(tab(page, 'group')).toContainText('Found the ladder'); await expect(page.locator('.tab.is-join')).toHaveCount(0);
});

test('garden_invite_is_twelve_letters', async ({ page, isMobile }) => {
  // The link can be read aloud, and leads to the garden's own page; what is typed small is read as well.
  await page.goto(`g/#${CODE.toLowerCase()}`);
  await expect(page.locator('.entry-name')).toContainText('You are invited');
  if (isMobile) await expect(page.locator('.entry-ways a[href^="intent://pair"]')).toHaveAttribute('href', new RegExp(`^intent://pair\\?invite=${CODE}#Intent;`));
  // A code nobody answers to says so, and nothing else changes.
  await control({ closed: true }); await page.goto('about:blank'); await pair(page, `&invite=${NOBODYS}`);
  const join = tab(page, 'join'); await join.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(join.getByRole('alert')).toHaveText('No device answers to this code. The one that invited you has to be on.');
  await join.getByRole('button', { name: 'Not now' }).click(); await expect(page.locator('.tab.is-join')).toHaveCount(0);
  // Typed or pasted, as a link or as its letters, it is the same invite.
  await page.getByRole('button', { name: 'I have an invite' }).click();
  await join.getByLabel('Invite link').fill(`https://budlum.com/g#${CODE}`); await join.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(tab(page, 'group')).toContainText('Found the ladder');
});

test('garden_asks_for_a_newer_app', async ({ page, isMobile }) => {
  await control({ version: '1.0.0' });
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: release('1.0.0') }));
  const enter = async () => { await page.goto('about:blank'); await page.goto(`garden/#paired=${SECRET}`); const ask = page.getByRole('button', { name: 'Continue', exact: true }); await expect(old.or(ask).first()).toBeVisible(); if (await ask.isVisible()) await ask.click(); }; const old = page.locator('.one h1', { hasText: 'Update your app' });
  await enter(); await expect(old).toBeVisible(); await expect(page.locator('.one')).toContainText('The new version is on its way'); await expect(page.locator('.garden.is-inside')).toHaveCount(0);
  expect(await asked()).toEqual([]);
  // Nobody is offered the older one either.
  await page.goto('about:blank'); await page.goto('garden/'); await expect(page.locator('.entry-ways')).toContainText('on its way'); await expect(page.locator('a[download]')).toHaveCount(0);
  // The site has it: one touch away.
  await page.unroute('**/garden/release.json'); await page.route('**/garden/release.json', (route) => route.fulfill({ json: { ...release(NEEDS), desktop: windows(NEEDS) } }));
  await enter(); await expect(page.locator('.one a[download]')).toHaveAttribute('href', new RegExp(`budlum-garden-${NEEDS.replaceAll('.', '\\.')}${isMobile ? '' : '-windows-x64'}\\.${isMobile ? 'apk' : 'exe'}$`));
});

test('garden_begins_with_a_name', async ({ page }) => {
  await control({ closed: true }); await pair(page);
  // There is a flower that is not open yet, and two ways to go on.
  await expect(tab(page, 'begin').getByRole('button')).toHaveText(['Start a group', 'I have an invite']); await tab(page, 'begin').getByRole('button', { name: 'Start a group' }).click();
  await page.getByLabel('Name of the group').fill('Allotment'); await page.getByRole('button', { name: 'Start', exact: true }).click();
  const group = tab(page, 'group'); await expect(group.getByRole('button', { name: 'Allotment', exact: true })).toBeVisible(); await expect(page.locator('.tab.is-found')).toHaveCount(0);
  // Whoever founded it is the one flower in it, and can let others in.
  await expect(group.getByRole('img', { name: 'Allotment, 1 person' })).toBeVisible(); await group.getByRole('button', { name: 'Allotment', exact: true }).click();
  await expect(tab(page, 'about').locator('.lines').first()).toHaveText(/Rosa\s*You/); await tab(page, 'about').getByRole('button', { name: 'Invite' }).click(); await expect(tab(page, 'invite')).toContainText('budlum.com/g#');
});

test('garden_has_five_buttons_where_the_design_has_them', async ({ page, isMobile }) => {
  await pair(page);
  const keys = page.locator('.rail .key'); await expect(keys).toHaveCount(5);
  expect(await keys.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))).toEqual(['Wallet', 'Search', 'Blender', 'USB', 'Dictionary, 1 unread']);
  const view = page.viewportSize() ?? { width: 0, height: 0 }; const { cell, row, keys: places } = plan(view.width, view.height);
  const at = await keys.evaluateAll((all) => all.map((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return { x, y, width, height }; }));
  // Each stands in two by two cubes that are missing for it, large enough for a finger, and its sign in the middle of them.
  for (const [i, of] of (['s', 'q', 'b', 'u', 'd'] as const).entries()) { const [c, r] = places[of]; expect(at[i].x).toBeCloseTo(c * cell, 0); expect(at[i].y).toBeCloseTo(r * row, 0); expect(at[i].width).toBeGreaterThanOrEqual(cell * 2 - 0.5); expect(at[i].height).toBeCloseTo(row * 2, 0); expect(at[i].height).toBeGreaterThanOrEqual(42); }
  for (const sign of await page.locator('.rail .key .duo').all()) expect((await sign.boundingBox())?.width).toBeLessThan(cell * 1.4);
  if (isMobile) {
    // The sparkle stands in the left corner above, the glass in the right one, and B, U and D with a cube between them in the middle below.
    expect(at[0].x).toBeLessThan(60); expect(at[0].y).toBeLessThan(60); expect(at[1].x).toBeGreaterThan(view.width - 90); expect(at[1].y).toBeLessThan(60);
    for (const one of at.slice(2)) expect(one.y).toBeGreaterThan(view.height - 90);
    expect(at[3].x - at[2].x).toBeCloseTo(cell * 3, 0); expect(at[4].x - at[3].x).toBeCloseTo(cell * 3, 0); expect(at[3].x + cell).toBeCloseTo(view.width / 2, 0);
  } else { for (const one of at) expect(one.x).toBeLessThan(cell * 4); expect(at[2].y - at[1].y).toBeGreaterThan((at[1].y - at[0].y) * 2); expect(at[3].y - at[2].y).toBeCloseTo(row * 3, 0); }
  // Nothing lies behind them, and there is no line round them.
  for (const one of [page.locator('.rail'), keys.first()]) expect(await one.evaluate((bar) => { const { backgroundColor, backgroundImage, boxShadow, borderTopWidth } = getComputedStyle(bar); return [backgroundColor, backgroundImage, boxShadow, borderTopWidth]; })).toEqual(['rgba(0, 0, 0, 0)', 'none', 'none', '0px']);
});

test('garden_buttons_are_edges_at_rest_and_a_soft_body_when_pressed', async ({ page }) => {
  await pair(page);
  for (const [name, kind, sign, on] of [['Wallet', 'wallet', 'sparkle', 'cross'], ['Search', 'search', 'lens', 'lens'], ['Blender', 'mix', 'blender', 'blender'], ['USB', 'me', 'usb', 'usb'], ['Dictionary', 'chats', 'book', 'book']]) {
    const one = key(page, name); await expect(one).toHaveAttribute('aria-expanded', 'false');
    await expect(one.locator('.duo-rest')).toHaveCSS('opacity', '1'); await expect(one.locator('.duo-on')).toHaveCSS('opacity', '0'); await expect(one.locator(`.duo-rest[data-sign='${sign}']`)).toHaveCount(1); await expect(one.locator(`.duo-on[data-pressed='${on}']`)).toHaveCount(1);
    // One sees through it while it rests; pressed there is no line, but light and shade.
    expect(await one.locator('.duo-rest path').evaluateAll((all) => all.filter((path) => { const { fill } = getComputedStyle(path); return path.matches('.sign-body') && fill !== 'none' && !fill.endsWith(', 0)'); }).length)).toBe(0); expect(await one.locator('.duo-on path').evaluateAll((all) => all.every((path) => path.getAttribute('filter')?.startsWith('url(#light') === true && getComputedStyle(path).stroke !== getComputedStyle(document.body).color))).toBe(true);
    await one.click(); await expect(tab(page, kind)).toBeVisible(); await expect(one).toHaveAttribute('aria-expanded', 'true'); await expect(one.locator('.duo-rest')).toHaveCSS('opacity', '0'); await expect(one.locator('.duo-on')).toHaveCSS('opacity', '1');
    if (kind === 'search') await page.locator('input').first().blur(); await one.click(); await expect(page.locator('.tab')).toHaveCount(0); await expect(one.locator('.duo-rest')).toHaveCSS('opacity', '1');
  }
});

test('garden_buttons_leave_while_the_page_moves', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a wide screen they stand beside the tabs');
  // Three posts fit a tall phone, and what fits does not move. Here there is more below than the wheel goes.
  await page.setViewportSize({ width: 360, height: 560 }); await page.emulateMedia({ reducedMotion: 'no-preference' }); await pair(page); await key(page, 'Blender').click(); await expect(post(page, 'The first tomatoes')).toBeAttached();
  const inside = page.locator('.inside'); const below = key(page, 'USB'); await expect(below).toBeInViewport({ ratio: 1 });
  await page.mouse.move(180, 400); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 40); await page.waitForTimeout(40); }
  await expect(inside).toHaveClass(/is-moving/); await expect(below).not.toBeInViewport();
  // The page rests, and they are back.
  await expect(inside).not.toHaveClass(/is-moving/); await expect(below).toBeInViewport({ ratio: 1 });
  // They make room for the keyboard as well, and sending leaves it where it is.
  const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); const field = chat.getByLabel('Write', { exact: true }); await field.click(); await expect(inside).toHaveClass(/is-writing/); await expect(below).not.toBeInViewport();
  await field.fill('One'); await chat.getByRole('button', { name: 'Send', exact: true }).tap(); await expect(chat.locator('.said').last()).toContainText('One'); await expect(field).toBeFocused();
});

test('garden_arrow_closes_and_a_button_closes_all_of_its_own', async ({ page, isMobile }) => {
  await pair(page); const { chain, chat: id } = await phone(); const most = isMobile ? 1 : 2;
  // The page begins bare: the ground, one's own flower and the buttons.
  await expect(page.locator('.tab')).toHaveCount(0); await expect(page.locator('.own')).toHaveCount(1);
  await key(page, 'Dictionary').click(); await expect(tab(page, 'chats')).toHaveAttribute('data-slot', 'r');
  await tab(page, 'chats').getByRole('button', { name: /^Milo/ }).click(); await expect(tab(page, 'chat')).toHaveAttribute('data-slot', 'r'); if (!isMobile) await expect(tab(page, 'chats')).toHaveAttribute('data-slot', 'l');
  // Two at most are seen, the newest on the right. Nothing says how many wait behind them.
  await tab(page, 'chat').locator('.bar-words').click(); await expect(tab(page, 'person')).toBeVisible(); await expect(seen(page)).toHaveCount(most); await expect(page.locator('.tab')).toHaveCount(3);
  await key(page, 'Wallet').click(); await expect(tab(page, 'wallet')).toHaveAttribute('data-slot', 'r'); await expect(seen(page)).toHaveCount(most);
  // They slide to their places: what is measured on the way there is not where they stand.
  if (!isMobile) await expect(async () => { const [a, b] = await seen(page).evaluateAll((all) => all.map((one) => { const { left, right } = one.getBoundingClientRect(); return [left, right]; })); expect(Math.min(a[1], b[1])).toBeLessThan(Math.max(a[0], b[0])); }).toPass({ timeout: 5000 });
  // The arrow stands in the middle of its tab, with nothing round it, and closes it; what was on the left is on the right again, and the one behind it on the left.
  const fold = tab(page, 'wallet').getByRole('button', { name: 'Close Wallet' }); const [arrow, place] = [await fold.locator('svg').boundingBox(), await tab(page, 'wallet').boundingBox()]; if (!arrow || !place) throw new Error('no arrow'); expect(arrow.x + arrow.width / 2).toBeCloseTo(place.x + place.width / 2, 0); expect(arrow.y + arrow.height).toBeLessThan((await tab(page, 'wallet').locator('.figure').boundingBox())?.y ?? 0);
  expect(await fold.evaluate((one) => { const { backgroundColor, boxShadow, borderTopWidth } = getComputedStyle(one); return [backgroundColor, boxShadow, borderTopWidth]; })).toEqual(['rgba(0, 0, 0, 0)', 'none', '0px']);
  await fold.click(); await expect(page.locator('.tab.is-wallet')).toHaveCount(0); await expect(key(page, 'Wallet')).toHaveAttribute('aria-expanded', 'false');
  await expect(tab(page, 'person')).toHaveAttribute('data-slot', 'r'); if (!isMobile) await expect(tab(page, 'chat')).toHaveAttribute('data-slot', 'l');
  // The way back undoes the last step.
  await page.goBack(); await expect(tab(page, 'wallet')).toBeVisible();
  // The button closes everything that came out of it, however far the way led, and nothing else.
  await key(page, 'Dictionary').click(); await expect(page.locator('.tab')).toHaveCount(1); await expect(tab(page, 'wallet')).toBeVisible();
  await key(page, 'Wallet').click(); await expect(page.locator('.tab')).toHaveCount(0);
  // Whoever is quick has it back before it has left, and it stays.
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await key(page, 'Wallet').click(); await expect(tab(page, 'wallet')).toBeVisible(); await page.waitForTimeout(900);
  await key(page, 'Wallet').evaluate(async (one: HTMLElement) => { one.click(); await new Promise((done) => setTimeout(done, 70)); one.click(); }); await page.waitForTimeout(700); await expect(page.locator('.tab')).toHaveCount(1); await expect(tab(page, 'wallet')).toBeVisible({ timeout: 1000 });
  await key(page, 'Wallet').click(); await expect(page.locator('.tab')).toHaveCount(0); await page.emulateMedia({ reducedMotion: 'reduce' });
  // Escape closes the last one, too.
  await open(page, `chats/chat=${chain}.${id}`); await expect(tab(page, 'chat')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('.tab.is-chat')).toHaveCount(0); await expect(tab(page, 'chats')).toBeVisible();
});

test('garden_tab_is_a_place_without_cubes', async ({ page }) => {
  await pair(page); const { chain } = await phone(); const view = page.viewportSize() ?? { width: 0, height: 0 }; const { cell, row } = plan(view.width, view.height);
  // What is painted where cubes are missing is the ground itself, and beside it there are cubes.
  const cubes = (x: number, y: number) => page.locator('.ground canvas').evaluate((canvas: HTMLCanvasElement, [left, top, wide, high]) => { const by = canvas.width / canvas.getBoundingClientRect().width; const data = canvas.getContext('2d')?.getImageData(left * by, top * by, wide * by, high * by).data ?? []; let painted = 0; for (let i = 3; i < data.length; i += 4) if (data[i]) painted += 1; return painted; }, [x, y, cell, row]);
  for (const [path, kind] of [['me', 'me'], ['wallet', 'wallet'], [`about=${chain}`, 'about'], ['settings', 'settings']]) {
    await open(page, path); const one = tab(page, kind); await expect(one).toHaveAttribute('data-hole', /\d/); await page.waitForTimeout(80);
    expect(await one.evaluate((place) => { const { backgroundColor, backgroundImage, boxShadow, borderTopWidth, borderRadius } = getComputedStyle(place); return [backgroundColor, backgroundImage, boxShadow, borderTopWidth, borderRadius]; }), kind).toEqual(['rgba(0, 0, 0, 0)', 'none', 'none', '0px', '0px']);
    const [c, r, w, h] = (await one.getAttribute('data-box') ?? '').split(' ').map(Number); const box = await one.boundingBox(); if (!box) throw new Error(kind); for (const [at, of] of [[box.x, cell], [box.x + box.width, cell], [box.y, row]]) expect(Math.abs(at / of - Math.round(at / of)), kind).toBeLessThan(0.05);
    for (const [x, y] of [[c, r], [c + w - 1, r], [c + Math.floor(w / 2), r + h - 1]]) expect(await cubes(x * cell, y * row), `${kind} at ${x} ${y}`).toBe(0); expect(await cubes((c + Math.floor(w / 2)) * cell, (r - 1) * row), kind).toBeGreaterThan(0);
  }
});

test('garden_tab_behind_another_keeps_what_was_written_in_it', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chats/chat=${chain}.${id}`); const field = tab(page, 'chat').getByLabel('Write', { exact: true }); await field.fill('Half a sen'); await field.blur();
  for (const name of ['Wallet', 'Blender', 'USB']) await key(page, name).click();
  await expect(tab(page, 'chat')).toHaveCount(0);
  for (const [kind, name] of [['me', 'USB'], ['mix', 'Blender'], ['wallet', 'Wallet']]) await tab(page, kind).getByRole('button', { name: `Close ${name}` }).click();
  await expect(tab(page, 'chat').getByLabel('Write', { exact: true })).toHaveValue('Half a sen');
});

test('garden_text_is_small_and_in_the_brand_s_face', async ({ page }) => {
  await pair(page);
  for (const [path, kind, text] of tabs(await phone())) {
    await open(page, path); await expect(tab(page, kind)).toContainText(text);
    // Nothing that is read is larger than a name or smaller than eleven points; his own letters are for a number that is the whole point, and for a face.
    const found = await tab(page, kind).evaluate((place) => { const other: string[] = []; const walk = document.createTreeWalker(place, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) { const box = walk.currentNode.parentElement; if (!walk.currentNode.textContent?.trim() || !box || box.closest('svg, .garden-sr, [hidden]') || !box.getClientRects().length) continue; const { fontFamily, fontSize } = getComputedStyle(box); const size = parseFloat(fontSize); const own = box.closest('.figure strong, .face') !== null;
        if (!(own ? /^"?Budlum/ : /^"?Bricolage Grotesque/).test(fontFamily) || size < 11 || (!own && size > 20)) other.push(`${walk.currentNode.textContent.trim().slice(0, 30)} ${fontSize} ${fontFamily}`); } return other; });
    expect(found, path).toEqual([]);
  }
});

/** How much of a canvas has a colour near each of these. */
const share = (canvas: Locator, colours: number[][]) => canvas.evaluate((one: HTMLCanvasElement, all) => { const data = one.getContext('2d')?.getImageData(0, 0, one.width, one.height).data ?? []; const found = all.map(() => 0); let painted = 0; for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 200) continue; painted += 1; all.forEach(([r, g, b], k) => { if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < 60) found[k] += 1; }); } return found.map((count) => count / Math.max(1, painted)); }, colours);

test('garden_group_is_his_land_with_a_flower_for_everybody', async ({ page, isMobile }) => {
  await pair(page); const { chain, ines } = await phone(); await open(page, `group=${chain}`); const group = tab(page, 'group'); const land = group.getByRole('img', { name: 'Kiraz Street, 4 people' }); await expect(land).toBeVisible();
  // It is his painting: the green of the grass and the brown of the soil are there, on whatever ground the page stands.
  const own = async () => { const [grass, soil] = await share(group.locator('.land canvas').first(), [[152, 174, 137], [174, 168, 137]]); return grass > 0.2 && soil > 0.05; }; await expect.poll(own).toBe(true);
  await open(page, 'settings'); await stand(page, 'light', 'dark'); await open(page, `group=${chain}`); await expect.poll(own).toBe(true);
  // Everybody in it stands there; one of them is touched, and whose flower it is opens.
  let found = false;
  for (const [x, y] of [[0.3, 0.28], [0.7, 0.28], [0.5, 0.2], [0.31, 0.2], [0.69, 0.2]]) { const box = await land.boundingBox(); if (!box) throw new Error('no land'); await page.mouse.click(box.x + box.width * x, box.y + box.height * y); found = await tab(page, 'person').waitFor({ timeout: 700 }).then(() => true, () => false); if (found) break; }
  expect(found, 'a flower was touched').toBe(true); expect(ines).toBeTruthy();
  if (isMobile) return;
  // It stays when the colours change beside it, and lies in the middle again when the window changed while it was behind other tabs.
  await open(page, `settings/group=${chain}`); await expect.poll(own).toBe(true); const html = page.locator('html');
  for (let i = 0; i < 3; i++) { const before = await html.getAttribute('data-ground') ?? ''; await tab(page, 'settings').locator(".choose-cube[data-of='ground']").click(); await expect(html).not.toHaveAttribute('data-ground', before); await page.waitForTimeout(300); expect(await own(), `after ${before}`).toBe(true); }
  await open(page, `group=${chain}/wallet/chats`); await expect(tab(page, 'chats')).toBeVisible(); await page.waitForTimeout(400); await page.setViewportSize({ width: 1000, height: 700 }); await page.waitForTimeout(300); await open(page, `wallet/group=${chain}`); await expect.poll(own).toBe(true);
  const middle = () => group.locator('.land canvas').first().evaluate((one: HTMLCanvasElement) => { const { data } = one.getContext('2d')!.getImageData(0, 0, one.width, one.height); let [low, high] = [one.width, 0]; for (let i = 3; i < data.length; i += 4) if (data[i] > 200) { const x = ((i - 3) / 4) % one.width; low = Math.min(low, x); high = Math.max(high, x); } return (low + high) / 2 / one.width; }); await expect.poll(middle).toBeGreaterThan(0.47); expect(await middle()).toBeLessThan(0.53);
});

test('garden_phone_validates_where_its_user_says', async ({ page }) => {
  await pair(page); await key(page, 'USB').click(); const me = tab(page, 'me'); const of = (name: string) => me.getByRole('switch', { name: `Validator in ${name}`, exact: true });
  await expect(me.getByRole('switch')).toHaveCount(3); for (const name of ['Kiraz Street', 'The workshop', 'Budlum']) await expect(of(name)).toHaveAttribute('aria-checked', 'true');
  // As many as one likes, each by itself.
  await of('The workshop').click(); await expect(of('The workshop')).toHaveAttribute('aria-checked', 'false'); await expect(of('Kiraz Street')).toHaveAttribute('aria-checked', 'true'); await of('The workshop').click(); await expect(of('The workshop')).toHaveAttribute('aria-checked', 'true'); expect((await asked()).filter((one) => one === 'garden.serve')).toHaveLength(2);
  // Behind each stands its chain, a cube for every block and his four petals in those this phone made.
  await me.getByRole('button', { name: 'Kiraz Street', exact: true }).click(); const blocks = tab(page, 'blocks'); await expect(blocks.locator('.figure')).toHaveText('48,216'); await expect(blocks.getByRole('img', { name: /, Rosa$/ }).first()).toBeVisible();
});

test('garden_rests_and_wakes_when_somebody_comes_to_it', async ({ page }) => {
  await pair(page); const { second } = await phone(); await key(page, 'USB').click(); await tab(page, 'me').getByRole('switch', { name: 'Validator in The workshop' }).click();
  // Its node runs for nobody now, and what was said in it is still said in the list.
  await key(page, 'Dictionary').click(); await tab(page, 'chats').getByRole('button', { name: /^The workshop/ }).click(); await expect(tab(page, 'group')).toContainText('The saw is sharp again.'); expect(await asked()).toContain('garden.open'); expect(second).toMatch(/^0x4741/);
});

test('garden_is_a_validator_of_the_testnet', async ({ page }) => {
  await pair(page); await open(page, 'me'); const net = tab(page, 'me').getByRole('switch', { name: 'Validator in Budlum' }); await expect(net).toHaveAttribute('aria-checked', 'true');
  // Nowhere does the page say that it is still to come.
  await expect(page.locator('body')).not.toContainText(/not open|not yet open/i);
  await net.click(); await expect(net).toHaveAttribute('aria-checked', 'false'); expect(await asked()).toContain('testnet.exit'); await net.click(); await expect(net).toHaveAttribute('aria-checked', 'true');
  await open(page, 'blocks=budlum'); const blocks = tab(page, 'blocks'); await expect(blocks).toContainText('4 / 4');
  // Its blocks are shown like those of a group, and those this phone made are in flower.
  await expect(blocks.locator('.figure')).toHaveText('40,216'); await expect(blocks.locator('.block-cubes > *')).not.toHaveCount(0); await expect(blocks).toContainText('Last block');
});

test('garden_newer_app_is_told_of_among_the_chats', async ({ page, isMobile }) => {
  let newest = NEEDS; await page.route('**/garden/release.json', (route) => route.fulfill({ json: { ...release(newest), desktop: windows(newest) } })); await pair(page); const chats = tab(page, 'chats'); const line = chats.locator('.row').filter({ hasText: 'Budlum' });
  await open(page, 'chats'); await expect(chats.locator('.row')).not.toHaveCount(0); await page.waitForTimeout(400); await expect(line).toHaveCount(0); await open(page, ''); await expect(page.locator('.tab')).toHaveCount(0);
  // One touch fetches it: the site has the file.
  newest = '9.9.9'; await open(page, 'chats'); await expect(line).toContainText('9.9.9 is ready'); await expect(chats.locator('.row').first()).toContainText('Budlum'); await expect(line.getByRole('link')).toHaveAttribute('href', `/garden/budlum-garden-9.9.9${isMobile ? '.apk' : '-windows-x64.exe'}`); await expect(line.getByRole('link')).toHaveAttribute('download', '');
});

test('garden_what_this_version_cannot_open_says_so_and_leads_to_the_new_one', async ({ page, isMobile }) => {
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { ...release('9.9.9'), desktop: windows('9.9.9') } })); await pair(page); const { chain } = await phone(); await open(page, `group=${chain}`); const group = tab(page, 'group'); const file = `/garden/budlum-garden-9.9.9${isMobile ? '.apk' : '-windows-x64.exe'}`;
  // Whoever has an app from before is told so where the group speaks, whether or not something came they cannot see.
  await expect(group.locator('.now')).toContainText('Your version is old'); await expect(group.locator('.now a')).toHaveAttribute('href', file);
  await control({ later: true }); const shut = group.locator('.is-shut'); await expect(shut).toContainText('This version cannot show this'); await expect(shut.getByRole('link', { name: 'Get 9.9.9' })).toHaveAttribute('href', file);
  // What is said after it is there all the same.
  await control({ talk: 'And this one opens' }); await expect(group.locator('.said').last()).toContainText('And this one opens'); await expect(shut).toBeVisible(); await group.getByLabel('Write', { exact: true }).fill('I got it'); await group.getByRole('button', { name: 'Send', exact: true }).click(); await expect(group.locator('.said').last()).toContainText('I got it');
});
test('garden_nobody_is_sent_for_a_newer_app_where_there_is_none', async ({ page }) => {
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { ...release(NEEDS), desktop: windows(NEEDS) } })); await pair(page); const { chain } = await phone(); await open(page, `group=${chain}`); const group = tab(page, 'group'); await control({ later: true });
  await expect(group.locator('.is-shut')).toContainText('This cannot be opened'); await expect(group.locator('.is-shut a')).toHaveCount(0); await expect(group.locator('.now')).toHaveCount(0);
  // A file with nothing in it is a file all the same.
  await control({ nothing: true }); await expect(group.getByText('nothing.txt')).toBeVisible(); await expect(group.locator('.is-shut')).toHaveCount(1);
});

test('garden_nothing_is_handed_over_with_its_place', async ({ page }) => {
  await pair(page); await open(page, 'write'); const write = tab(page, 'write'); const files = write.locator('input[type="file"]'); const share_ = write.getByRole('button', { name: 'Share', exact: true });
  const says = (words: string) => Buffer.concat([Buffer.from([0xff, 0xe1, 0, words.length + 2]), Buffer.from(words, 'latin1')]); const box = (kind: string, inside: string) => { const out = Buffer.alloc(8 + inside.length); out.writeUInt32BE(out.length); out.write(kind + inside, 4, 'latin1'); return out; };
  // A photograph this browser shows, whose first tags are broken; one from a phone that it cannot show; and a film.
  const phone_s = Buffer.from(WRITTEN); for (let at = phone_s.indexOf('avif'); at >= 0; at = phone_s.indexOf('avif', at + 4)) phone_s.write('heic', at); const film = Buffer.concat([box('ftyp', 'isom'), box('mdat', 'pictures'), box('moov', box('udta', box('\xa9xyz', 'GPS 41.0082N').toString('latin1')).toString('latin1'))]);
  await files.setInputFiles([{ name: 'path.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([PHOTOGRAPH.subarray(0, 2), says('Exif'), says('Exif\0\0GPS 41.0082N'), PHOTOGRAPH.subarray(2), film]) }, { name: 'bed.heic', mimeType: 'image/heic', buffer: phone_s }, { name: 'bees.mp4', mimeType: 'video/mp4', buffer: film }]);
  await expect(write.locator('.chosen li')).toHaveCount(3); await expect(share_).toBeEnabled(); const came = await uploads(); expect(came).toHaveLength(3); for (const one of came) { expect(one.includes('GPS')).toBe(false); expect(one.includes('41.0082')).toBe(false); }
  expect(came.some((one) => one.equals(PHOTOGRAPH))).toBe(true); expect(came.some((one) => one.length === phone_s.length)).toBe(true); expect(came.some((one) => one.length === film.length && one.includes('pictures'))).toBe(true);
  // What says that it is a picture and cannot be read by anybody stays here, and the page says so.
  await files.setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture at all, and GPS 41.0082N') }); await expect(write.locator('.chosen li').last()).toContainText('The file could not be prepared'); await expect(share_).toBeDisabled(); expect(await uploads()).toHaveLength(3);
  await write.getByRole('button', { name: /broken\.jpg/ }).click(); await expect(share_).toBeEnabled();
});

test('garden_share_goes_into_the_garden_and_back_out', async ({ page }) => {
  await pair(page); await key(page, 'Blender').click(); const mix = tab(page, 'mix');
  // The sparkle opens two signs beside each other, a page and a pencil, and is a cross as long as they are there.
  await mix.getByRole('button', { name: 'Something new' }).click(); const signs = mix.locator('.bar-signs button'); await expect(signs).toHaveCount(3); expect(await signs.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))).toEqual(['File', 'Text', 'Close']); expect(new Set(await signs.evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top)))).size).toBe(1);
  await mix.getByRole('button', { name: 'Text', exact: true }).click(); const write = tab(page, 'write'); const share_ = write.getByRole('button', { name: 'Share', exact: true }); await expect(share_).toBeDisabled();
  // Which group it goes to is chosen where it is written.
  const groups = write.getByRole('radiogroup', { name: 'Which group' }).getByRole('radio'); await expect(groups).toHaveCount(2); await groups.filter({ hasText: 'Kiraz Street' }).click();
  await write.getByLabel('Write something').fill('A photograph of the stones'); await write.locator('input[type="file"]').setInputFiles({ name: 'path.webp', mimeType: 'image/webp', buffer: await readFile(root + 'tests/garden/stones.webp') });
  await expect(write.locator('.chosen img')).toBeVisible(); await expect(share_).toBeEnabled(); await share_.click();
  await expect(page.locator('.tab.is-write')).toHaveCount(0); const mine = post(page, 'A photograph of the stones'); await expect(mine).toBeVisible(); await expect(mine.locator('.post-media img')).toBeVisible();
  // It is put into a list from beside it: that is behind its three dots.
  await more(mine).click(); await mine.getByRole('button', { name: 'Add to a list' }).click(); const pick = tab(page, 'pick'); const list = pick.getByRole('switch', { name: 'Garden jobs' }); await expect(list).toHaveAttribute('aria-checked', 'false'); await list.click(); await expect(list).toHaveAttribute('aria-checked', 'true');
  await open(page, `mix/list=${(await phone()).chain}.6`); await expect(tab(page, 'list')).toContainText('A photograph of the stones'); await open(page, 'mix');
  // What is one's own is taken back from everybody, and that takes two touches.
  await mine.getByRole('button', { name: /^Comments/ }).click(); const words = tab(page, 'words'); await more(words.locator('.post')).click(); await words.getByRole('button', { name: 'Take back' }).click(); await expect(words.locator('.post-doings button')).toHaveCount(1); await words.getByRole('button', { name: 'Take back', exact: true }).click();
  await expect(page.locator('.tab.is-words')).toHaveCount(0); await expect(post(page, 'The first tomatoes')).toBeAttached(); await expect(mine).toHaveCount(0);
});

test('garden_picture_stands_in_a_tab_beside_what_it_came_from', async ({ page, isMobile }) => {
  await pair(page); await key(page, 'Blender').click(); await post(page, 'The stones for the path').getByRole('button', { name: 'Open the picture' }).click(); const large = tab(page, 'picture'); const picture = large.locator('.view img'); await expect(picture).toBeVisible();
  // Nothing lies over the page: the tab it was opened from is still beside it, where there is room for two.
  await expect(page.getByRole('dialog')).toHaveCount(0); if (!isMobile) await expect(tab(page, 'mix')).toBeVisible(); await page.waitForTimeout(700);
  // It is whole, in its own proportions, and one that lies down has more room than another tab has.
  const box = await picture.boundingBox(); const own = await large.boundingBox(); const view = page.viewportSize() ?? { width: 0, height: 0 }; if (!box || !own) throw new Error('no picture'); const ratio = await picture.evaluate((one) => (one as HTMLImageElement).naturalWidth / (one as HTMLImageElement).naturalHeight);
  expect(ratio).toBeGreaterThan(1.05); expect(Math.abs(box.width / box.height - ratio)).toBeLessThan(0.03); expect(box.x).toBeGreaterThanOrEqual(own.x - 1); expect(box.x + box.width).toBeLessThanOrEqual(own.x + own.width + 1); expect(box.y + box.height).toBeLessThanOrEqual(view.height);
  if (!isMobile) { const other = await tab(page, 'mix').boundingBox(); expect(own.width).toBeGreaterThan((other?.width ?? 0) * 1.2); } else expect(own.width).toBeGreaterThanOrEqual(view.width - 1);
  await large.getByRole('button', { name: 'Close' }).first().click(); await expect(page.locator('.tab.is-picture')).toHaveCount(0); await expect(tab(page, 'mix')).toBeVisible();
});

test('garden_sparkle_goes_from_nothing_over_four_to_nought_and_back', async ({ page }) => {
  await pair(page); await key(page, 'Blender').click();
  const mark = post(page, 'The first tomatoes').getByRole('button', { name: /^Sparkle/ }); const level = mark.locator('.level');
  // Three gave eleven, which is three and two thirds out of four. Nothing was given here yet, which is not the same as nought.
  await expect(level).toHaveAttribute('data-step', '0'); await expect(mark).toHaveText('3.7'); await expect(mark).toHaveAccessibleName('Sparkle, nothing given, 3.7 on the whole'); const place = async () => page.locator(".post[data-post='1'] .post-signs > *").evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().x * 10))); const stands = await place();
  for (const [step, sum] of [[1, '3'], [2, '3.3'], [3, '3.5'], [4, '3.8']] as const) { await mark.click(); await expect(level).toHaveAttribute('data-step', String(step)); await expect(mark).toHaveText(`${step}/4`); await expect(mark).toHaveAccessibleName(`Sparkle, ${step} of 4, ${sum} on the whole`); expect(await place(), 'nothing beside it moves').toEqual(stands);
    // It fills from below: where the full one begins, the edges end.
    const [box, over, under] = await Promise.all([level, level.locator('.level-over'), level.locator('.level-under')].map(async (one) => { const at = await one.boundingBox(); if (!at) throw new Error('not there'); return at; })); expect(Math.abs(over.y + over.height - under.y)).toBeLessThan(0.6); expect((under.y - box.y) / box.height).toBeCloseTo([0.75, 0.5, 0.283, -0.1][step - 1], 1); }
  await mark.click(); await expect(mark).toHaveText('0'); await expect(mark.locator('.spark')).toHaveClass(/is-nought/); await expect(mark).toHaveAccessibleName('Sparkle, 0 of 4, 2.8 on the whole');
  await mark.click(); await expect(mark.locator('.spark')).not.toHaveClass(/is-nought/); await expect(mark).toHaveAccessibleName('Sparkle, nothing given, 3.7 on the whole'); await expect(mark).toHaveText('');
  // Only what it comes to is told to the others, and after a moment it says again what everybody gave.
  await mark.click(); await mark.click(); await expect.poll(async () => (await asked()).filter((one) => one === 'mark').length).toBe(1); await expect(mark).toHaveText('3.3');
});

/** Where the foot of one's own flower is on the page. */
const foot = (page: Page) => page.locator('canvas.own').evaluate((one) => { const at = new DOMMatrix(getComputedStyle(one).transform); return { x: at.e + 120, y: at.f + 224, there: !one.classList.contains('is-gone') }; });
const rests = async (page: Page) => { let before = await foot(page); for (let i = 0; i < 40; i++) { await page.waitForTimeout(350); const now = await foot(page); if (Math.hypot(now.x - before.x, now.y - before.y) < 0.5) return now; before = now; } throw new Error('it never stands still'); };
test('garden_flower_falls_under_the_tabs_and_comes_up_again', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await pair(page); const { chain, chat: id } = await phone(); const view = page.viewportSize() ?? { width: 0, height: 0 }; const { row } = plan(view.width, view.height);
  if (!isMobile) { await open(page, 'chats'); await expect(tab(page, 'chats')).toBeVisible(); } await page.waitForTimeout(1500); const first = await rests(page); expect(first.there).toBe(true); expect(first.y).toBeLessThan(view.height);
  // It goes down for the tab that needs its place, and it is not gone on the way.
  await page.evaluate(() => { const own = document.querySelector('canvas.own'); const seen: string[] = []; Object.assign(window, { seen }); if (own) new MutationObserver(() => seen.push(own.className)).observe(own, { attributes: true, attributeFilter: ['class'] }); });
  await open(page, isMobile ? 'chats' : `chats/chat=${chain}.${id}`); await expect(tab(page, isMobile ? 'chats' : 'chat')).toBeVisible(); await page.waitForTimeout(700); const second = await rests(page); expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]); expect(second.y - first.y).toBeGreaterThan(row * 3);
  // On a wide page there is ground under the first tab. On a phone the tab has the page, and the flower fell out of it.
  if (isMobile) expect(second.y).toBeGreaterThan(view.height + row * 6); else { expect(second.y).toBeLessThan(view.height); const taken = await tab(page, 'chats').getAttribute('data-box'); if (!taken) throw new Error('no tab'); const [, top, , high] = taken.split(' ').map(Number); expect(second.y).toBeGreaterThan((top + high + 6) * row); }
  await open(page, isMobile ? '' : 'chats'); await expect(tab(page, isMobile ? 'chats' : 'chat')).toHaveCount(0); await page.waitForTimeout(700); const back = await rests(page); expect(Math.abs(back.y - first.y)).toBeLessThan(2); expect(Math.abs(back.x - first.x)).toBeLessThan(2);
});

test('garden_flower_follows_a_finger_and_the_mouse', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await pair(page); await page.waitForTimeout(1800); const { x, y } = await foot(page); const view = page.viewportSize() ?? { width: 0, height: 0 };
  /** On which side of its foot most of the flower is. */
  const side = () => page.locator('canvas.own').evaluate((one) => { const canvas = one as HTMLCanvasElement; const { data } = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, Math.round(canvas.height * 0.62)) ?? { data: new Uint8ClampedArray() }; let sum = 0; let count = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 120) { sum += ((i - 3) / 4) % canvas.width; count += 1; } return count ? sum / count / canvas.width : 0; });
  const cdp = isMobile ? await page.context().newCDPSession(page) : null; const point = async (to: number) => { if (!cdp) { await page.mouse.move(to, y - 90, { steps: 6 }); return; } for (const type of ['touchStart', 'touchMove'] as const) await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: to, y: y - 90 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  await point(Math.max(8, x - 300)); await page.waitForTimeout(500); const left = await side(); await point(Math.min(view.width - 8, x + 300)); await page.waitForTimeout(500); const right = await side(); expect(right - left).toBeGreaterThan(0.03);
});

/** Where something is, seen from what it stands on. */
const middle = async (one: Locator) => { const box = await one.boundingBox(); if (!box) throw new Error('not there'); return { x: box.x + box.width / 2, y: box.y + box.height / 2, left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height, width: box.width }; };
test('garden_post_has_its_person_and_its_sparkle_on_its_corners', async ({ page }) => {
  await pair(page); await key(page, 'Blender').click(); await expect(tab(page, 'mix').locator('.post')).toHaveCount(3);
  for (const [text, has] of [['The stones for the path', '.post-media'], ['The plan of the path', '.post-well'], ['The first tomatoes', '.post-well']]) {
    const one = post(page, text); await one.scrollIntoViewIfNeeded();
    // The places are read one after another: where the page moved in between, all of them are read again.
    await expect(async () => {
    const [panel, face, name, line, words, spark, mean, dots] = await Promise.all([has, '.by .face', '.by strong', '.by small', '.is-words .duo', '.is-spark .sign', '.is-spark > span:first-child', '.is-more .dots'].map((part) => middle(one.locator(part).first())));
    // The middle of both lies on a corner of a picture; the ground of what is written is as wide as they are, as in the design.
    const [out, off] = has === '.post-media' ? [0, 0] : [15, 13]; expect(Math.hypot(face.x - out - panel.left, face.y - panel.top), text).toBeLessThan(1.1); expect(Math.hypot(spark.x + off - panel.right, spark.y - panel.top), text).toBeLessThan(1.1); expect(Math.abs(words.y - panel.top), text).toBeLessThan(1); expect(face.width).toBeCloseTo(30, 0); expect(spark.width).toBeCloseTo(30, 0);
    // What is written goes along the edge and not into it, and a number stands before what it counts.
    for (const part of [name, line, mean]) expect(part.bottom, text).toBeLessThanOrEqual(panel.top + 1); expect(name.left).toBeGreaterThanOrEqual(face.right - 1); expect(line.left).toBeGreaterThan(name.right); expect(dots.left).toBeGreaterThan(line.right); expect(words.left).toBeGreaterThan(dots.right); expect(mean.left).toBeGreaterThan(words.right - 1); expect(mean.right).toBeLessThanOrEqual(spark.left + 1);
    }).toPass({ timeout: 10_000 });
    await expect(one.locator('.by time')).toHaveText(/^\d\d\.\d\d\.\d\d$/); await expect(one.locator('.by time')).toHaveAttribute('title', /2026.*\d:\d\d/);
  }
});

test('garden_three_dots_bring_out_what_can_be_done_with_a_post', async ({ page }) => {
  // What is copied goes into a variable here: asking for the clipboard would take the app's address from the page.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text; } } }); }); await pair(page); await key(page, 'Blender').click(); const stones = tab(page, 'mix').locator(".post[data-post='3']"); const signs = stones.locator('.post-doings button'); const names = () => signs.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
  await expect(signs).toHaveCount(0); await more(stones).click(); await expect(more(stones)).toHaveAttribute('aria-expanded', 'true'); await expect(signs).toHaveCount(3); expect(await names()).toEqual(['Add to a list', 'Show as QR codes', 'Copy']);
  // They stand in one line before the dots, nothing lies behind them, and the name stays whole.
  await page.waitForTimeout(500); const boxes = await Promise.all([0, 1, 2].map((i) => middle(signs.nth(i)))); const dots = await middle(stones.locator('.dots')); const name = await middle(stones.locator('.by strong')); expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1); expect(boxes[2].right).toBeLessThan(dots.x); expect(boxes[0].left).toBeGreaterThan(name.right); expect(await signs.evaluateAll((all) => all.map((one) => getComputedStyle(one).backgroundColor))).toEqual(Array(3).fill('rgba(0, 0, 0, 0)')); expect(await stones.locator('.by strong').evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
  // A touch anywhere else takes them away, and so does Escape, which closes nothing else.
  await tab(page, 'mix').locator('.bar-words').click(); await expect(signs).toHaveCount(0); await more(stones).click(); await expect(signs).toHaveCount(3); await page.keyboard.press('Escape'); await expect(signs).toHaveCount(0); await expect(tab(page, 'mix')).toBeVisible();
  // As it travelled: twenty-four codes in a picture stand where the picture was, and the picture comes back.
  await more(stones).click(); await signs.nth(1).click(); await expect(stones.locator('.codes-film')).toBeVisible(); await expect(stones.locator('.post-media')).toHaveCount(0); await expect(signs.nth(1)).toHaveAttribute('aria-pressed', 'true'); await signs.nth(1).click(); await expect(stones.locator('.post-media')).toBeVisible();
  // Copied: its sign says so, and then they go.
  await signs.nth(2).click(); await expect(page.locator('html')).toHaveAttribute('data-copied', 'The stones for the path are here. Two hours of carrying, if four of us come.'); await expect(signs).toHaveCount(0);
  // They stay while the lists they lead to are open; the dots take both away.
  await more(stones).click(); await signs.first().click(); await expect(tab(page, 'pick')).toBeVisible(); if (await stones.isVisible()) { await expect(signs).toHaveCount(3); await more(stones).click(); await expect(page.locator('.tab.is-pick')).toHaveCount(0); await expect(signs).toHaveCount(0); }
});

/** Whether anybody looks at the page: a browser says so when its tab is changed. */
const look = (page: Page, seen: boolean) => page.evaluate((visible) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (visible ? 'visible' : 'hidden') }); document.dispatchEvent(new Event('visibilitychange')); }, seen);

test('garden_page_that_was_away_shows_what_happened_meanwhile', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `mix/chat=${chain}.${id}`); const chat = tab(page, 'chat'); await expect(chat.locator('.talk')).toContainText('They piled the stones');
  // The app loses the page for a moment, and then nobody looks at it: it is told of neither.
  await control({ cut: 'While you were cut off' }); await expect(chat.locator('.talk')).toContainText('While you were cut off');
  await look(page, false); await page.waitForTimeout(200); await control({ message: 'While you were away' }); await page.waitForTimeout(300); await expect(chat.locator('.talk')).not.toContainText('While you were away'); await look(page, true); await expect(chat.locator('.talk')).toContainText('While you were away');
  // And the app says so itself when more happened than it could tell.
  await control({ cut: 'One more' }); await expect(chat.locator('.talk')).toContainText('One more'); const before = (await asked()).filter((one) => one === 'chat.messages').length; await control({ event: { type: 'anew' } }); await expect.poll(async () => (await asked()).filter((one) => one === 'chat.messages').length).toBeGreaterThan(before);
});

test('garden_address_that_is_broken_does_not_keep_the_page_from_beginning', async ({ page }) => {
  const failed: string[] = []; page.on('pageerror', (error) => failed.push(error.message)); await page.goto('garden/#%E0%A4%A'); await expect(page.locator('.garden')).toBeVisible(); await page.waitForTimeout(300); expect(failed).toEqual([]);
});

test('garden_page_that_was_left_while_it_opened_hears_what_happens', async ({ page }) => {
  // The first answer takes its time. Somebody looks elsewhere meanwhile, and comes back before it is there.
  let come = () => {}; const answer = new Promise<void>((resolve) => { come = resolve; }); let waits = false; await page.route('**/v1/call', async (route) => { if (route.request().postDataJSON()?.method === 'status') { waits = true; await answer; } await route.continue(); });
  await page.goto(`garden/#paired=${SECRET}`); const ask = page.getByRole('button', { name: 'Continue', exact: true }); await expect.poll(async () => { if (await ask.isVisible()) await ask.click(); return waits; }).toBe(true); await look(page, false); await look(page, true); come(); await expect(page.locator('.garden.is-inside')).toBeVisible(); await page.waitForTimeout(500);
  await control({ message: 'I am at the gate' }); await expect(key(page, 'Dictionary')).toHaveAttribute('aria-label', 'Dictionary, 2 unread');
});

test('garden_post_that_was_taken_back_is_not_shown_from_before', async ({ page }) => {
  await pair(page); const { chain } = await phone(); await open(page, `words=${chain}.3`); const words = tab(page, 'words'); await expect(words.locator('.post')).toHaveCount(1);
  await fetch(`${APP}/v1/call`, { method: 'POST', headers: { Origin: 'http://127.0.0.1:8787', Authorization: `Bearer ${SECRET}` }, body: JSON.stringify({ method: 'post.remove', params: { id: 3 } }) }); await expect(words.locator('.post')).toHaveCount(0);
});

test('garden_older_posts_stay_when_something_new_is_shared', async ({ page }) => {
  await control({ older: 70 }); await pair(page); await key(page, 'Blender').click(); const all = tab(page, 'mix').locator('.post'); await expect(all).toHaveCount(31);
  // To the end of them, a page at a time.
  await expect.poll(async () => { await all.last().scrollIntoViewIfNeeded(); return all.count(); }, { timeout: 20_000 }).toBe(73); await expect(all.last()).toContainText('Older 70');
  // The first page has room for as many as before: what it no longer holds is not lost.
  await fetch(`${APP}/v1/call`, { method: 'POST', headers: { Origin: 'http://127.0.0.1:8787', Authorization: `Bearer ${SECRET}` }, body: JSON.stringify({ method: 'post', params: { text: 'The newest of all' } }) });
  await expect(post(page, 'The newest of all')).toHaveCount(1); await expect(all).toHaveCount(74); await expect(post(page, /^.*Older 28\b/)).toHaveCount(1); await expect(post(page, /Older 29\b/)).toHaveCount(1);
  // One far down is opened with its words, and a list goes on as well.
  const { chain } = await phone(); await open(page, `words=${chain}.931`); await expect(tab(page, 'words').locator('.post')).toContainText('Older 70');
  await open(page, `list=${chain}.6`); const listed = tab(page, 'list').locator('.post'); await expect(listed.first()).toBeVisible(); await expect.poll(async () => { await listed.last().scrollIntoViewIfNeeded(); return listed.count(); }, { timeout: 20_000 }).toBe(71);
});

test('garden_words_stand_under_a_post', async ({ page }) => {
  await pair(page); await key(page, 'Blender').click(); const sign = post(page, 'The stones for the path').getByRole('button', { name: 'Comments: 3' }); await sign.click(); const words = tab(page, 'words'); const all = words.locator('.talk-list .said');
  // The sign says that they are open, also over them, and closes them again.
  const over = words.getByRole('button', { name: 'Comments: 3' }); await expect(over).toHaveAttribute('aria-pressed', 'true'); await over.click(); await expect(page.locator('.tab.is-words')).toHaveCount(0); await expect(sign).toHaveAttribute('aria-pressed', 'false'); await sign.click();
  await expect(all).toHaveCount(3); await expect(all.nth(1)).toHaveClass(/is-own/);
  // A touch brings out what can be done with one, and answering is the first of it.
  await words.getByRole('button', { name: /^Milo/ }).click(); await words.locator('.acts').getByRole('button', { name: 'Answer' }).click(); await expect(words.locator('.answers')).toContainText('Milo');
  await words.getByLabel('Write', { exact: true }).fill('Bring the gloves'); await words.getByRole('button', { name: 'Send' }).click(); await expect(all).toHaveCount(4); await expect(all.last()).toContainText('Bring the gloves'); await expect(all.last().locator('.quote')).toContainText('I am in.');
  await all.last().getByRole('button').click(); await words.locator('.acts').getByRole('button', { name: 'Take back' }).click(); await expect(all).toHaveCount(3);
});

/** What a canvas shows, as a short text, and how many colours are in it. */
const picture = (canvas: Locator) => canvas.first().evaluate((one: HTMLCanvasElement) => { const data = one.getContext('2d')?.getImageData(0, 0, one.width, one.height).data ?? []; const colours = new Set<number>(); let dark = 0; let sum = 0; for (let i = 0; i < data.length; i += 4) { colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]); if (data[i] < 128) { dark += 1; sum = (sum * 31 + i) % 1_000_003; } } return { dark, sum, colours: colours.size }; });

test('garden_everything_is_seen_as_qr_codes', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `words=${chain}.3`); const words = tab(page, 'words');
  await more(words.locator('.post')).click(); await words.getByRole('button', { name: 'Show as QR codes' }).click(); const film = words.locator('.codes-film.is-plays canvas'); await expect(film).toBeVisible();
  // Nine codes stand in every picture, each in a colour of its own, and the next picture follows.
  const first = await picture(film); expect(first.dark).toBeGreaterThan(200); expect(first.colours).toBeGreaterThan(100); await expect.poll(async () => (await picture(film)).sum).not.toBe(first.sum);
  await words.getByRole('button', { name: 'Back to the words' }).click(); await expect(words.locator('.codes-film')).toHaveCount(0);
  // And a message as well: a touch on it brings the sign out, and a touch on the codes brings the words back.
  await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); await chat.locator('.said').last().getByRole('button').click(); await chat.locator('.acts').getByRole('button', { name: 'Show as QR codes' }).click(); await expect(chat.locator('.codes-film.is-plays canvas')).toBeVisible();
  await chat.locator('.codes-film').click(); await expect(chat.locator('.codes-film')).toHaveCount(0); await expect(chat.locator('.said').last()).toContainText('They piled the stones');
});

/** A touch that stays, at the middle of something. A mouse holds as a finger does. */
const hold = async (page: Page, of: Locator, long = 520) => { await of.scrollIntoViewIfNeeded(); const at = await middle(of); await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.waitForTimeout(long); };
test('garden_whatever_is_held_in_a_chat_brings_out_its_codes_and_the_answer', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); const signs = chat.locator('.acts:not(.is-going) button'); const names = () => signs.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
  const give = async (name: string, mimeType: string, buffer: Buffer) => { await chat.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer }); }; const stones = await readFile(root + 'tests/garden/stones.webp');
  await give('path.webp', 'image/webp', stones); const picture = chat.locator('.said.is-own .shown-picture img'); await expect(picture).toBeVisible(); await give('Plan.pdf', 'application/pdf', Buffer.alloc(3_000_000, 'a plan ')); const file = chat.locator('.said.is-own .file'); await expect(file).toBeVisible();
  // A picture that is held does not open. What can be done with it stands beside it, and a touch still opens it.
  await hold(page, picture); await expect(signs).toHaveCount(3); await page.mouse.up(); await page.waitForTimeout(300); expect(await names()).toEqual(['Answer', 'Show as QR codes', 'Delete for everyone']); await expect(tab(page, 'picture')).toHaveCount(0);
  const [of, first] = [await middle(chat.locator('.said.is-own .shown').first()), await middle(signs.last())]; expect(first.right).toBeLessThanOrEqual(of.left); expect(Math.abs(first.y - of.y)).toBeLessThan(3);
  // Its codes stand where it was, as large as it was, and it is said how many they are.
  await signs.nth(1).click(); const film = chat.locator('.codes-film.is-plays'); await expect(film).toBeVisible(); const large = await film.boundingBox(); expect(large?.width).toBeGreaterThan(190); expect(Math.abs((large?.width ?? 0) - (large?.height ?? 1))).toBeLessThan(1); await expect(chat.locator('.codes-seen small')).toHaveText('27 QR codes');
  // The codes are held as well, and what brought them out takes them away again.
  await hold(page, film); await expect(signs).toHaveCount(3); await page.mouse.up(); await expect(film).toBeVisible(); expect((await names())[1]).toBe('Back to the words'); await signs.nth(1).click(); await expect(film).toHaveCount(0); await expect(picture).toBeVisible();
  // A file that is held is not fetched, and it can be answered.
  let fetched = 0; page.on('download', () => { fetched += 1; }); await hold(page, file); await expect(signs).toHaveCount(3); await page.mouse.up(); await page.waitForTimeout(300); expect(fetched).toBe(0); await signs.first().click(); await expect(chat.locator('.answers')).toContainText('You'); await chat.locator('.answers').getByRole('button').click();
  // Words and a voice are held like that too, and the other button of a mouse does the same. Held again they go.
  await hold(page, chat.locator('.said .bubble.is-text').first()); await expect(signs).toHaveCount(3); await page.mouse.up(); await expect(signs).toHaveCount(3); await hold(page, chat.locator('.said .bubble.is-text').first()); await page.mouse.up(); await expect(signs).toHaveCount(0); await picture.click({ button: 'right' }); await expect(signs).toHaveCount(3); await page.keyboard.press('Escape'); await expect(signs).toHaveCount(0);
  await picture.click(); await expect(tab(page, 'picture')).toBeVisible();
});

test('garden_a_finger_that_stays_on_a_picture_brings_its_signs_out_beside_it', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'with a finger'); await pair(page); const { chain } = await phone(); await control({ picture: true }); await open(page, `group=${chain}`); const group = tab(page, 'group'); const picture = group.locator('.shown-picture img').last(); await expect(picture).toBeVisible(); await picture.scrollIntoViewIfNeeded(); const at = await middle(picture);
  const hand = await page.context().newCDPSession(page); const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) => hand.send('Input.dispatchTouchEvent', { type, touchPoints: points }); const signs = group.locator('.acts:not(.is-going) button');
  await touch('touchStart', [{ x: at.x, y: at.y }]); await page.waitForTimeout(700); await expect(signs).toHaveCount(2); await touch('touchEnd', []); await page.waitForTimeout(300); await expect(signs).toHaveCount(2); await expect(tab(page, 'picture')).toHaveCount(0);
  // They are beside it, in one line with it, and nothing goes over the edge of the page.
  const shown = await middle(group.locator('.said .shown').last()); for (const one of await signs.all()) { const box = await middle(one); expect(box.left).toBeGreaterThanOrEqual(shown.right); expect(Math.abs(box.y - shown.y)).toBeLessThan(3); expect(box.right).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0); }
  await signs.nth(1).tap(); await expect(group.locator('.codes-film.is-plays')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // A finger that moves on reads on, and holds nothing.
  await group.locator('.codes-film').tap(); await expect(group.locator('.codes-film')).toHaveCount(0); await touch('touchStart', [{ x: at.x, y: at.y }]); await touch('touchMove', [{ x: at.x, y: at.y - 40 }]); await page.waitForTimeout(600); await touch('touchEnd', []); await expect(signs).toHaveCount(0);
});

test('garden_a_post_that_is_held_brings_out_its_codes', async ({ page }) => {
  await pair(page); await key(page, 'Blender').click(); const stones = tab(page, 'mix').locator(".post[data-post='3']"); const signs = stones.locator('.post-doings:not(.is-going) button'); const picture = stones.locator('.picture img'); await expect(picture).toBeVisible();
  // Held where it is, its signs come out at once and stay, and the picture does not open.
  await hold(page, picture); await expect(signs).toHaveCount(3); await page.mouse.up(); await page.waitForTimeout(400); await expect(signs).toHaveCount(3); await expect(tab(page, 'picture')).toHaveCount(0); await expect(page.locator('.held-face')).toHaveCount(0);
  await signs.nth(1).click(); await expect(stones.locator('.codes-film.is-plays')).toBeVisible(); await expect(stones.locator('.codes-seen small')).toHaveText('27 QR codes'); await signs.nth(1).click(); await expect(picture).toBeVisible(); await page.keyboard.press('Escape'); await expect(signs).toHaveCount(0);
  // Carried away, it is on its way to a list, and its signs go in again.
  await hold(page, picture); await expect(signs).toHaveCount(3); const at = await middle(picture); await page.mouse.move(at.x + 40, at.y + 30, { steps: 4 }); await expect(signs).toHaveCount(0); await expect(page.locator('.held-face')).toBeVisible(); await page.mouse.up(); await expect(page.locator('.held-face')).toHaveCount(0); await expect(signs).toHaveCount(0);
});

test('garden_message_becomes_nine_codes_in_nine_colours', async ({ page }) => {
  // With movement: whoever wants none gets the words at once.
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat');
  // Every picture is looked at for as long as it is there: how many colours it has at most.
  await page.evaluate(() => {
    const all = window as unknown as { most: number }; all.most = 0; const look = () => { for (const canvas of document.querySelectorAll<HTMLCanvasElement>('.said canvas.codes')) { const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? []; const colours = new Set<number>(); for (let i = 0; i < data.length; i += 16) colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]); all.most = Math.max(all.most, colours.size); } requestAnimationFrame(look); }; look();
  });
  await chat.getByLabel('Write', { exact: true }).fill('Coming'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); await expect(chat.locator('.said canvas.codes')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { most: number }).most)).toBeGreaterThan(60);
  // It is one's words again once they are on their way.
  await expect(chat.locator('.said.is-own').last().getByRole('button', { name: /Coming$/ })).toBeVisible(); await expect(chat.locator('.said canvas.codes')).toHaveCount(0); expect(await asked()).toContain('chat.send');
});

test('garden_chat_goes_both_ways', async ({ page, isMobile }) => {
  await pair(page);
  // Something new is a ribbon in the book, and in how many places is said to whoever cannot see it.
  const book = key(page, 'Dictionary'); await expect(book).toHaveAttribute('aria-label', 'Dictionary, 1 unread'); await expect(book.locator('.ribbon')).toBeVisible();
  await control({ message: 'I am at the gate' }); await expect(book).toHaveAttribute('aria-label', 'Dictionary, 2 unread'); await expect(page).toHaveTitle(/^\(2\)/);
  await book.click(); const chats = tab(page, 'chats'); const milo = chats.getByRole('button', { name: /^Milo/ }); await expect(milo.locator('.ribbon')).toBeVisible();
  await milo.click(); const chat = tab(page, 'chat'); const field = chat.getByLabel('Write', { exact: true }); const send = chat.getByRole('button', { name: 'Send', exact: true }); await expect(chat.locator('.talk')).toContainText('I am at the gate'); await expect(book).toHaveAttribute('aria-label', 'Dictionary, 1 unread');
  await field.fill('Coming'); await send.click(); await expect(chat.locator('.said').last()).toContainText('Coming'); await expect(chat.locator('.said').last()).toHaveClass(/is-own/);
  // An answer to one message carries it. The next touch of a message brings its signs out of it.
  await said(chat, 'at the gate').getByRole('button').click(); await expect(chat.locator('.acts button')).toHaveCount(3); await chat.locator('.acts').getByRole('button', { name: 'Answer' }).click();
  await field.fill('Which one?'); await send.click(); await expect(chat.locator('.said').last().locator('.quote')).toContainText('I am at the gate');
  // What is taken back is gone.
  await chat.locator('.said').last().getByRole('button').click(); await chat.locator('.acts').getByRole('button', { name: 'Delete for everyone' }).click(); await expect(chat.locator('.talk')).not.toContainText('Which one?');
  // A voice: recorded, sent, and heard again from the chat.
  await chat.getByRole('button', { name: 'Voice', exact: true }).click(); await expect(chat.getByRole('timer')).toHaveText('0:00'); await page.waitForTimeout(1500); await send.click();
  const voice = chat.locator('.said.is-own .bubble.is-voice').last(); await expect(voice).toBeVisible(); await voice.getByRole('button', { name: 'Play' }).click(); await expect(voice.getByRole('button', { name: 'Pause' })).toBeVisible();
  // The sparkle has the cross of the game and a page, and nothing lies behind them.
  await chat.getByRole('button', { name: 'Add something' }).click(); const signs = chat.locator('.composer-signs button'); await expect(signs).toHaveCount(2); expect(await signs.evaluateAll((all) => all.map((one) => { const { backgroundColor, boxShadow } = getComputedStyle(one); return [one.getAttribute('aria-label'), backgroundColor, boxShadow].join(); }))).toEqual(['Game,rgba(0, 0, 0, 0),none', 'File,rgba(0, 0, 0, 0),none']);
  await chat.locator('input[type="file"]').setInputFiles({ name: 'path.webp', mimeType: 'image/webp', buffer: await readFile(root + 'tests/garden/stones.webp') }); await expect(chat.locator('.said.is-own .shown-picture img')).toBeVisible();
  if (!isMobile) await expect(chats).toBeVisible();
});

test('garden_what_was_said_stays_as_it_is_while_one_writes', async ({ page }) => {
  // On a phone the page makes room for the keyboard once the field has the finger. Nothing that was said gets smaller by it.
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); const field = chat.getByLabel('Write', { exact: true }); await expect(chat.locator('.said').first()).toBeVisible(); const wide = () => chat.locator('.said .bubble').evaluateAll((all) => all.map((one) => [Math.round(one.getBoundingClientRect().width), one.scrollWidth <= one.clientWidth + 1 && one.scrollHeight <= one.clientHeight + 1]));
  const before = await wide(); await field.focus(); await page.waitForTimeout(400); expect(await wide()).toEqual(before); expect(before.every(([, whole]) => whole)).toBe(true); await field.fill('Coming, and I bring the long ladder'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); await expect(chat.locator('.said').last().getByRole('button')).toBeVisible(); await expect(field).toBeFocused(); expect((await wide()).slice(0, before.length)).toEqual(before);
  const sent = (await wide()).at(-1); expect(sent?.[0]).toBeGreaterThan(150); expect(sent?.[1]).toBe(true);
});

test('garden_whole_group_is_spoken_to_at_once', async ({ page }) => {
  await pair(page); await key(page, 'Dictionary').click(); const chats = tab(page, 'chats');
  // Every garden of the phone stands in the list with those one speaks with, the last word first.
  await expect(chats.locator('.row strong')).toHaveText(['Kiraz Street', 'Milo', 'The workshop', 'Lena']); await expect(chats.getByRole('button', { name: /^The workshop/ })).toContainText('Theo added a file');
  await chats.getByRole('button', { name: /^Kiraz Street/ }).click(); const group = tab(page, 'group'); await group.getByLabel('Write', { exact: true }).fill('I bring the ladder back'); await group.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(group.locator('.said').last()).toContainText('I bring the ladder back'); expect(await asked()).toContain('chat.send');
  // Somebody else says something, and whose it is stands beside it.
  await control({ talk: 'Leave it by the door' }); await expect(group.locator('.said').last()).toContainText('Leave it by the door'); await expect(group.locator('.said').last().locator('.said-face .face')).toBeVisible();
});

test('garden_notification_opens_what_it_is_about', async ({ page }) => {
  const { second, chat } = await phone(); const is = async (where: string, kind: string, text: string) => { await page.goto('about:blank'); await pair(page, `&chat=${where}`); await expect(tab(page, kind)).toContainText(text); };
  await is(chat, 'chat', 'They piled the stones'); await is(second, 'group', 'The saw is sharp again.');
  // Whoever still rings is let in from there as well.
  await control({ ring: 'before' }); await is(`0x${createHash('sha256').update('a call of milo').digest('hex')}`, 'call', 'Milo'); await expect(tab(page, 'call').getByRole('button', { name: 'Answer' })).toBeVisible();
});

test('garden_tabs_fit_at_every_width', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a window that changes its size'); test.slow();
  await pair(page); await open(page, 'wallet/me/lists/chats');
  for (const width of [320, 340, 390, 600, 699, 700, 820, 875, 900, 1024, 1180, 1280, 1366, 1440, 1600, 1657, 1920, 2299, 2560, 3440]) for (const height of [560, 1000]) {
    await page.setViewportSize({ width, height }); await expect.poll(() => page.evaluate(() => [window.innerWidth, window.innerHeight].join())).toBe(`${width},${height}`); await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 60)))));
    const found = await page.evaluate(() => {
      const box = (element: Element) => { const { left, right, top, bottom } = element.getBoundingClientRect(); return { left, right, top, bottom }; };
      return { tabs: [...document.querySelectorAll(".tab:not([data-slot='off'])")].map(box).sort((a, b) => a.left - b.left), keys: [...document.querySelectorAll('.rail .key')].map(box), wide: document.documentElement.scrollWidth, over: Math.max(...[...document.querySelectorAll(".tab:not([data-slot='off']) .body")].map((one) => one.scrollWidth - one.clientWidth)) };
    });
    const where = `${width} by ${height}: ${JSON.stringify(found)}`; const { cell, row, one: single, phone: small, tall, top } = plan(width, height); expect(found.wide, where).toBeLessThanOrEqual(width); expect(found.over, where).toBeLessThanOrEqual(0);
    // One tab where two do not fit beside the buttons, and every edge on a line of the ground.
    expect(found.tabs.length, where).toBe(single ? 1 : 2); for (const one of found.tabs) { for (const [at, of] of [[one.left, cell], [one.right, cell], ...(small ? [] : [[one.top, row]])]) expect(Math.abs(at / of - Math.round(at / of)), where).toBeLessThan(0.05); expect(one.bottom, where).toBeLessThanOrEqual(small ? height + 0.5 : (top + tall) * row + 0.5); }
    let end = small ? 0 : Math.max(...found.keys.map((one) => one.left + cell * 2)); for (const one of found.tabs) { expect(one.left, where).toBeGreaterThanOrEqual(end - 0.5); expect(one.right - one.left, where).toBeGreaterThanOrEqual(Math.min(width * 0.85, 300)); end = one.right; } expect(end, where).toBeLessThanOrEqual(width + 0.5);
    // No button stands over another one, or outside the window.
    for (const [i, a] of found.keys.entries()) { expect(a.left >= -0.5 && a.left + cell * 2 <= width + 0.5 && a.top >= -0.5 && a.bottom <= height + 0.5, where).toBe(true); for (const b of found.keys.slice(i + 1)) expect(a.left + cell * 2 <= b.left + 0.5 || b.left + cell * 2 <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, where).toBe(true); }
  }
  // What stands under the row of cubes belongs to it: how much is given ends with the last full one, and all there is with the row.
  await open(page, 'space'); await expect(tab(page, 'space')).toContainText('2.6');
  for (const width of [390, 1440, 1920, 2560]) { await page.setViewportSize({ width, height: 900 }); await expect.poll(() => tab(page, 'space').evaluate((place) => { const end = (what: string) => { const all = place.querySelectorAll(what); return all[all.length - 1].getBoundingClientRect().right; }; return Math.max(Math.abs(end('.space-cubes .cube.is-flower') - end('.space-ends span:first-child')), Math.abs(end('.space-cubes .cube') - end('.space-ends .is-last'))); })).toBeLessThan(1.5); }
});

test('garden_chats_are_pinned_muted_named_and_blocked', async ({ page }) => {
  await pair(page); const { chain, milo } = await phone(); await open(page, 'chats'); const chats = tab(page, 'chats'); const names = chats.locator('.row strong'); await expect(names.first()).toHaveText('Kiraz Street');
  // Everything one can do with somebody stands behind their name, each a line with a flower that opens.
  await open(page, `chats/person=${chain}.${milo}`); const person = tab(page, 'person'); const turn = async (name: string) => { const line = person.getByRole('switch', { name }); await line.click(); await expect(line).toHaveAttribute('aria-checked', 'true'); };
  await turn('Pin to the top'); await turn('Mute'); await person.getByRole('button', { name: 'Nickname' }).click(); await person.getByLabel('Nickname').fill('Neighbour'); await person.getByRole('button', { name: 'Save' }).click(); await expect(person.locator('.person-name')).toContainText('Neighbour'); await expect(person).toContainText('Milo');
  await open(page, 'chats'); await expect(names.first()).toHaveText('Neighbour'); await control({ message: 'Hello?' }); await expect(chats.getByRole('button', { name: /^Neighbour/ })).toContainText('Hello?'); await expect(key(page, 'Dictionary')).toHaveAttribute('aria-label', 'Dictionary, 1 unread');
  // Blocked, they are gone from the chats; it takes two touches, and one brings them back.
  await open(page, `chats/person=${chain}.${milo}`); await person.getByRole('button', { name: 'Block' }).click(); expect(await asked()).not.toContain('block'); await person.getByRole('button', { name: 'Press again' }).click(); await expect(person.getByRole('button', { name: 'Unblock' })).toBeVisible();
  await open(page, 'chats'); await expect(chats).not.toContainText('Neighbour'); await open(page, `person=${chain}.${milo}`); await person.getByRole('button', { name: 'Unblock' }).click(); await expect(person.getByRole('button', { name: 'Block' })).toBeVisible();
});

test('garden_group_is_muted_and_left', async ({ page }) => {
  await pair(page); const { second } = await phone(); await open(page, `chats/group=${second}/about=${second}`); const about = tab(page, 'about'); await expect(about.locator('.lines').first().locator('.line')).toHaveCount(4);
  const quiet = about.getByRole('switch', { name: 'Mute' }); await quiet.click(); await expect(quiet).toHaveAttribute('aria-checked', 'true'); expect(await asked()).toContain('talk.prefs');
  await about.getByRole('button', { name: 'Leave the group' }).click(); await expect(about.getByRole('status')).toBeVisible(); await about.getByRole('button', { name: 'Press again' }).click(); await expect(tab(page, 'chats').locator('.row strong')).not.toContainText(['The workshop']); await expect(page.locator('.tab.is-about, .tab.is-group')).toHaveCount(0);
});

test('garden_list_is_filled_from_the_posts', async ({ page }) => {
  await pair(page); await key(page, 'Blender').click(); await expect(tab(page, 'mix').getByRole('list', { name: 'Your lists' }).getByRole('listitem')).toHaveCount(4); await open(page, 'lists'); const lists = tab(page, 'lists'); await expect(lists.locator('.row')).toHaveCount(3);
  await lists.getByRole('button', { name: 'New list' }).click(); await lists.getByRole('radio', { name: 'Kiraz Street' }).click(); await lists.getByRole('textbox', { name: 'New list' }).fill('Winter'); await lists.getByRole('button', { name: 'Make' }).click(); await expect(lists.locator('.row')).toHaveCount(4); await expect(lists).toContainText('Winter');
  await lists.getByRole('button', { name: /^Winter/ }).click(); const list = tab(page, 'list'); await expect(list).toContainText('Still empty');
  const { chain } = await phone(); await open(page, `mix/pick=${chain}.1`); await tab(page, 'pick').getByRole('switch', { name: 'Winter' }).click(); await expect(tab(page, 'pick').getByRole('switch', { name: 'Winter' })).toHaveAttribute('aria-checked', 'true');
  await open(page, 'lists'); await lists.getByRole('button', { name: /^Winter/ }).click(); await expect(list.locator('.post')).toHaveCount(1); await expect(list).toContainText('The first tomatoes');
  await list.getByRole('button', { name: 'What to do with this list' }).click(); await list.getByRole('button', { name: 'Delete the list' }).click(); await list.getByRole('button', { name: 'Press again' }).click(); await expect(page.locator('.tab.is-list')).toHaveCount(0); await expect(lists).not.toContainText('Winter');
});

/** A hand takes something, goes somewhere with it, and lets it go. */
const carry = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }, wait = 380) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.waitForTimeout(wait); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 8 }); await page.mouse.move(to.x, to.y, { steps: 8 }); await page.waitForTimeout(60); };
test('garden_lists_stand_first_and_a_post_is_carried_into_one_by_the_face_of_who_shared_it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'with a mouse'); await pair(page); await key(page, 'Blender').click(); const mix = tab(page, 'mix'); const shelf = mix.getByRole('list', { name: 'Your lists' }); const first = shelf.getByRole('listitem').first(); await expect(shelf).toBeVisible(); expect((await middle(shelf)).bottom).toBeLessThan((await middle(mix.locator('.post').first())).top);
  const count = async () => Number(/(\d+) posts?$/.exec(await first.getByRole('button').getAttribute('aria-label') ?? '')?.[1]); const before = await count(); const garden = await first.locator('[data-into]').getAttribute('data-garden'); const { chain } = await phone(); expect(garden).toBe(chain); await still(post(page, 'The first tomatoes').locator('.by .face')); const face = await middle(post(page, 'The first tomatoes').locator('.by .face')); const to = await middle(first);
  await carry(page, face, to); await expect(page.locator('.held-face')).toBeVisible(); expect(await page.locator('.held-face img, .held-face svg, .held-face .face').count()).toBeGreaterThan(0); await expect(first.locator('.mix-of')).toHaveClass(/is-over/); await page.mouse.up(); await expect.poll(count).toBe(before + 1); await expect(page.locator('.held-face')).toHaveCount(0); expect(await asked()).toContain('list.add');
  // The way over the pin is still there.
  const other = post(page, 'The stones for the path'); await other.getByRole('button', { name: /dots|More|do with/i }).click(); await expect(other.getByRole('button', { name: 'Add to a list' })).toBeVisible();
});

test('garden_a_post_let_go_over_the_plus_goes_into_the_new_list_and_not_into_one_of_the_same_name', async ({ page, isMobile }) => {
  test.skip(isMobile, 'with a mouse'); await pair(page); await key(page, 'Blender').click(); const mix = tab(page, 'mix'); const shelf = mix.getByRole('list', { name: 'Your lists' }); const labels = () => shelf.locator('[data-into]:not(.is-new)').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label'))); await expect(shelf).toBeVisible(); const before = await labels(); const name = before[0]?.replace(/, \d+ posts?$/, '') ?? ''; await still(post(page, 'The first tomatoes').locator('.by .face'));
  await carry(page, await middle(post(page, 'The first tomatoes').locator('.by .face')), await middle(shelf.locator('.is-new'))); await page.mouse.up(); const field = mix.locator('.new-list input'); await expect(field).toBeFocused(); await field.fill(name); await field.press('Enter'); await expect(field).toHaveCount(0);
  // The one that was there has as many as before, and the new one has this post.
  await expect.poll(async () => (await labels()).sort()).toEqual([...before, `${name}, 1 post`].sort());
});

test('garden_a_tab_is_carried_under_another_and_the_page_goes_on_below', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has room for one'); await pair(page); const { chain } = await phone(); await open(page, `chats/group=${chain}`); const group = tab(page, 'group'); const chats = tab(page, 'chats'); await expect(group).toHaveAttribute('data-slot', 'r'); await expect(chats).toHaveAttribute('data-slot', 'l');
  const box = await middle(group); await carry(page, await middle(chats.locator('.bar-fold')), { x: box.x, y: Math.min(box.bottom - 12, 940) }); await expect(page.locator('.carried')).toBeVisible(); await page.mouse.up(); await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#/d.group=${chain}/+d.chats`); await page.waitForTimeout(500);
  // Nothing was pressed together: the lower one goes on below the page, and the whole page comes up to it by whole cubes.
  const [up, low] = [await middle(group), await middle(chats)]; expect(up.width).toBeCloseTo(low.width, 0); expect(low.top).toBeGreaterThanOrEqual(up.bottom - 1); expect(low.bottom).toBeGreaterThan(1000); const top = up.top; await page.mouse.move(1300, 60); await page.mouse.wheel(0, 700); await page.waitForTimeout(900); const moved = top - (await middle(group)).top; expect(moved).toBeGreaterThan(60); const { row } = plan(1440, 1000); expect(Math.abs(moved / row - Math.round(moved / row))).toBeLessThan(0.05);
  // Another one comes beside them, and not under them; and with the arrow it is alone again.
  await page.mouse.wheel(0, -2000); await page.waitForTimeout(700); await key(page, 'Wallet').click(); await expect(tab(page, 'wallet')).toBeVisible(); expect(await page.evaluate(() => location.hash)).toBe(`#/d.group=${chain}/+d.chats/s.wallet`); await expect(group).toHaveAttribute('data-slot', 'l');
});

test('garden_another_colour_leaves_the_ground_where_the_page_was_moved_to', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has room for one'); await pair(page); const { chain } = await phone(); await open(page, `d.group=${chain}/+d.chats/s.settings`); await expect(tab(page, 'chats')).toBeVisible(); await tab(page, 'settings').getByRole('button', { name: 'Colour ring', exact: true }).click(); await tab(page, 'settings').getByRole('slider', { name: 'Colour', exact: true }).focus();
  const top = (await middle(tab(page, 'group'))).top; await page.mouse.move(1425, 60); await page.mouse.wheel(0, 700); await expect.poll(async () => top - (await middle(tab(page, 'group'))).top).toBeGreaterThan(60); await page.waitForTimeout(900);
  /** How much of each cube is painted: the open ones are in flower, and their colour does not count. */
  const flowers = () => page.locator('.ground canvas').first().evaluate((one) => { const canvas = one as HTMLCanvasElement; const style = getComputedStyle(document.documentElement); const [columns, rows] = ['--columns', '--rows'].map((name) => parseFloat(style.getPropertyValue(name))); const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height); const out: number[] = Array.from({ length: columns * rows }, () => 0); for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) out[Math.floor((y / canvas.height) * rows) * columns + Math.floor((x / canvas.width) * columns)] += data[(y * canvas.width + x) * 4 + 3]; return out.map((sum) => Math.round(sum / 2000)); });
  const before = await flowers(); expect(new Set(before).size, 'some of them are open').toBeGreaterThan(3); const hue = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--hue')); const was = await hue(); await page.keyboard.press('ArrowRight'); await expect.poll(hue).not.toBe(was); await page.waitForTimeout(300); expect(await flowers()).toEqual(before);
});
test('garden_an_edge_is_drawn_a_cube_at_a_time', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has room for one'); await pair(page); const { chain } = await phone(); await open(page, `chats/group=${chain}`); const group = tab(page, 'group'); await expect(group).toBeVisible(); await page.waitForTimeout(400); const { cell, row } = plan(1440, 1000); const before = await middle(group); const grip = group.locator('.grip.is-l'); await expect(grip).toHaveAttribute('data-cursor', 'wide');
  await carry(page, { x: before.left, y: before.y }, { x: before.left - cell * 4.2, y: before.y }, 20); await expect(page.locator('html')).toHaveAttribute('data-holds', 'wide'); await page.mouse.up(); await page.waitForTimeout(500); const wide = await middle(group); expect(Math.round((wide.width - before.width) / cell)).toBe(4); expect(wide.right).toBeCloseTo(before.right, 0);
  // All the way, and it has the page for itself; drawn back, the other one is there again.
  await carry(page, { x: wide.left, y: wide.y }, { x: 40, y: wide.y }, 20); await page.mouse.up(); await expect(tab(page, 'chats')).toHaveCount(0); const all = await middle(group); expect(all.width).toBeGreaterThan(1100); await carry(page, { x: all.left, y: all.y }, { x: before.left, y: all.y }, 20); await page.mouse.up(); await expect(tab(page, 'chats')).toBeVisible();
  // And its lower edge up and down.
  const now = await middle(group); const low = group.locator('.grip.is-low'); await expect(low).toHaveAttribute('data-cursor', 'tall'); await carry(page, { x: now.x, y: now.bottom }, { x: now.x, y: now.bottom - row * 6 }, 20); await page.mouse.up(); await page.waitForTimeout(500); expect(Math.round((now.bottom - (await middle(group)).bottom) / row)).toBe(6);
  // The keys do the same from its arrow: the edge on the right, and the lower one.
  const short = await middle(group); const fold = group.locator('.bar-fold'); await fold.focus(); await page.keyboard.press('Control+Shift+ArrowLeft'); await page.keyboard.press('Control+Shift+ArrowDown'); await expect.poll(async () => Math.round((short.width - (await middle(group)).width) / cell)).toBe(1); await expect.poll(async () => Math.round(((await middle(group)).bottom - short.bottom) / row)).toBe(1);
});

/** Until something that comes in from the side stands where it stays. */
const still = async (one: Locator) => { let last = ''; await expect.poll(async () => { const now = JSON.stringify(await one.boundingBox()); const same = now === last; last = now; return same; }, { intervals: [120] }).toBe(true); };
test('garden_the_part_of_a_picture_one_wants_is_chosen_before_it_is_kept', async ({ page }) => {
  await pair(page); await open(page, 'edit'); const edit = tab(page, 'edit'); await edit.locator('input[type="file"]').first().setInputFiles({ name: 'path.webp', mimeType: 'image/webp', buffer: await readFile(root + 'tests/garden/stones.webp') }); const square = edit.getByRole('slider', { name: 'Move and size the square' }); await expect(square).toBeVisible(); await expect(edit.getByRole('textbox')).toHaveCount(0); expect(await page.evaluate(() => location.hash)).toMatch(/edit$/);
  await still(square); const whole = await middle(edit.locator('.crop-place')); const at = await middle(square); expect(at.width).toBeCloseTo(Math.min(whole.width, whole.bottom - whole.top) * 0.82, 0); await square.focus(); await page.keyboard.press('-'); await expect.poll(async () => (await middle(square)).width).toBeLessThan(at.width); await page.keyboard.press('ArrowRight'); await expect.poll(async () => (await middle(square)).x).toBeGreaterThan(at.x);
  await edit.getByRole('button', { name: 'Take this part' }).click(); await expect(edit.getByRole('textbox').first()).toBeVisible(); await expect(edit.locator('.crop')).toHaveCount(0); await edit.getByRole('button', { name: 'Save', exact: true }).click(); await expect.poll(asked).toContain('profile.set');
});

test('garden_a_face_that_is_held_is_seen_large_beside_the_chat', async ({ page, isMobile }) => {
  test.skip(isMobile, 'with a mouse'); await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); const chat = tab(page, 'chat'); const face = chat.locator('.whose').first(); await expect(face).toBeVisible(); await face.click(); await expect(tab(page, 'person')).toBeVisible(); await open(page, `chat=${chain}.${id}`); await expect(tab(page, 'person')).toHaveCount(0);
  const at = await middle(face); await page.mouse.move(at.x, at.y); await page.mouse.down(); await expect(tab(page, 'picture')).toBeVisible(); await page.mouse.up(); await expect(tab(page, 'picture').locator('.view')).toBeVisible(); await expect(tab(page, 'person')).toHaveCount(0); await expect(chat).toBeVisible();
});

test('garden_a_message_says_when_it_was_written_and_whoever_writes_is_seen_writing', async ({ page }) => {
  await pair(page); const { chain, chat: session } = await phone(); await open(page, `group=${chain}`); const group = tab(page, 'group'); const one = said(group, 'Who has the long ladder?'); await expect(one).toBeVisible(); await expect(group.locator('.said-note time')).toHaveCount(0);
  await one.locator('.bubble').click(); const time = one.locator('.said-note time'); await expect(time).toBeVisible(); await expect(time).toHaveText(/\d{1,2} \w+ \d{4}.*\d{2}:\d{2}/); await expect(time).toHaveAttribute('datetime', /^\d{4}-\d\d-\d\dT/); await one.locator('.bubble').click(); await expect(time).toHaveCount(0);
  // The flower that thinks opens and closes where their words will be, and goes when nobody writes any more.
  await control({ writes: { who: 'theo' } }); const writes = group.locator('.said.is-writing'); await expect(writes).toHaveCount(1); await expect(writes.locator('.bubble')).toHaveAttribute('aria-label', 'Theo is writing'); await expect(writes.locator('.bubble svg, .bubble canvas').first()).toBeVisible(); await control({ writes: null }); await expect(writes).toHaveCount(0);
  // Of a chat of two only those two are told.
  await control({ writes: { who: 'milo', session } }); await page.waitForTimeout(700); await expect(writes).toHaveCount(0); await open(page, `chat=${chain}.${session}`); await expect(tab(page, 'chat').locator('.said.is-writing')).toHaveCount(1); await control({ writes: null });
});

const world = (page: Page) => page.locator('.play-world .soon'); /** Until somebody stands there: a page without a graphics card needs a while for that. */
const lands = async (page: Page) => { await expect(world(page)).toHaveAttribute('data-state', 'there', { timeout: 120_000 }); };
const hash = (page: Page) => page.evaluate(() => location.hash);
const layer = (page: Page, name: string) => world(page).getByRole('switch', { name, exact: true });
test('garden_whoever_comes_to_play_is_led_into_their_group_and_finds_the_others_there', async ({ page, isMobile }) => {
  test.setTimeout(480_000); await page.setViewportSize(isMobile ? { width: 360, height: 640 } : { width: 700, height: 480 }); await page.goto('garden/#invite=budlum-com-plays'); await expect(page.getByText('the game of your friends opens')).toBeVisible(); await expect(page.locator('a[href*="invite=budlum-com-plays"]').first()).toBeAttached();
  await pair(page, '&invite=budlum-com-plays'); const { chain, second } = await phone(); await expect.poll(() => hash(page)).toBe(`#/d.land=${chain}`); await lands(page);
  // The groups stand under their layer, and one goes from one to the other without leaving the world.
  await world(page).getByRole('button', { name: 'Layers' }).click(); await expect(layer(page, 'Garden')).toHaveAttribute('aria-checked', 'true'); await expect(layer(page, 'Budlum network')).toHaveAttribute('aria-checked', 'false'); const groups = world(page).getByRole('group', { name: 'Your groups' }).getByRole('button'); await expect(groups).toHaveCount(2); await expect(groups.first()).toHaveAttribute('aria-pressed', 'true'); await groups.nth(1).click(); await expect.poll(() => hash(page)).toBe(`#/d.land=${second}`); await expect(groups.nth(1)).toHaveAttribute('aria-pressed', 'true'); await expect(world(page)).toHaveAttribute('data-state', 'there');
  // Whoever shuts it is alone on the ground, with nobody to speak with.
  const book = page.locator('.play-book'); await expect(book).toHaveCount(1); await layer(page, 'Garden').click(); await expect(groups).toHaveCount(0); await expect(book).toHaveCount(0); await expect(world(page).locator('.name')).toHaveCount(0); await layer(page, 'Garden').click(); await expect.poll(() => hash(page)).toBe(`#/d.land=${second}`);
});

test('garden_the_land_of_all_wallets_opens_over_the_same_ground_and_strangers_speak_there', async ({ page, isMobile }) => {
  test.setTimeout(600_000); await page.setViewportSize(isMobile ? { width: 360, height: 640 } : { width: 700, height: 480 }); await control({ walks: [44, 20] }); await pair(page); const { chain } = await phone(); await open(page, `land=${chain}`); await lands(page); await expect(world(page).locator('.name', { hasText: 'Deniz' })).toHaveCount(0); const before = await world(page).getAttribute('data-at');
  await world(page).getByRole('button', { name: 'Layers' }).click(); await layer(page, 'Budlum network').click(); await expect.poll(() => hash(page)).toBe(`#/d.land=${chain}.n`); await expect(layer(page, 'Budlum network')).toHaveAttribute('aria-checked', 'true'); expect(Math.hypot(...(await world(page).getAttribute('data-at') ?? '').split(' ').map((v, i) => Number(v) - Number((before ?? '').split(' ')[i])))).toBeLessThan(40);
  // The app is told where this user is, and somebody who walks there is seen, whom nobody of the group knows.
  await expect.poll(async () => (await (await fetch(`http://127.0.0.1:47613/stood`)).json()).at(-1)).toEqual([44, 20]); await expect(world(page).locator('.name', { hasText: 'Deniz' })).toBeAttached();
  // An address leads to somebody, and a cube to where it is; one that nobody has is said to be none.
  const seek = world(page).getByLabel('Coordinate or address'); await seek.fill(`0x${'ab'.repeat(32)}`); await seek.press('Enter'); await expect(world(page).getByText('This address has no place on the testnet')).toBeVisible(); await seek.fill('61, -8'); await seek.press('Enter'); await expect(world(page).getByRole('button', { name: 'Layers' })).toHaveAttribute('aria-expanded', 'false'); await expect.poll(async () => (await (await fetch(`http://127.0.0.1:47613/stood`)).json()).at(-1), { timeout: 90_000 }).toEqual([60, -8]); await lands(page);
  // The book keeps what the group says apart from what strangers do.
  await page.getByRole('button', { name: /^Chats/ }).click(); const talks = page.locator('.play-pane.is-left .tab.is-talks'); await expect(talks.locator('.row')).toHaveCount(1); await expect(talks.getByText('You have not written with anybody here yet.')).toBeVisible();
});

test('garden_whoever_is_led_to_a_cube_or_to_somebody_begins_there', async ({ page, isMobile }) => {
  test.setTimeout(480_000); await page.setViewportSize(isMobile ? { width: 360, height: 640 } : { width: 700, height: 480 }); const stood = async () => (await (await fetch('http://127.0.0.1:47613/stood')).json()).at(-1) as [number, number] | undefined;
  // A cube that was sought where there was no Garden yet. Nobody lives there.
  await pair(page, '&invite=budlum-com-plays-net-x31y-20'); const { chain, theo } = await phone(); await expect.poll(() => hash(page)).toBe(`#/d.land=${chain}.o`); await lands(page); await expect.poll(stood, { timeout: 90_000 }).toEqual([30, -20]); await expect(world(page).locator('.name')).toHaveCount(0);
  // A wallet of budlum.xyz that somebody wants to speak with: one stands before it, and the chat is open.
  await page.goto('about:blank'); await pair(page, `&invite=budlum-com-plays-talk-a${theo.replace(/^0x/, '')}`); const pane = page.locator('.play-pane'); await expect(pane.locator('textarea')).toBeVisible({ timeout: 120_000 }); await lands(page); await expect.poll(stood, { timeout: 90_000 }).toEqual([60, -8]); await expect(pane.locator('.bar-words strong')).toHaveText(new RegExp(`^${theo.slice(0, 6)}`));
});

test('garden_what_a_stranger_sends_comes_only_when_it_is_asked_for', async ({ page }) => {
  await control({ sends: 'deniz' }); await pair(page); const { deniz } = await phone(); const taken = async () => (await (await fetch('http://127.0.0.1:47613/taken')).json() as string[]).map((one) => one.split('-').at(-1)); const at = `0x${createHash('sha256').update(deniz).digest('hex')}`;
  await open(page, `chat=${LAND}.${at}`); const chat = page.locator('.tab.is-talk'); await expect(chat.locator('.said')).toHaveCount(3); const picture = chat.getByRole('button', { name: /^Open the picture, / }); const voice = chat.getByRole('button', { name: /^Play, / }).first();
  await expect(picture).toBeVisible(); await expect(voice).toBeVisible(); await page.waitForTimeout(1500); expect(await taken()).toEqual([]); await expect(chat.locator('img[alt="bed.webp"], audio, video')).toHaveCount(0);
  // One touch, and that one comes; the others stay where they are.
  await picture.click(); await expect(chat.locator('img[alt="bed.webp"]')).toBeVisible(); expect(await taken()).toEqual(['0']); await voice.click(); await expect(chat.locator('audio')).toHaveCount(1); await expect.poll(taken).toEqual(['0', '1']); await expect(chat.locator('video')).toHaveCount(0);
});

/** Until the page was painted twice more, however long that takes. */
const painted = (page: Page) => page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => { done(); }); }); }));
/** Something is taken hold of and moved, by a hand on a mouse or by a finger, as soon as what has to come first has come. */
const pulls = async (page: Page, finger: boolean, [x, y]: readonly [number, number], [dx, dy]: readonly [number, number], first: () => Promise<void>) => {
  const way = Array.from({ length: 5 }, (_, i) => ({ x: x + (dx * (i + 1)) / 5, y: y + (dy * (i + 1)) / 5 })); if (!finger) { /* At once: what a mouse is over goes on its way. */ await Promise.all([page.mouse.move(x, y), page.mouse.down()]); await first(); await painted(page); for (const to of way) { await page.mouse.move(to.x, to.y); await page.waitForTimeout(60); } await page.mouse.up(); return; }
  const hand = await page.context().newCDPSession(page); const says = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) => hand.send('Input.dispatchTouchEvent', { type, touchPoints }); await says('touchStart', [{ x, y }]); await first(); await painted(page); for (const to of way) { await says('touchMove', [to]); await page.waitForTimeout(60); } await says('touchEnd', []);
};
test('garden_a_character_of_ones_own_is_made_from_its_name_to_its_hair_and_is_found_again', async ({ page, isMobile }) => {
  test.setTimeout(1_500_000); const wide = isMobile ? 360 : 700; await page.setViewportSize({ width: wide, height: isMobile ? 640 : 480 }); await pair(page); const { chain } = await phone(); await open(page, `land=${chain}`); await lands(page);
  const kept = async () => { const { made, worn } = await (await fetch('http://127.0.0.1:47613/made')).json() as { made: [string, unknown][]; worn: unknown }; return { many: made.length, worn, last: made.length ? readRecipe(made.at(-1)?.[1]) : null }; };
  const menu = world(page).locator('.open'); const plus = world(page).getByRole('button', { name: 'Make your own character' }); const name = world(page).getByRole('textbox', { name: 'Name of your character' }); const part = (one: string) => world(page).locator(`.maker-part[data-part="${one}"]`);
  await menu.click(); await plus.click(); await expect(name).toBeVisible({ timeout: 120_000 }); await name.fill('Ayaz'); const box = await name.boundingBox(); expect(box?.x ?? -1).toBeGreaterThanOrEqual(0); expect((box?.x ?? wide) + (box?.width ?? 0)).toBeLessThanOrEqual(wide);
  // A page is pulled out of the top of the book, and hangs there as hair. They stand still, a hand takes hold of the top, that brings it near for as long as the hand is there, and then it pulls: right where a picture takes a second as well.
  const makes = (what: 'all' | 'head', timeout: number) => expect(world(page)).toHaveAttribute('data-makes', what, { timeout });
  const top = async () => { let was = [0, 0]; await expect(async () => { const at = await part('hair').boundingBox(); if (!at) throw new Error('there is no head'); const here = [at.x + at.width / 2 + 8, at.y + at.height / 2 + 10]; const far = Math.hypot(here[0] - was[0], here[1] - was[1]); was = here; await painted(page); expect(far).toBeLessThan(2); await makes('all', 100); }).toPass({ timeout: 240_000 }); return [was[0], was[1]] as const; };
  await expect(async () => { await pulls(page, isMobile, await top(), [isMobile ? 50 : 70, isMobile ? -60 : -70], () => makes('head', 240_000)); await expect.poll(async () => (await kept()).last?.hair.length ?? 0, { timeout: 120_000 }).toBeGreaterThan(0); }).toPass({ timeout: 900_000 });
  // Other eyes, other limbs, and a colour for what was touched last.
  await part('lid').focus(); await page.keyboard.press('Enter'); await part('limb').focus(); await page.keyboard.press('Enter'); await world(page).getByRole('radio', { name: 'Thick' }).press('Enter'); await world(page).getByRole('radio', { name: 'Long' }).press('Enter'); const pencil = world(page).getByRole('button', { name: /^Pencil/ }); await pencil.focus(); await page.keyboard.press('Enter'); await expect(pencil).toHaveAttribute('aria-expanded', 'true'); const ring = world(page).getByRole('slider', { name: 'Our colours' }); await ring.press('ArrowRight'); await ring.press('ArrowRight');
  await expect.poll(async () => { const { last } = await kept(); return last && [last.name, last.eye, last.thick, last.long, last.inks.limb === last.inks.cover]; }, { timeout: 240_000 }).toEqual(['Ayaz', 1, 2, 2, false]);
  // They walk on as who they made, and the next plus is somebody new: an arrow leads back.
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await expect(name).toHaveCount(0, { timeout: 60_000 }); await expect.poll(async () => typeof (await kept()).worn, { timeout: 60_000 }).toBe('string'); await menu.click(); await expect(world(page).getByRole('button', { name: 'Ayaz' })).toBeVisible(); await plus.click(); await expect(name).toHaveValue('', { timeout: 120_000 }); const before = world(page).getByRole('button', { name: 'The one before' }); await expect(before).toBeVisible(); await before.focus(); await page.keyboard.press('Enter'); await expect(name).toHaveValue('Ayaz'); await page.keyboard.press('Escape'); await expect(name).toHaveCount(0, { timeout: 60_000 }); expect((await kept()).many, 'a blank one was never there').toBe(1);
});

test('garden_whoever_does_not_carry_the_testnet_is_asked_before_its_land_opens', async ({ page }) => {
  test.setTimeout(480_000); await page.setViewportSize({ width: 700, height: 480 }); await control({ testnet: false }); await pair(page); const { chain } = await phone(); await open(page, `land=${chain}`); await lands(page); await world(page).getByRole('button', { name: 'Layers' }).click(); await layer(page, 'Budlum network').click();
  // What the garden asks there stands where the layers were, and the land opens as soon as it is answered.
  const asks = page.locator('.play-pane .tab.is-blocks'); await expect(asks).toBeVisible(); expect(await hash(page)).toBe(`#/d.land=${chain}/d.blocks=budlum`); await control({ testnet: true }); await expect.poll(() => hash(page)).toBe(`#/d.land=${chain}.n`); await expect(asks).toHaveCount(0); await world(page).getByRole('button', { name: 'Layers' }).click(); await expect(layer(page, 'Budlum network')).toHaveAttribute('aria-checked', 'true');
});

test('garden_an_app_from_before_has_the_garden_and_is_asked_to_be_renewed_for_the_rest', async ({ page }) => {
  test.setTimeout(480_000); await page.setViewportSize({ width: 700, height: 480 }); await control({ version: '1.4.2' }); await pair(page); const { chain } = await phone(); await open(page, `land=${chain}`); await lands(page); await world(page).getByRole('button', { name: 'Layers' }).click(); await layer(page, 'Budlum network').click(); await expect(world(page).getByText('Update the Garden app to open the Budlum network')).toBeVisible(); await expect(layer(page, 'Garden')).toHaveAttribute('aria-checked', 'true'); await page.keyboard.press('Escape');
  await world(page).getByRole('button', { name: 'Choose' }).click(); await world(page).getByRole('button', { name: 'Make your own character' }).click(); await expect(world(page).getByText('Update the Garden app to make your own character')).toBeVisible(); expect(await asked()).not.toContain('made.keep');
});

test('garden_somebody_makes_a_character_of_their_own_and_the_app_keeps_it', async ({ page, isMobile }) => {
  test.setTimeout(600_000); await page.setViewportSize(isMobile ? { width: 360, height: 640 } : { width: 800, height: 560 }); await pair(page); const { chain } = await phone(); await open(page, `land=${chain}`); await lands(page); await world(page).getByRole('button', { name: 'Choose' }).click(); const people = world(page).getByRole('group', { name: 'Who walks' }).getByRole('button'); await expect(people).toHaveCount(5); await world(page).getByRole('button', { name: 'Make your own character' }).click();
  // The name is the first thing there is to do, and the world is theirs alone meanwhile.
  const name = world(page).getByLabel('Name of your character'); await expect(name).toBeVisible({ timeout: 120_000 }); await expect(page.getByRole('button', { name: 'Leave the game' })).toBeHidden(); await name.fill('Ay\u015fe'); await name.press('Enter');
  // All that a hand does on the book can be done with the keys as well.
  await world(page).getByRole('button', { name: 'Other eyes' }).press('Enter'); await world(page).getByRole('button', { name: 'Arms and legs', exact: true }).press('Enter'); await world(page).getByRole('radio', { name: 'Thick', exact: true }).press('Enter'); await world(page).getByRole('button', { name: /^Pencil/ }).click(); await expect(world(page).getByRole('slider', { name: 'Our colours' })).toBeVisible(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await expect(name).toHaveCount(0, { timeout: 60_000 });
  const made = async () => (await (await fetch('http://127.0.0.1:47613/made')).json()) as { made: [string, { name: string; eye: number; limbs: number[] }][]; worn: string | null }; await expect.poll(async () => (await made()).made.map(([, one]) => [one.name, one.eye, one.limbs[0]])).toEqual([['Ay\u015fe', 1, 2]]); await expect.poll(async () => (await made()).worn === (await made()).made[0][0]).toBe(true);
  // It stands beside the four from now on, and whoever pressed the plus by mistake leaves nothing behind.
  await world(page).getByRole('button', { name: 'Choose' }).click(); await expect(people).toHaveCount(6); await world(page).getByRole('button', { name: 'Make your own character' }).click(); await expect(name).toBeVisible({ timeout: 120_000 }); await page.keyboard.press('Escape'); await expect(name).toHaveCount(0, { timeout: 60_000 }); expect((await made()).made).toHaveLength(1);
});

test('garden_a_group_has_its_game_and_whoever_goes_in_is_seen', async ({ page, isMobile }) => {
  test.setTimeout(840_000); await page.setViewportSize(isMobile ? { width: 360, height: 640 } : { width: 620, height: 460 }); await pair(page); const { chain, theo } = await phone(); await open(page, `group=${chain}`); const group = tab(page, 'group'); await group.getByRole('button', { name: 'Add something' }).click(); await group.getByRole('button', { name: 'Game', exact: true }).click(); await control({ play: ['theo', 'milo'] });
  await lands(page); expect(await page.evaluate(() => location.hash)).toBe(`#/d.group=${chain}/d.land=${chain}`); await expect(page.locator('.rail')).toHaveCount(0); expect(await asked()).toContain('chat.send');
  // The others have their names over them, or beside a pin when they are far away.
  await expect(world(page).locator('.name', { hasText: 'Theo' })).toBeAttached(); await expect(world(page).locator('.name.is-far', { hasText: 'Milo' })).toBeAttached(); /* Of the others their character is there, and no pin leads to them. */ await expect.poll(() => world(page).locator('.name.is-far').evaluateAll((all) => all.filter((one) => (one as HTMLElement).style.opacity !== '0').map((one) => one.textContent).filter((name) => name !== 'Theo' && name !== 'Milo'))).toEqual([]);
  // Everybody's life stands beside their names, above on the left, and this user's below in the middle.
  await control({ life: { who: 'theo', petals: 10 } }); const lives = world(page).locator('.lives > li'); await expect(lives).toHaveCount(3); await expect(lives.filter({ hasText: 'Theo' })).toContainText('2.5'); await expect(lives.first()).toContainText('10'); await expect(world(page).locator('.life > .life-cube')).toHaveCount(10);
  // What everybody says stands at the book, on the left, one's own words as well; and it is the chat of the garden.
  const book = page.getByRole('button', { name: /^Chats/ }); await book.click(); const talk = page.locator('.play-pane.is-left .tab.is-group'); await expect(talk).toBeVisible(); await expect(talk.locator('.said.is-own').filter({ hasText: 'is in the game' })).toBeVisible(); const [own, other] = [await middle(talk.locator('.said.is-own .bubble').first()), await middle(talk.locator('.said:not(.is-own) .bubble').first())]; expect(own.left).toBeCloseTo(other.left, 0);
  await talk.getByLabel('Write', { exact: true }).fill('wasd'); await talk.getByRole('button', { name: 'Send', exact: true }).click(); await expect(talk.locator('.said').last()).toContainText('wasd'); /* Whoever writes on a small screen has all of it for that, and the arrow leads back. */ await talk.getByRole('button', { name: /^Close/ }).click(); await expect(talk).toHaveCount(0);
  // Whoever is blocked is not seen here either.
  await book.click(); await talk.getByRole('button', { name: 'The picture of Theo' }).or(talk.locator('.whose[aria-label="Theo"]')).first().click(); const person = page.locator('.play-pane.is-left .tab.is-person'); /* Pressed twice with the key: where nothing but the processor draws the world, a mouse waits longer for its place to be still than the button waits for the second press. */ await person.getByRole('button', { name: 'Block', exact: true }).focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await expect(person.getByRole('button', { name: 'Unblock' })).toBeVisible({ timeout: 90_000 }); await expect(world(page).locator('.name', { hasText: 'Theo' })).toHaveCount(0); await person.getByRole('button', { name: 'Unblock' }).click(); await expect(world(page).locator('.name', { hasText: 'Theo' })).toBeAttached();
  // Whoever leaves plays no more: from then on their character lives on their lot, where it may be seen from ours. And the page is as it was.
  await control({ play: ['milo'] }); await expect(lives).toHaveCount(2); await expect(lives.filter({ hasText: 'Theo' })).toHaveCount(0); await page.getByRole('button', { name: 'Leave the game' }).click(); await expect(tab(page, 'group')).toBeVisible(); await expect(page.locator('.play')).toHaveCount(0); expect(theo).toMatch(/^0x/);
});

test('garden_who_rings_in_the_game_is_seen_before_any_other_pane', async ({ page, isMobile }) => {
  test.setTimeout(480_000); await page.setViewportSize(isMobile ? { width: 360, height: 640 } : { width: 700, height: 480 }); await pair(page); const { chain, theo } = await phone(); await control({ play: ['theo'] }); await open(page, `land=${chain}/q.person=${chain}.${theo}`); const beside = page.locator('.play-pane.is-beside'); await expect(beside.locator('.tab.is-person')).toBeVisible({ timeout: 120_000 }); await lands(page);
  // The address alone says whom the pane is about: it stands with them.
  if (!isMobile) await expect(beside).not.toHaveClass(/is-docked/, { timeout: 90_000 });
  await control({ ring: 'video' }); const call = page.locator('.play-pane.is-left .tab.is-call'); await expect(call.getByRole('button', { name: 'Answer' })).toBeVisible(); await expect(beside).toBeHidden(); await call.getByRole('button', { name: 'Decline' }).click(); await expect(call).toHaveCount(0); await expect(beside.locator('.tab.is-person')).toBeVisible();
  // The book brings the group's words before it, and a second touch takes them away.
  const book = page.getByRole('button', { name: /^Chats/ }); await book.click(); const talk = page.locator('.play-pane.is-left'); await expect(talk.locator('.tab.is-group')).toBeVisible(); await expect(beside).toBeHidden(); await book.click(); await expect(talk).toHaveCount(0); await expect(beside).toBeVisible();
  // With room for both, neither lies over the other.
  if (isMobile) return; await page.setViewportSize({ width: 1000, height: 480 }); await book.click(); await expect(talk.locator('.tab.is-group')).toBeVisible(); await expect.poll(async () => (await middle(beside)).left - (await middle(talk)).right, { timeout: 90_000 }).toBeGreaterThan(0);
});

test('garden_the_game_of_a_group_one_is_not_in_leads_to_the_page', async ({ page }) => {
  await pair(page); await open(page, 'wallet/land=0x4741000000000001/d.chats'); await expect(tab(page, 'wallet')).toBeVisible(); await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/(s\.)?wallet$/); await expect(page.locator('.play')).toHaveCount(0);
  // The buttons move what is seen.
  await key(page, 'Blender').click(); await expect(tab(page, 'mix')).toBeVisible();
});

test('garden_a_key_opens_the_chat_with_whoever_is_nearest_and_one_gives_them_coins', async ({ page, isMobile }) => {
  test.skip(isMobile, 'walks with the keys'); test.setTimeout(720_000); await page.setViewportSize({ width: 700, height: 480 }); await control({ asks: true }); await pair(page); const { chain, theo } = await phone(); await control({ play: ['theo'] }); await open(page, `land=${chain}`); await lands(page);
  const beside = page.locator('.play-pane.is-beside'); for (let i = 0; i < 40 && !(await beside.count()); i++) { const [x, z] = (await world(page).getAttribute('data-at') ?? '0 0').split(' ').map(Number); const [dx, dz] = [40 - x, 12 - z]; /* As near as one has to be to give somebody something, and a slow page needs no nearer. */ if (Math.hypot(dx, dz) < 44) break; const keys = [dx > 9 ? 'KeyA' : dx < -9 ? 'KeyD' : '', dz > 9 ? 'KeyW' : dz < -9 ? 'KeyS' : ''].filter(Boolean); for (const one of keys) await page.keyboard.down(one); await page.waitForTimeout(500); for (const one of keys) await page.keyboard.up(one); await page.waitForTimeout(250); }
  // Nothing opens by itself, and a press with the mouse opens nothing either: that is for the game.
  await page.waitForTimeout(1200); await expect(beside).toHaveCount(0); const name = await world(page).locator('.name', { hasText: 'Theo' }).boundingBox(); if (name) await page.mouse.click(name.x + name.width / 2, name.y + name.height + 24); await page.waitForTimeout(600); await expect(beside).toHaveCount(0);
  await page.keyboard.press('KeyQ'); await page.waitForTimeout(400); await expect(beside).toHaveCount(0);
  // The key does, and one writes there at once: Enter sends, and with Shift there is a new line. Nobody hears of a chat before the first word.
  await page.keyboard.press('KeyC'); await expect(beside.locator('.tab.is-chat')).toContainText('Theo'); const field = beside.getByLabel('Write', { exact: true }); await expect(field).toBeFocused(); await expect(field).toHaveValue(''); expect(await asked()).not.toContain('chat.open'); await page.keyboard.type('Over here'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('quick'); await expect(field).toHaveValue('Over here\nquick'); await page.keyboard.press('Enter'); await expect(field).toHaveValue(''); await expect(beside.locator('.said').last()).toContainText('Over here'); expect(await asked()).toContain('chat.open');
  // From there to the person, and from the person to what one gives them: all of it in one place, and the arrow leads back.
  await beside.locator('.bar-words').click(); await expect(beside.locator('.tab')).toHaveCount(1); await beside.locator('.tab.is-person').getByRole('button', { name: 'Send', exact: true }).click(); await beside.getByLabel('Amount').fill('1000'); await beside.locator('.pay-line .press').click(); await control({ says: 'yes' }); await expect(beside.locator('.pay-state')).toHaveText('Sent'); await expect(world(page)).toHaveAttribute('data-act', 'give', { timeout: 90_000 }); await control({ gives: { from: 'theo', coins: 2 } }); await expect(world(page)).toHaveAttribute('data-act', 'catch', { timeout: 90_000 });
  await beside.getByRole('button', { name: 'Close Wallet' }).click(); await expect(beside.locator('.tab.is-person')).toBeVisible(); expect(theo).toMatch(/^0x/);
});

test('garden_bud_is_sent_in_one_line_and_confirmed_on_the_phone', async ({ page }) => {
  await control({ asks: true }); await pair(page); await key(page, 'Wallet').click(); const wallet = tab(page, 'wallet'); const people = await phone();
  await expect(wallet.locator('.figure')).toHaveText('1,000BUD'); await expect(wallet.locator('.do')).toHaveText(['Receive', 'Send']); await expect(wallet.getByLabel('To whom')).toBeVisible();
  await wallet.getByRole('button', { name: 'Receive', exact: true }).click(); await expect(wallet.getByRole('img', { name: 'Your address' })).toBeVisible(); await expect(wallet.locator('.copy')).toContainText(people.rosa.slice(0, 6));
  // Nothing opens for it: one line comes out under the number, to whom and how much.
  await wallet.getByRole('button', { name: 'Send', exact: true }).first().click(); await expect(wallet.getByRole('img', { name: 'Your address' })).toHaveCount(0); await expect(wallet.locator('.pay-people button')).toHaveCount(4); expect(await page.locator('.tab').count()).toBe(1);
  await wallet.getByLabel('To whom').fill('mi'); await expect(wallet.locator('.pay-people button')).toHaveText([/Milo$/]); await wallet.locator('.pay-people button').click(); const go = wallet.locator('.pay-line').getByRole('button', { name: 'Send' }); await expect(go).toBeDisabled();
  await wallet.getByLabel('Amount in BUD').fill('2000'); await expect(wallet.getByRole('alert')).toBeVisible(); await expect(go).toBeDisabled(); await wallet.getByLabel('Amount in BUD').fill('12'); await go.click();
  // The phone asks its user; the page waits, and can stop waiting.
  const state = wallet.locator('.pay-state'); await expect(state).toHaveText(/^Confirm it in the app/); await expect(wallet.locator('.figure')).toHaveText('1,000BUD'); await control({ says: 'yes' }); await expect(state).toHaveText('Sent'); await expect(wallet.locator('.figure')).toHaveText('988BUD');
  // Whoever is no member has an address.
  await wallet.locator('.pay-who').click(); await wallet.getByLabel('To whom').fill('0x12'); await expect(go).toBeDisabled(); await wallet.getByLabel('To whom').fill(`0x${'cd'.repeat(32)}`); await expect(wallet.locator('.pay-who')).toContainText('0xcdcd');
});

test('garden_phone_confirms_while_the_app_is_not_in_front', async ({ page, isMobile }) => {
  await control({ asks: true }); await pair(page); await open(page, 'keys'); const keys = tab(page, 'keys'); const show = keys.getByRole('button', { name: 'Show', exact: true }); const waits = keys.getByText('Confirm it in the app');
  // The page waits beside the phone's notification: nothing fails because the app is not on the screen, and on the phone itself the way there is one touch.
  await show.click(); await expect(waits).toBeVisible(); if (isMobile) await expect(keys.getByRole('link')).toHaveAttribute('href', /^intent:\/\/yes#Intent;scheme=budlum-garden;package=com\.budlum\.garden;end$/);
  await page.waitForTimeout(2600); await expect(waits).toBeVisible(); await expect(keys.getByRole('alert')).toHaveCount(0);
  await control({ says: 'yes' }); await expect(waits).toHaveCount(0); await expect(keys.locator('li').first()).toContainText('word1'); await keys.getByRole('button', { name: 'Hide' }).click(); await expect(keys.getByRole('list')).toHaveCount(0);
  // No is an answer too, and no fault.
  await show.click(); await expect(waits).toBeVisible(); await control({ says: 'no' }); await expect(waits).toHaveCount(0); await expect(show).toBeEnabled(); await expect(keys.getByRole('alert')).toHaveCount(0);
  // And whoever changes their mind on the page takes the question off the phone.
  await show.click(); await expect(waits).toBeVisible(); await keys.getByRole('button', { name: 'Cancel' }).click(); await expect(waits).toHaveCount(0); await expect.poll(asked).toContain('confirm.stop');
});

test('garden_search_finds_people_posts_and_what_was_said', async ({ page }) => {
  await pair(page); await key(page, 'Search').click(); const search = tab(page, 'search'); const field = search.getByRole('textbox', { name: 'Search' }); const rows = search.locator('.row');
  await field.fill('ladder'); await expect(rows).toHaveCount(2); await field.fill('ines'); await expect(rows.filter({ hasText: 'Ines' }).first()).toBeVisible(); await field.fill('kiraz'); await expect(rows.first()).toContainText('Kiraz Street');
  // Each leads to where it stands.
  await field.fill('plan of the path'); await expect(rows.first()).toContainText('The plan of the path is done'); await rows.first().click(); await expect(tab(page, 'words')).toContainText('The stones are laid by it.'); await open(page, 'search'); await field.fill('wheelbarrow'); await expect(rows).toHaveCount(1); await rows.first().click(); await expect(tab(page, 'chat')).toContainText('Shall I bring the wheelbarrow?');
  await open(page, 'search'); await field.fill('nothing of the kind'); await expect(search.getByRole('status')).toHaveText('Not found'); await search.getByRole('button', { name: 'Clear' }).click(); await expect(field).toHaveValue('');
});

test('garden_screens_show_every_state', async ({ page }) => {
  await pair(page); const { chain } = await phone();
  await control({ mode: 'empty' });
  await open(page, 'mix'); await expect(tab(page, 'mix')).toContainText('Nothing shared yet'); await open(page, 'lists'); await expect(tab(page, 'lists')).toContainText('No list yet');
  await control({ mode: 'broken' });
  await open(page, `blocks=${chain}`); const blocks = tab(page, 'blocks'); await expect(blocks).toContainText('It took too long.');
  await control({ mode: 'ready' }); await blocks.getByRole('button', { name: 'Try again' }).click(); await expect(blocks.locator('.figure')).toHaveText('48,216');
  await control({ mode: 'slow' }); await open(page, `invite=${chain}`); await expect(tab(page, 'invite').locator('.waits')).toBeVisible(); await control({ mode: 'ready' });
  // A chat this phone does not have says so, and has no place to write in.
  await open(page, `chat=${chain}.0x${'00'.repeat(32)}`); await expect(tab(page, 'chat')).toContainText('This chat is not on this device.'); await expect(tab(page, 'chat').locator('textarea')).toHaveCount(0);
  // The app went away: the page says so and is back by itself.
  await control({ mode: 'gone', reset: true }); await control({ mode: 'gone' });
  await expect(page.locator('.away')).toHaveText('The app cannot be reached');
  await control({ mode: 'ready' });
  await expect(page.locator('.away')).toHaveCount(0, { timeout: 15_000 });
});

/** Nothing sticks out of its place, and what a hand needs is large enough for it: with the room round it that also answers. */
const stands = (page: Page) => page.evaluate(() => {
  const out: string[] = []; const name = (one: Element) => `${one.tagName.toLowerCase()}.${one.getAttribute('class') ?? ''} ${one.getAttribute('aria-label') ?? one.textContent?.slice(0, 24) ?? ''}`;
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page scrolls sideways');
  for (const one of document.querySelectorAll(".tab:not([data-slot='off']) .body")) if (one.scrollWidth > one.clientWidth) out.push(`${name(one.closest('.tab') ?? one).slice(0, 60)} scrolls sideways`);
  for (const place of document.querySelectorAll(".tab:not([data-slot='off'])")) { const box = place.getBoundingClientRect(); for (const one of place.querySelectorAll('button, a, input, textarea, strong, p, .bubble, .face')) { /* The lists lie in a row that goes on sideways. */ if (one.closest('.garden-sr, [hidden], .shelf-row')) continue; const { left, right, width, height } = one.getBoundingClientRect(); if (width && height && (left < box.left - 1 || right > box.right + 1)) out.push(`${name(one)} leaves its tab`); } }
  for (const one of document.querySelectorAll(".tab:not([data-slot='off']) button, .tab:not([data-slot='off']) a, .rail button")) { const { width, height } = one.getBoundingClientRect(); if (!width || !height) continue; const after = getComputedStyle(one, '::after'); const more = after.content !== 'none' && after.position === 'absolute'; const by = (side: 'left' | 'right' | 'top' | 'bottom') => (more ? Math.max(0, -parseFloat(after[side]) || 0) : 0);
    // The three cubes of the colours are each a cube of the ground, side by side; a word in a text is as high as its line.
    const [wide, high] = [width + by('left') + by('right'), height + by('top') + by('bottom')]; if ((wide < (one.matches('.choose-cube') ? 20 : 23.5) || high < 23.5) && !one.matches('.link')) out.push(`${name(one)} is ${Math.round(wide)} by ${Math.round(high)}`); }
  return out;
});

test('garden_holds_the_longest_and_the_most', async ({ page }) => {
  test.slow(); await control({ crowd: 90 }); await control({ extreme: true }); await pair(page); const people = await phone();
  for (const [path, kind] of tabs(people)) { await open(page, path); await expect(tab(page, kind)).toBeVisible(); await page.waitForTimeout(160); expect(await stands(page), path).toEqual([]); }
  // Ninety-four are in it: they are all named, and as many as there is room for stand on the land.
  await open(page, `about=${people.chain}`); await expect(tab(page, 'about').locator('.lines').first().locator('.line')).toHaveCount(94); await open(page, `group=${people.chain}`); await expect(tab(page, 'group').getByRole('img', { name: /94 people$/ })).toBeVisible();
});

for (const [ground, ink] of [['light', 'dark'], ['light', 'colored'], ['dark', 'light'], ['dark', 'colored'], ['colored', 'dark'], ['colored', 'light']]) {
  test(`garden_is_readable_and_fits_in_${ground}_written_in_${ink}`, async ({ page }) => {
    test.slow();
    const look = async (where: string) => {
      await page.waitForTimeout(250);
      // How large a target is, `stands` measures with the room round it that answers too; the rule knows only the box that is drawn.
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).disableRules(['target-size']).analyze();
      expect.soft(violations.map((one) => `${where}: ${one.id} ${one.nodes.map((node) => `${node.target.join(' ')} ${node.any[0]?.message ?? ''}`).join(', ')}`)).toEqual([]);
      expect.soft(await stands(page), where).toEqual([]);
    };
    await pair(page); await open(page, 'settings'); await stand(page, ground, ink); const people = await phone();
    for (const [path, kind, text] of tabs(people)) { await open(page, path); await expect(tab(page, kind)).toContainText(text); await look(path); }
    await open(page, 'wallet'); await tab(page, 'wallet').getByRole('button', { name: 'Send', exact: true }).first().click(); await look('sending');
    await open(page, `chat=${people.chain}.${people.chat}`); await tab(page, 'chat').locator('.said').last().getByRole('button').click(); await look('what can be done with a message');
    await control({ asks: true }); await open(page, 'keys'); await tab(page, 'keys').getByRole('button', { name: 'Show', exact: true }).click(); await expect(tab(page, 'keys')).toContainText('Confirm it in the app'); await look('waiting for the phone');
  });
}

// Once with the app as it is, and once with the one from before, which hands every piece over by itself.
const calls = (version: string) => async ({ page, isMobile }: { page: Page; isMobile: boolean }) => {
  test.slow(); await control({ version });
  await page.addInitScript(() => {
    const heard = window as unknown as { heard: number }; heard.heard = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...at: []) { heard.heard += 1; return start.apply(this, at); };
  });
  const heard = () => page.evaluate(() => (window as unknown as { heard: number }).heard); const call = tab(page, 'call'); const button = (name: string) => call.getByRole('button', { name, exact: true });
  await pair(page); const { chain, chat: id, milo, rosa } = await phone();
  await open(page, `chats/chat=${chain}.${id}`); const chat = tab(page, 'chat'); await chat.getByRole('button', { name: 'Video', exact: true }).click(); await expect(call).toBeVisible();
  // The stand-in sends back what it is sent, so what is heard and seen here went both ways, each piece as the codes the app made of it.
  await expect(call.locator('.call-stage canvas').first()).toBeVisible(); await expect(call.locator('.bar')).toContainText(/00:0[2-9]/); const before = await heard(); expect(before).toBeGreaterThan(10); await expect.poll(heard).toBeGreaterThan(before + 20); const ways = await asked(); expect(ways).toContain('call.next'); expect(ways.includes('call.push')).toBe(version === '1.2.1');
  await button('Show the QR codes').click(); await expect(call.getByRole('img', { name: /^The QR codes it travels as/ })).toHaveCount(2); await button('Back to the words').click();
  // Four signs at the foot of the tab, each showing by itself how it stands.
  await button('Mute').click(); await expect(button('Unmute')).toHaveAttribute('aria-pressed', 'true'); await button('Unmute').click(); await button('Hide yourself').click(); await expect(button('Show yourself')).toBeVisible();
  // It stands in a tab, and one goes on writing beside it.
  if (!isMobile) {
    await expect(chat).toBeVisible(); await chat.getByLabel('Write', { exact: true }).fill('I see you'); await chat.getByRole('button', { name: 'Send', exact: true }).click(); await expect(chat.locator('.said').last()).toContainText('I see you'); await expect(call).toBeVisible();
    // The screen is shown the same way.
    await button('Share your screen').click(); await expect(button('Stop sharing')).toHaveAttribute('aria-pressed', 'true'); await expect(call.locator('.call-stage.is-screen')).toBeVisible(); await button('Stop sharing').click();
  }
  // Another tab over it does not end it; closing it does, and so does the button it came out of.
  await key(page, 'Wallet').click(); if (!isMobile) await key(page, 'Blender').click(); const later = await heard(); await expect.poll(heard).toBeGreaterThan(later + 5);
  await key(page, 'Dictionary').click(); await expect(page.locator('.tab.is-call')).toHaveCount(0); await expect.poll(asked).toContain('call.end');
  // And the other way round: Milo calls.
  await control({ event: { type: 'ring', garden: chain, session: `0x${'ef'.repeat(32)}`, from: milo, with: [rosa, milo], video: true } }); await expect(call.getByRole('alert')).toContainText('Milo'); await button('Answer').click();
  await expect(call.locator('.bar')).toContainText(/00:0[1-9]/); await button('End').click(); await expect(page.locator('.tab.is-call')).toHaveCount(0);
};
test('garden_call_carries_sound_and_picture_as_qr_codes', calls('1.2.2'));
test('garden_call_goes_with_an_app_from_before', calls('1.2.1'));

test('garden_microphone_is_let_go_when_nobody_waits_for_it_any_more', async ({ page }) => {
  // The browser asks the user, who hangs up before they answer it.
  await page.addInitScript(() => { const all = window as unknown as { allow: () => void; track: MediaStreamTrack }; navigator.mediaDevices.getUserMedia = () => new Promise((resolve) => { all.allow = () => { const room = new AudioContext(); const stream = room.createMediaStreamDestination().stream; [all.track] = stream.getAudioTracks(); resolve(stream); }; }); });
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); const call = tab(page, 'call'); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/);
  await call.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0); expect(await page.evaluate(async () => { const all = window as unknown as { allow: () => void; track: MediaStreamTrack }; all.allow(); await new Promise((resolve) => setTimeout(resolve, 100)); return all.track.readyState; })).toBe('ended');
});

test('garden_call_that_nobody_waits_in_does_not_ring_on', async ({ page }) => {
  await pair(page); await page.waitForTimeout(500); await control({ ring: 'voice' }); const call = tab(page, 'call'); await expect(call.getByRole('alert')).toContainText('Milo'); await page.waitForTimeout(1500); await expect(call.getByRole('alert')).toBeVisible();
  await control({ gives: 'up' }); await expect(page.locator('.tab.is-call')).toHaveCount(0); await expect.poll(asked).toContain('call.end');
});

test('garden_call_that_was_let_in_is_not_ended_by_what_was_asked_before', async ({ page }) => {
  // Two are asked to a call, and whoever called goes. What the page asked while it rang is answered only after somebody else is heard in it.
  await control({ version: '1.2.1' }); await pair(page); const { chain, milo, rosa, theo } = await phone(); let come = () => {}; const late = new Promise<void>((resolve) => { come = resolve; }); let held = false;
  await page.route('**/v1/call', async (route) => { if (route.request().postDataJSON()?.method !== 'call.next') { await route.continue(); return; } const first = !held; held = true; if (first) await late; const response = await route.fetch(); const { result, ...rest } = await response.json() as { result: { frames: { from: string }[] } }; await route.fulfill({ response, json: { ...rest, result: { frames: first ? [{ from: milo, word: 'bye' }] : result.frames.map((frame) => ({ ...frame, from: theo })) } } }).catch(() => undefined); });
  await control({ event: { type: 'ring', garden: chain, session: `0x${'ef'.repeat(32)}`, from: milo, with: [rosa, milo, theo], video: false } }); const call = tab(page, 'call'); await expect(call.getByRole('alert')).toContainText('Milo'); await expect.poll(() => held).toBe(true);
  await call.getByRole('button', { name: 'Answer', exact: true }).click(); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/); come(); await page.waitForTimeout(700); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/);
  // The page goes on asking until it is closed: an answer that is on its way then is nobody's any more.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

/** What the app answers to one thing a call asks it, while the test has something else to say than the stand-in. */
const answers = (page: Page, says: (method: string, params: { session?: string; word?: string; with?: string[]; group?: boolean }) => object | null | undefined) => page.route('**/v1/call', async (route) => { const { method, params } = route.request().postDataJSON() ?? {}; const result = says(method, params ?? {}); if (!result) { await route.continue(); return; } const response = await route.fetch(); await route.fulfill({ response, json: { ...(await response.json() as object), result } }).catch(() => undefined); });
test('garden_call_goes_where_the_browser_does_not_hand_over_sound_and_pictures', async ({ page }) => {
  await page.addInitScript(() => { Reflect.deleteProperty(window, 'MediaStreamTrackProcessor'); const heard = window as unknown as { heard: number }; heard.heard = 0; const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...at: []) { heard.heard += 1; return start.apply(this, at); }; });
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Video', exact: true }).click(); const call = tab(page, 'call');
  await expect(call.locator('.call-picture canvas').first()).toBeVisible(); await expect.poll(() => page.evaluate(() => (window as unknown as { heard: number }).heard)).toBeGreaterThan(20); await call.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0);
});
test('garden_who_has_no_microphone_is_in_the_call_all_the_same', async ({ page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('none', 'NotFoundError')); });
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); const call = tab(page, 'call');
  await expect(call.locator('.bar')).toContainText(/00:0[2-9]/); await expect(call.getByRole('button', { name: 'Unmute', exact: true })).toBeVisible(); await call.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0);
});
test('garden_one_who_says_no_does_not_end_the_call_of_a_group', async ({ page }) => {
  await control({ version: '1.2.1' }); await pair(page); const { chain } = await phone(); let called: string[] = []; const words: object[] = [];
  await answers(page, (method, params) => { if (method === 'call.start') called = params.with ?? []; return method === 'call.next' ? { frames: words.splice(0) } : null; });
  await open(page, `group=${chain}`); await tab(page, 'group').getByRole('button', { name: 'Call', exact: true }).click(); const call = tab(page, 'call'); await expect.poll(() => called.length).toBeGreaterThan(1);
  words.push({ from: called[0], word: 'no' }); await page.waitForTimeout(1200); await expect(call.locator('.waits-for')).toBeVisible(); words.push({ from: called[1], word: 'here' }); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
test('garden_a_group_of_more_than_eight_is_called_in_several_sessions_and_let_go_of_at_once', async ({ page }) => {
  // Ten others are here. One of the two sessions never comes about, and whoever called hangs up meanwhile.
  await control({ version: '1.2.1' }); const calls: string[][] = []; const ended: string[] = []; const first = `0x${'ef'.repeat(32)}`;
  await page.route('**/v1/call', async (route) => {
    const { method, params, id } = route.request().postDataJSON() ?? {}; const says = (result: object) => route.fulfill({ json: { id, result } }).catch(() => undefined);
    if (method === 'call.start') { calls.push(params.with); if (calls.length === 1) await says({ session: first }); return; } if (method === 'call.end') { ended.push(params.session); await says({}); return; } if (method !== 'members') { await route.continue(); return; }
    const response = await route.fetch(); const body = await response.json() as { result: { members: { address: string; you: boolean; here: boolean }[] } }; const [own, other] = [body.result.members.find((one) => one.you), body.result.members.find((one) => !one.you)]; body.result.members = [...(own ? [own] : []), ...Array.from({ length: 10 }, (_, n) => ({ ...other, address: `0x${(n + 16).toString(16).repeat(32)}`, you: false, here: true }))] as typeof body.result.members; await route.fulfill({ response, json: body }).catch(() => undefined);
  });
  await pair(page); const { chain } = await phone(); await open(page, `group=${chain}`); await tab(page, 'group').getByRole('button', { name: 'Call', exact: true }).click(); await expect.poll(() => calls.length).toBe(2); expect(calls.map((some) => some.length)).toEqual([5, 5]); expect(new Set(calls.flat()).size).toBe(10);
  await page.waitForTimeout(300); expect(ended).toEqual([]); await tab(page, 'call').getByRole('button', { name: 'End', exact: true }).click(); await expect.poll(() => ended, { timeout: 1500 }).toEqual([first]); await page.unrouteAll({ behavior: 'ignoreErrors' });
});
test('garden_two_who_call_each_other_at_once_are_in_one_call', async ({ page }) => {
  await control({ version: '1.2.1' }); await pair(page); const { chain, chat: id, milo, rosa } = await phone(); const theirs = `0x${'ef'.repeat(32)}`; let own = ''; const said: string[] = []; let ended = false;
  await answers(page, (method, params) => { if (method === 'call.say' && params.word === 'here') said.push(params.session ?? ''); if (method === 'call.end' && params.session !== theirs) ended = true; if (method === 'call.push') own = params.session ?? ''; return method === 'call.next' ? { frames: params.session === theirs && said.includes(theirs) ? [{ from: milo, word: 'here' }] : [] } : null; });
  await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); const call = tab(page, 'call'); await expect(call.locator('.waits-for')).toBeVisible(); await expect.poll(asked).toContain('call.start');
  await control({ event: { type: 'ring', garden: chain, session: theirs, from: milo, with: [rosa, milo], video: false } });
  // Both know which of the two calls it is: the one of whoever has the lower address.
  if (milo < rosa) { await expect(call.locator('.bar')).toContainText(/00:0[1-9]/); expect(said).toContain(theirs); expect(own).toBe(theirs); await expect.poll(() => ended).toBe(true); } else { await page.waitForTimeout(1200); await expect(call.locator('.waits-for')).toBeVisible(); expect(said).toEqual([]); expect(ended).toBe(false); }
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('garden_two_who_call_their_group_at_once_are_in_one_call', async ({ page }) => {
  await control({ version: '1.2.1' }); await pair(page); const { chain, theo, milo, rosa } = await phone(); const theirs = `0x${'ef'.repeat(32)}`; const started: { with?: string[]; group?: boolean }[] = []; const said: string[] = []; const ended: string[] = [];
  await answers(page, (method, params) => { if (method === 'call.start') started.push(params); if (method === 'call.say') said.push(`${params.word} ${params.session}`); if (method === 'call.end') ended.push(params.session ?? ''); return method === 'call.next' ? { frames: [] } : null; });
  await open(page, `group=${chain}`); await tab(page, 'group').getByRole('button', { name: 'Call', exact: true }).click(); const call = tab(page, 'call'); await expect(call.locator('.waits-for')).toBeVisible(); await expect.poll(() => started.length).toBe(1); expect(started[0].group).toBe(true);
  // Theo called as well: his session is one more of this call, and nothing rings and nothing ends.
  await control({ event: { type: 'ring', garden: chain, session: theirs, from: theo, with: [theo, milo, rosa], video: false, group: true } }); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/); expect(said).toContain(`here ${theirs}`); expect(ended).toEqual([]); await expect(call.getByRole('alert')).toHaveCount(0);
  await call.getByRole('button', { name: 'End', exact: true }).click(); await expect.poll(() => ended.length).toBe(2); expect(ended).toContain(theirs); await expect(page.locator('.tab.is-call')).toHaveCount(0); await page.waitForTimeout(500); await expect(page.locator('.tab.is-call')).toHaveCount(0); await page.unrouteAll({ behavior: 'ignoreErrors' });
});
test('garden_whoever_comes_later_joins_the_call_of_a_group', async ({ page }) => {
  await pair(page); const { chain, milo } = await phone(); const started: { with?: string[]; group?: boolean }[] = []; await answers(page, (method, params) => { if (method === 'call.start') started.push(params); return null; });
  await open(page, `group=${chain}`); const group = tab(page, 'group'); await expect(group.locator('.now')).toHaveCount(0); await control({ calls: 'milo' }); await expect(group.locator('.now')).toContainText('1 in the call');
  // Only those who are in it are called, and nobody is rung anew.
  await group.getByRole('button', { name: 'Join', exact: true }).click(); await expect.poll(() => started).toEqual([expect.objectContaining({ with: [milo], group: true })]); await expect(tab(page, 'call').locator('.bar')).toContainText(/00:0[1-9]/);
  await control({ calls: null }); await tab(page, 'call').getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0); await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('garden_a_call_of_whoever_is_gone_without_a_word_ends_by_itself', async ({ page }) => {
  // Milo's phone goes off while his call rings here. Whoever lets it in is not left alone in it for ever, and one that is told slowly keeps nobody waiting.
  test.slow(); await control({ version: '1.2.1' }); await pair(page); const { chain, milo, rosa } = await phone(); let ended = false;
  await page.route('**/v1/call', async (route) => { const { method, params, id } = route.request().postDataJSON() ?? {}; if (method === 'call.say' && params.word === 'here') await new Promise((wait) => setTimeout(wait, 6000)); if (method === 'call.end') ended = true; if (String(method).startsWith('call.')) await route.fulfill({ json: { id, result: method === 'call.next' ? { frames: [] } : {} } }).catch(() => undefined); else await route.continue(); });
  await control({ event: { type: 'ring', garden: chain, session: `0x${'ef'.repeat(32)}`, from: milo, with: [rosa, milo], video: false } }); const call = tab(page, 'call'); await call.getByRole('button', { name: 'Answer', exact: true }).click();
  await expect(call.locator('.bar')).toContainText(/00:0[0-9]/, { timeout: 4000 }); await page.waitForTimeout(9000); await expect(call.locator('.bar')).toContainText(/00:/); await expect(page.locator('.tab.is-call')).toHaveCount(0, { timeout: 30_000 }); expect(ended).toBe(true); await page.unrouteAll({ behavior: 'ignoreErrors' });
});
test('garden_a_page_nobody_sees_says_so_while_a_call_goes_on_and_lets_go_after_it', async ({ page }) => {
  await control({ version: '1.2.1' }); const listens = page.waitForEvent('websocket', (one) => one.url().endsWith('/v1/events')); await pair(page); const way = await listens; const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); const call = tab(page, 'call'); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/); expect(await asked()).not.toContain('unseen');
  await look(page, false); await expect.poll(asked).toContain('unseen'); expect(way.isClosed()).toBe(false); await look(page, true); await expect.poll(asked).toContain('seen');
  // The call ends in a pocket: the app is told of nobody who looks, and rings for what is said then.
  await look(page, false); await call.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0); await expect.poll(async () => (await (await fetch(`${APP}/listening`)).json() as number)).toBe(0);
});
test('garden_who_rings_during_a_call_is_heard_when_it_is_over', async ({ page }) => {
  await control({ version: '1.2.1' }); await pair(page); const { chain, chat: id, theo, rosa, milo } = await phone(); const theirs = `0x${'cd'.repeat(32)}`; const gone = `0x${'ce'.repeat(32)}`;
  await answers(page, (method, params) => (method === 'call.next' && params.session === theirs ? { frames: [] } : method === 'call.next' && params.session === gone ? { frames: [{ from: theo, word: 'ring' }, { from: theo, word: 'bye' }] } : null));
  const call = tab(page, 'call'); const talks = async (session: string) => {
    await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/);
    await control({ event: { type: 'ring', garden: chain, session, from: theo, with: [rosa, theo], video: false } }); await page.waitForTimeout(300); await expect(call.getByRole('alert')).toHaveCount(0); await call.getByRole('button', { name: 'End', exact: true }).click();
  };
  // Whoever still waits is let in after it, and whoever gave up meanwhile does not ring.
  await talks(theirs); await expect(call.getByRole('alert')).toContainText('Theo'); await call.getByRole('button', { name: 'Decline', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0);
  await talks(gone); await page.waitForTimeout(1500); await expect(page.locator('.tab.is-call')).toHaveCount(0);
  // Two of them ring one after the other. In the call of the first whoever called has left, and somebody else is there.
  const left = `0x${'cf'.repeat(32)}`; await page.unrouteAll({ behavior: 'ignoreErrors' }); await answers(page, (method, params) => (method === 'call.next' && params.session === left ? { frames: [{ from: theo, word: 'here' }, { from: milo, word: 'bye' }] } : method === 'call.next' && params.session === theirs ? { frames: [] } : null));
  await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/);
  await control({ event: { type: 'ring', garden: chain, session: left, from: milo, with: [rosa, milo, theo], video: false } }); await control({ event: { type: 'ring', garden: chain, session: theirs, from: theo, with: [rosa, theo], video: false } }); await page.waitForTimeout(300); await call.getByRole('button', { name: 'End', exact: true }).click();
  await expect(call.getByRole('alert')).toContainText('Milo'); await page.waitForTimeout(1500); await expect(call.getByRole('alert')).toContainText('Milo'); await call.getByRole('button', { name: 'Decline', exact: true }).click(); await expect(call.getByRole('alert')).toContainText('Theo'); await call.getByRole('button', { name: 'Decline', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0); await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('garden_two_without_a_way_to_each_other_are_seen_over_the_third', async ({ page, browser }) => {
  // Three pages of one garden, each told that it is somebody else. Milo reaches both of the others, and they reach nobody but Milo.
  test.slow(); await control({ version: '1.2.1' }); await pair(page); const { chain, milo, rosa, theo } = await phone(); const session = `0x${'ef'.repeat(32)}`; const waits = new Map<string, object[]>([[rosa, []], [milo, []], [theo, []]]); const ways: Record<string, string[]> = { [rosa]: [milo], [theo]: [milo], [milo]: [rosa, theo] };
  const as = async (who: string, one: Page) => one.route('**/v1/call', async (route) => {
    const { method, params } = route.request().postDataJSON() ?? {}; const say = (frame: object) => { for (const to of ways[who]) waits.get(to)?.push({ from: who, ...frame }); };
    if (!String(method).startsWith('call.')) { const response = await route.fetch(); const text = await response.text(); await route.fulfill({ response, body: who === rosa ? text : text.replaceAll(rosa, 'WHO').replaceAll(who, rosa).replaceAll('WHO', who) }).catch(() => undefined); return; }
    if (method === 'call.push') say({ media: params.media }); if (method === 'call.say') say({ word: params.word }); if (method === 'call.end') say({ word: 'bye' });
    await route.fulfill({ json: { id: route.request().postDataJSON().id, result: method === 'call.start' ? { session } : method === 'call.next' ? { frames: waits.get(who)?.splice(0, 32) } : {} } }).catch(() => undefined);
  });
  const [third, middle] = [await (await browser.newContext()).newPage(), await (await browser.newContext()).newPage()]; await as(rosa, page); await as(theo, third); await as(milo, middle); await pair(third); await pair(middle); await open(third, 'chats'); await open(page, 'chats'); await open(middle, `group=${chain}`);
  await tab(middle, 'group').getByRole('button', { name: 'Call', exact: true }).click(); await expect(tab(middle, 'call')).toBeVisible(); await control({ event: { type: 'ring', garden: chain, session, from: milo, with: [rosa, milo, theo], video: false } });
  for (const one of [page, third]) { await one.bringToFront(); await tab(one, 'call').getByRole('button', { name: 'Answer', exact: true }).click(); await expect(tab(one, 'call').locator('.bar')).toContainText(/00:0[1-9]/); }
  await tab(third, 'call').getByRole('button', { name: 'Show yourself', exact: true }).click(); await page.bringToFront(); await expect(tab(page, 'call').locator('.stage-faces .stage-shown canvas')).toHaveCount(1);
  // One shows a picture, and the two who do not stay beside it as their flowers. The one who shows themselves next is seen by both, with the other still there.
  await expect(tab(page, 'call').locator('.stage-faces .stage-flower')).toHaveCount(2); await tab(page, 'call').getByRole('button', { name: 'Show yourself', exact: true }).click(); await expect(tab(page, 'call').locator('.stage-faces > .stage-picture canvas')).toHaveCount(1); await expect(tab(page, 'call').locator('.stage-faces .stage-flower')).toHaveCount(1);
  for (const [one, seen] of [[middle, 2], [third, 1]] as const) { await one.bringToFront(); await expect(tab(one, 'call').locator('.stage-faces .stage-shown canvas')).toHaveCount(seen); await expect(tab(one, 'call').locator('.stage-faces > *')).toHaveCount(3); } await page.bringToFront();
  // Word of somebody who is no member of the garden is left: there are the codes of the three, and of nobody else.
  const word = Buffer.alloc(9 + 37 + 4); word[0] = 9; word.writeUInt32BE(41, 5); word.fill(0xab, 9, 41); word[41] = 1; for (let i = 0; i < 5; i++) waits.get(rosa)?.push({ from: milo, media: word.toString('base64url') });
  await expect.poll(() => waits.get(rosa)?.length).toBe(0); await tab(page, 'call').getByRole('button', { name: 'Show the QR codes', exact: true }).click(); await expect(tab(page, 'call').getByRole('img', { name: /^The QR codes it travels as/ })).toHaveCount(3); await page.waitForTimeout(500); await expect(tab(page, 'call').getByRole('img', { name: /^The QR codes it travels as/ })).toHaveCount(3); await tab(page, 'call').getByRole('button', { name: 'Back to the words', exact: true }).click(); await expect(tab(page, 'call').locator('.stage-faces .stage-shown canvas')).toHaveCount(1);
  // The third goes, and is not seen any more.
  await tab(third, 'call').getByRole('button', { name: 'End', exact: true }).click(); await expect(tab(page, 'call').locator('.stage-faces .stage-shown canvas')).toHaveCount(0); await expect(tab(page, 'call').locator('.bar')).toContainText(/00:/);
  for (const one of [page, third, middle]) await one.unrouteAll({ behavior: 'ignoreErrors' }); for (const one of [third, middle]) await one.context().close();
});

/** A film of one second in one colour, which every browser plays. */
const FILM = Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAIZEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggEMTbuMU6uEHFO7a1OsggID7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiECPQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhAvrwgDgibCBQLqBJJqBAhJUw2fQc3PNY8CLY8WIAAAAAAAAAAFnyJhFo4dFTkNPREVSRIeLTGF2YyBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAxLjAwMDAwMDAwMAAfQ7Z1QJzngQCjt4EAAIAQAwCdASpAACQAAEcIhYWIhYSIAgICdaoCBuY8wgpjZ4WA/vkqb/8Wh1odaGjr5vsezHCjloEAyADRAQABEBAAGAAYWC/0AAiMAACjloEBkADRAQABEBAAGAAYWC/0AAiMAACjloECWADRAQABEBAAGAAYWC/0AAiMAACjloEDIADRAQABEBAAGAAYWC/0AAiMAAAcU7trkbuPs4EAt4r3gQHxggFh8IED', 'base64');
test('garden_a_film_that_is_not_there_yet_comes_to_whoever_looks_at_the_chat', async ({ page }) => {
  // Somebody shares a film while this user reads. Their phone cannot be reached at that moment, and a little later it can: nobody has to leave the chat and come back for that.
  const object = `0x${'5e'.repeat(32)}`; let there = false; let tries = 0; await pair(page); const { chain, chat: id, milo } = await phone(); const headers = { 'Access-Control-Allow-Origin': '*' };
  for (const [method, where] of [['talk', `group=${chain}`], ['chat.messages', `chat=${chain}.${id}`]] as const) {
    there = false; tries = 0; await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.route('**/v1/call', async (route) => {
      if (route.request().postDataJSON()?.method !== method) { await route.fallback(); return; } const response = await route.fetch(); const body = await response.json(); const session = body.result.messages[0]?.session ?? id;
      body.result.messages.push({ id: `${milo.slice(2)}-777`, session, sender: milo, mine: false, at: Date.now(), kind: 'image', text: 'walk.webm', type: 'video/webm', bytes: FILM.length, empty: false, object, away: !there, to: null, waiting: false }); await route.fulfill({ response, json: body });
    });
    await page.route(/\/v1\/chat\/[^/]+\/[0-9a-f]+-777/, async (route) => { tries += 1; if (!there) { await route.fulfill({ status: 404, headers, json: { error: { code: 'away' } } }); return; } await route.fulfill({ status: 200, headers, contentType: 'video/webm', body: FILM }); });
    await open(page, where); const film = tab(page, method === 'talk' ? 'group' : 'chat').locator('.shown-picture.is-film'); await expect(film).toContainText('Away'); expect(tries).toBeGreaterThan(0); there = true;
    // The app says so by the name of the object, and a message calls it by another one.
    await control({ event: { type: 'object', object } }); await expect.poll(() => film.locator('video').evaluate((one: HTMLVideoElement) => one.videoWidth).catch(() => 0)).toBe(64); await expect(film.locator('.film-says')).toHaveCount(0);
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('garden_call_is_flowers_that_talk', async ({ page }) => {
  await pair(page); const { chain, chat: id } = await phone(); await open(page, `chat=${chain}.${id}`); await tab(page, 'chat').getByRole('button', { name: 'Call', exact: true }).click(); const call = tab(page, 'call');
  // Two flowers, and nothing of a camera; it rings, then somebody is there.
  await expect(call.locator('.call-flowers canvas, canvas.call-flowers').first()).toBeVisible(); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/); await call.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0); await expect(tab(page, 'chat')).toBeVisible();
  // A whole group is called from its own tab.
  await open(page, `group=${chain}`); await tab(page, 'group').getByRole('button', { name: 'Call', exact: true }).click(); await expect(call.locator('.bar')).toContainText('Kiraz Street'); await expect(call.locator('.bar')).toContainText(/00:0[1-9]/); await call.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.tab.is-call')).toHaveCount(0);
});

/**
 * The page beside its frame in the design file. Both are reduced to a coarse
 * grey grid and compared square by square, so the lettering does not count,
 * and where things stand and how dark they are does.
 */
test('garden_screens_match_figma', async ({ page, isMobile }) => {
  test.slow();
  // It is the hour at which the design file was drawn.
  await page.clock.setFixedTime(NOW); const map = JSON.parse(await readFile(root + 'docs/garden/figma-map.json', 'utf8')) as { frames: Record<string, { image: string; tabs?: string }> };
  const size = isMobile ? 'phone' : 'desktop'; const inks = { light: 'dark', dark: 'light', colored: 'dark' } as const;
  await page.setViewportSize(isMobile ? { width: 390, height: 845 } : { width: 1920, height: 1080 });
  await control({ reset: true, turkish: true }); await pair(page); await open(page, 'settings'); await tab(page, 'settings').getByRole('button', { name: /^Language/ }).click(); await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR'); const people = await phone();
  for (const ground of ['light', 'dark', 'colored'] as const) {
    const frames = Object.entries(map.frames).filter(([name, frame]) => name.endsWith(`/${size}/${ground}`) && frame.tabs !== undefined); if (!frames.length) continue;
    await open(page, 'settings'); await stand(page, ground, inks[ground]);
    for (const [name, frame] of frames) {
      const path = Object.entries({ STREET: people.chain, WORKSHOP: people.second, CHAT: people.chat, MILO: people.milo, INES: people.ines }).reduce((all, [word, id]) => all.replaceAll(word, id), frame.tabs ?? '');
      await open(page, path); await expect(path ? seen(page).first() : page.locator('.own')).toBeVisible(); await page.waitForTimeout(600);
      const type = frame.image.endsWith('.webp') ? 'webp' : 'png'; const pictures = [(await page.screenshot({ animations: 'disabled' })).toString('base64'), (await readFile(root + frame.image)).toString('base64')];
      const [far, alike] = await page.evaluate(async ([a, b, kind]) => {
        const grid = async (data: string, of: string) => {
          const image = new Image(); image.src = `data:image/${of};base64,${data}`; await image.decode(); const [w, h] = [image.naturalWidth, image.naturalHeight];
          const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
          const context = canvas.getContext('2d', { willReadFrequently: true }); if (!context) return [];
          // Every point counts: browsers make a picture smaller each in its own way, and what is as fine as his grain comes out differently.
          context.drawImage(image, 0, 0); const { data: pixels } = context.getImageData(0, 0, w, h); const sums = Array<number>(1024).fill(0); const points = Array<number>(1024).fill(0);
          for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const at = Math.floor((y * 32) / h) * 32 + Math.floor((x * 32) / w); sums[at] += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3; points[at] += 1; }
          return sums.map((sum, at) => sum / points[at]);
        };
        const [x, y] = [await grid(a, 'png'), await grid(b, kind)]; const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
        const [mx, my] = [mean(x), mean(y)]; let both = 0; let one = 0; let two = 0;
        for (let i = 0; i < x.length; i++) { both += (x[i] - mx) * (y[i] - my); one += (x[i] - mx) ** 2; two += (y[i] - my) ** 2; }
        return [mean(x.map((value, i) => Math.abs(value - y[i]))), both / Math.sqrt(one * two || 1)];
      }, [...pictures, type] as [string, string, string]);
      expect.soft(far, `${name} differs from its frame by ${far.toFixed(1)} grey levels a square`).toBeLessThan(8);
      expect.soft(alike, `${name} is not laid out like its frame (${alike.toFixed(2)})`).toBeGreaterThan(0.7);
    }
  }
});

test('garden_hands_its_wallet_to_the_land_that_asked', async ({ page }) => {
  const asked = 'Lk3_-'.repeat(4) + 'xy'; await page.route('https://budlum.xyz/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>land</title>' }));
  await page.goto(`garden/#paired=${SECRET}&invite=budlum-xyz-${asked}`); const ask = page.getByRole('button', { name: 'Continue', exact: true });
  await expect.poll(async () => { if (await ask.isVisible().catch(() => false)) await ask.click().catch(() => undefined); return page.url(); }).toMatch(new RegExp(`^https://budlum\\.xyz/#garden/${asked}/[0-9a-f]{64}/\\d+$`));
  // Neither the secret nor anything else of the garden goes along.
  expect(page.url()).not.toContain(SECRET);
});

test('garden_brings_to_the_chain_what_was_chosen_on_the_land', async ({ page }) => {
  const asked = 'Lk3_-'.repeat(4) + 'xy'; await page.route('https://budlum.xyz/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>land</title>' })); const ask = page.getByRole('button', { name: 'Continue', exact: true }); const calls: { method: string; params: { at?: number[]; places?: { whose: string }[] } }[] = []; page.on('request', (one) => { if (one.url().endsWith('/v1/call')) calls.push(one.postDataJSON()); });
  const leaves = (form: RegExp) => expect.poll(async () => { if (await ask.isVisible().catch(() => false)) await ask.click().catch(() => undefined); return page.url(); }).toMatch(form);
  // The wallet that lives here stands on that cube from now on, and then it goes there.
  await page.goto(`garden/#paired=${SECRET}&invite=budlum-xyz-${asked}-x512y-77`); await leaves(new RegExp(`^https://budlum\\.xyz/#garden/${asked}/[0-9a-f]{64}/\\d+$`)); expect(calls.filter(({ method }) => method === 'land.take').map(({ params }) => params.at)).toEqual([[511, -77]]);
  // Somebody stands there already: it goes all the same, and that page shows where it stands.
  await page.goto(`garden/#paired=${SECRET}&invite=budlum-xyz-${asked}-x3y3`); await leaves(new RegExp(`#garden/${asked}/`));
  // A wallet made on that page signed for a cube of its own: only that is brought, and the page of that wallet opens.
  const [said] = JSON.parse(readFileSync(new URL('../../garden/ffi/tests/claims.json', import.meta.url), 'utf8')) as { whose: string; at: [number, number]; when: number; proof: string }[]; const raw = Buffer.alloc(7428); raw.write(said.whose, 0, 'hex'); raw.writeInt32BE(said.at[0], 32); raw.writeInt32BE(said.at[1], 36); raw.writeBigUInt64BE(BigInt(said.when), 40); raw.write(said.proof, 48, 'base64');
  await page.goto(`garden/#paired=${SECRET}&invite=budlum-xyz-${asked}-c${raw.toString('base64url')}`); await leaves(new RegExp(`^https://budlum\\.xyz/#wallet/${said.whose}$`)); expect(calls.filter(({ method }) => method === 'land.pass').map(({ params }) => params.places?.map(({ whose }) => whose))).toEqual([[said.whose]]);
});
