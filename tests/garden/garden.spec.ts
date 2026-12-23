import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { INVITE, SECRET } from './fake-node.mjs';

const APP = 'http://127.0.0.1:47613';
const root = fileURLToPath(new URL('../../', import.meta.url));
let app: ChildProcess;

test.beforeAll(async () => {
  app = spawn(process.execPath, [fileURLToPath(new URL('./fake-node.mjs', import.meta.url))], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve) => app.stdout?.once('data', () => resolve()));
});
test.afterAll(() => { app?.kill(); });
const control = (change: object) => fetch(`${APP}/control`, { method: 'POST', body: JSON.stringify(change) });
test.beforeEach(async ({ page }) => {
  await control({ reset: true });
  await page.addInitScript(() => { if (!localStorage.getItem('garden.language')) localStorage.setItem('garden.language', 'en'); });
});

/** Open the page the way the app opens it. The browser may want a word from the user first. */
async function pair(page: Page, more = '') {
  await page.goto(`garden/#paired=${SECRET}${more}`);
  const inside = page.locator('.inside'); const ask = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(inside.or(ask).first()).toBeVisible();
  if (await ask.isVisible()) await ask.click();
  await expect(inside).toBeVisible();
}
/** The browser has made its key, and the app knows it. */
async function known(page: Page) {
  await expect.poll(async () => (await (await fetch(`${APP}/asked`)).json() as string[]).includes('browser.remember')).toBe(true);
  await page.waitForTimeout(200);
}
const open = (page: Page, path: string) => page.evaluate((to) => { location.hash = `/${to}`; }, path);
const session = async () => await (await fetch(`${APP}/session`)).json() as { chat: string; milo: string; rosa: string };
const milo = async () => (await session()).chat;
const card = (page: Page, text: string) => page.locator('.post').filter({ hasText: text });

const ROUTES: [string, string][] = [
  ['feed', 'Kiraz Street'], ['search', 'Everything the garden shared'], ['pinned', 'Ines'], ['lists', 'Path'], ['lists/6', 'The first tomatoes'], ['share', 'It is sealed on this phone'],
  ['chats', 'Found the ladder'], ['members', 'Everyone is here'], ['invite', 'An invite into'], ['profile', 'Tomatoes, mostly'], ['gardens', 'Open now'], ['settings', 'Colours'],
  ['data', 'Space for gardens'], ['node', 'made by'], ['wallet', 'No balance yet'], ['testnet', 'Not open yet'],
];

test('garden_web_stores_nothing', async ({ page }) => {
  await pair(page);
  // The secret left the address bar and the history at once.
  expect(page.url()).not.toContain(SECRET);
  for (const [path] of ROUTES) { await open(page, path); await page.waitForTimeout(60); }
  await open(page, 'wallet');
  await page.getByRole('button', { name: 'Show the words' }).click();
  await expect(page.locator('.words li')).toHaveCount(24);
  await open(page, 'settings');
  await page.getByRole('radio', { name: 'Light' }).click();
  const kept = await page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((one) => one.name);
    const rows: unknown[] = [];
    for (const name of names) {
      const database = await new Promise<IDBDatabase>((done, no) => { const ask = indexedDB.open(name ?? ''); ask.onsuccess = () => done(ask.result); ask.onerror = () => no(ask.error); });
      for (const store of database.objectStoreNames) rows.push(...await new Promise<unknown[]>((done, no) => { const ask = database.transaction(store).objectStore(store).getAll(); ask.onsuccess = () => done(ask.result); ask.onerror = () => no(ask.error); }));
      database.close();
    }
    const keys = rows.map((row) => (row as { key?: CryptoKey }).key);
    return {
      names, rows: rows.length, fields: rows.flatMap((row) => Object.keys(row as object)).sort(), readable: keys.some((key) => key?.extractable !== false),
      local: Object.keys(localStorage).sort(), values: { ...localStorage }, session: sessionStorage.length, cookie: document.cookie, caches: (await caches.keys()).length,
      workers: (await navigator.serviceWorker.getRegistrations()).length,
    };
  });
  // Its theme, its language, and a key of this browser that nobody can read.
  expect(kept).toEqual({ names: ['garden-browser'], rows: 1, fields: ['browser', 'key'], readable: false, local: ['garden.language', 'garden.theme'], values: { 'garden.language': 'en', 'garden.theme': 'light' }, session: 0, cookie: '', caches: 0, workers: 0 });
  // With that key alone the same browser comes back, and once it is forgotten it does not.
  await known(page);
  await page.reload();
  const ask = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(page.locator('.inside').or(ask).first()).toBeVisible();
  if (await ask.isVisible()) await ask.click();
  await expect(page.locator('.inside')).toBeVisible();
  await open(page, 'settings');
  await page.getByRole('button', { name: 'Forget' }).click();
  await expect(page.getByText('Browsers that open it')).toBeHidden();
  await page.goto('garden/'); await page.reload();
  if (await ask.isVisible()) await ask.click();
  await expect(page.locator('.outside')).toBeVisible();
});

test('garden_web_connects_only_to_loopback', async ({ page, baseURL }) => {
  const hosts = new Set<string>();
  page.on('request', (request) => { if (!request.url().startsWith('blob:') && !request.url().startsWith('data:')) hosts.add(new URL(request.url()).host); });
  page.on('websocket', (socket) => hosts.add(new URL(socket.url()).host));
  await pair(page);
  for (const [path, text] of ROUTES) { await open(page, path); await expect(page.locator('#main-content')).toContainText(text); }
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
  await expect(page.locator('.inside')).toBeVisible();
  await known(page);
  // A browser that was told no says how to change that, and asks for nothing.
  await state('denied'); reached.length = 0;
  await page.goto('garden/#/feed'); await page.reload();
  await expect(page.locator('.outside.is-blocked')).toBeVisible();
  expect(reached).toEqual([]);
});

test('garden_download_is_one_click', async ({ page, isMobile }) => {
  const apk = Buffer.from('PK\u0003\u0004 a stand-in for a signed release');
  const file = 'budlum-garden-9.9.9.apk';
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { published: true, version: '9.9.9', file, bytes: 21_500_000, sha256: 'a'.repeat(64), certificate: 'b'.repeat(64) } }));
  await page.route(`**/garden/${file}`, (route) => route.fulfill({ body: apk, contentType: 'application/vnd.android.package-archive' }));
  await page.goto('garden/');
  const link = isMobile ? page.getByRole('link', { name: 'Download the app' }) : page.getByRole('link', { name: 'Download the APK here' });
  await expect(link).toBeInViewport();
  await expect(page.locator('.way-facts')).toContainText('9.9.9');
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  expect(download.suggestedFilename()).toBe(file);
  // What the file can be checked against stands on the same page.
  await expect(page.locator('.digest code').first()).toHaveText('a'.repeat(64));
});

test('garden_invite_leads_through_the_app_into_the_garden', async ({ page, isMobile }) => {
  await page.goto(`garden/#invite=${INVITE}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kiraz Street');
  if (isMobile) await expect(page.getByRole('link', { name: 'I have the app' }).or(page.locator('a[href^="intent://pair"]')).first()).toHaveAttribute('href', new RegExp(`^intent://pair\\?invite=${INVITE}#Intent;scheme=budlum-garden;package=com\\.budlum\\.garden;`));
  await control({ closed: true });
  await page.goto('about:blank');
  await pair(page, `&invite=${INVITE}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kiraz Street');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(card(page, 'The first tomatoes are ripe')).toBeVisible();
});

test('garden_begins_with_a_name', async ({ page }) => {
  await control({ closed: true });
  await pair(page);
  await page.getByLabel('Name of the garden').fill('Allotment');
  await page.getByRole('button', { name: 'Found it' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Allotment');
  await expect(page.locator('.island')).toContainText('Only you are here so far');
});

test('garden_share_goes_into_the_garden', async ({ page }) => {
  await pair(page);
  const field = page.getByLabel('Share something with the garden');
  await field.click(); await field.fill('A photograph of the path');
  await page.locator('.composer input[type="file"]').setInputFiles({ name: 'path.png', mimeType: 'image/png', buffer: await readFile(root + 'public/assets/emblem.png').catch(() => readFile(root + 'public/assets/grid-idle.png')) });
  const share = page.locator('.composer').getByRole('button', { name: 'Share', exact: true });
  await expect(share).toBeEnabled(); await share.click();
  const mine = card(page, 'A photograph of the path');
  await expect(mine).toBeVisible(); await expect(mine.locator('img').first()).toBeVisible();
  await expect(field).toHaveValue('');
  // The sparkle on the seam opens what can be done with it.
  await mine.locator('.seam').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('3 of 3 phones keep it');
  const list = sheet.getByRole('checkbox', { name: 'Path' });
  await list.click(); await expect(list).toBeChecked();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await open(page, 'lists/6');
  await expect(mine).toBeVisible();
  await open(page, 'feed'); await mine.locator('.seam').click();
  await sheet.getByRole('button', { name: 'Take it back' }).click();
  await sheet.getByRole('button', { name: 'Take it back' }).click();
  await expect(mine).toHaveCount(0);
});

test('garden_chat_goes_both_ways', async ({ page }) => {
  await pair(page);
  const badge = page.locator('.rail a[href="#/chats"] b');
  await expect(badge).toHaveText('1');
  await control({ message: 'I am at the gate' });
  await expect(badge).toHaveText('2');
  await open(page, 'chats');
  await page.getByRole('link', { name: /Milo/ }).click();
  await expect(page.locator('.talk-said')).toContainText('I am at the gate');
  await expect(badge).toHaveText('1');
  await page.getByLabel('Message', { exact: true }).fill('Coming');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('.said.is-mine').last()).toContainText('Coming');
  // A voice: recorded, sent, and heard again from the chat.
  await page.getByRole('button', { name: 'Voice', exact: true }).click();
  await expect(page.locator('.talk-voice')).toContainText('Recording'); await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Send voice' }).click();
  const voice = page.locator('.said.is-mine .sound').last();
  await expect(voice.locator('.sound-clock')).toHaveText(/0:0[1-9]/);
  await voice.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => voice.locator('input').evaluate((line: HTMLInputElement) => Number(line.value))).toBeGreaterThan(0.2);
  await control({ away: 'milo' });
  await expect(page.locator('.talk > header')).toContainText('Away');
});

test('garden_screens_show_every_state', async ({ page }) => {
  await pair(page);
  await control({ mode: 'empty' });
  for (const [path, text] of [['chats', 'A chat is between the phones'], ['lists', 'A list gathers posts'], ['pinned', 'Members you pin']]) { await open(page, path); await expect(page.locator('#main-content')).toContainText(text); }
  await control({ mode: 'broken' });
  await open(page, 'node');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await control({ mode: 'ready' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#main-content')).toContainText('made by');
  await control({ mode: 'slow' });
  await open(page, 'data');
  await expect(page.getByRole('status').filter({ hasText: 'Reading' })).toBeVisible();
  // The app went away: the page says so and is back by itself.
  await control({ mode: 'gone', reset: true }); await control({ mode: 'gone' });
  await expect(page.locator('.away')).toBeVisible();
  await control({ mode: 'ready' });
  await expect(page.locator('.away')).toBeHidden({ timeout: 15_000 });
});

for (const theme of ['dark', 'colored', 'light']) {
  test(`garden_is_readable_and_fits_in_${theme}`, async ({ page }) => {
    test.slow();
    await page.addInitScript((name) => localStorage.setItem('garden.theme', name), theme);
    const look = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map((one) => `${where}: ${one.id} ${one.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `${where} is wider than the screen`).toBeLessThanOrEqual(0);
    };
    await page.goto('garden/'); await expect(page.locator('.outside')).toBeVisible();
    await look('entry');
    await pair(page);
    const session = await page.evaluate(() => (document.querySelector('.rail') ? 'inside' : ''));
    expect(session).toBe('inside');
    for (const [path, text] of ROUTES) { await open(page, path); await expect(page.locator('#main-content')).toContainText(text); await look(path); }
    await open(page, 'chats'); await page.getByRole('link', { name: /Milo/ }).click(); await expect(page.locator('.said').first()).toBeVisible(); await look('chat');
  });
}

test('garden_call_carries_sound_and_picture', async ({ page }) => {
  await page.addInitScript(() => {
    const heard = window as unknown as { heard: number }; heard.heard = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...at: []) { heard.heard += 1; return start.apply(this, at); };
  });
  const goesOn = async () => {
    // The stand-in sends back what it is sent, so what is heard and seen here went both ways.
    await expect(page.locator('.calling-picture canvas')).toBeVisible(); await expect(page.locator('.calling-own canvas')).toBeVisible();
    await expect(page.locator('.calling').getByRole('status')).toContainText(/0:0[2-9]/);
    const before = await page.evaluate(() => (window as unknown as { heard: number }).heard);
    expect(before).toBeGreaterThan(10);
    await expect.poll(() => page.evaluate(() => (window as unknown as { heard: number }).heard)).toBeGreaterThan(before + 20);
    await page.getByRole('button', { name: 'Mute', exact: true }).click(); await expect(page.getByRole('button', { name: 'Unmute' })).toBeVisible();
    await page.getByRole('button', { name: 'Hide picture' }).click(); await expect(page.locator('.calling-own')).toHaveCount(0);
    await page.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.calling')).toHaveCount(0);
  };
  await pair(page); const people = await session();
  await open(page, `call/${people.milo}`); await page.getByRole('button', { name: 'With picture' }).click();
  await goesOn();
  // And the other way round: Milo calls.
  await control({ event: { type: 'ring', session: 'a call of his', from: people.milo, with: [people.rosa, people.milo], video: true } });
  await page.getByRole('button', { name: 'Answer' }).click();
  await goesOn();
});

/**
 * The page beside its frame in the design file. Both are reduced to a coarse
 * grey grid and compared cell by cell, so the lettering does not count, and
 * where things stand and how dark they are does.
 */
test('garden_screens_match_figma', async ({ page, isMobile }) => {
  const map = JSON.parse(await readFile(root + 'docs/garden/figma-map.json', 'utf8')) as { frames: Record<string, { png: string }> };
  const size = isMobile ? 'phone' : 'desktop';
  await page.setViewportSize(isMobile ? { width: 412, height: 915 } : { width: 1440, height: 900 });
  await pair(page);
  for (const [screen, path, text] of [['feed', 'feed', 'Kiraz Street'], ['members', 'members', 'Everyone is here'], ['search', 'search', 'Everything the garden shared'], ['settings', 'settings', 'Colours'], ['chats', `chats/${await milo()}`, 'the wheelbarrow']]) {
    await open(page, path); await expect(page.locator('#main-content')).toContainText(text);
    const frame = map.frames[`${screen}/${size}/dark`];
    const pictures = [(await page.screenshot({ animations: 'disabled' })).toString('base64'), (await readFile(root + frame.png)).toString('base64')];
    const [far, apart] = await page.evaluate(async ([a, b]) => {
      const grid = async (data: string) => {
        const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 16;
        const context = canvas.getContext('2d'); if (!context) return [];
        context.imageSmoothingQuality = 'high'; context.drawImage(image, 0, 0, 16, 16);
        const { data: pixels } = context.getImageData(0, 0, 16, 16);
        return Array.from({ length: 256 }, (_, i) => (pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2]) / 3);
      };
      const [x, y] = [await grid(a), await grid(b)]; const mean = (list: number[]) => list.reduce((sum, value) => sum + value, 0) / list.length;
      const [mx, my] = [mean(x), mean(y)]; let both = 0; let one = 0; let two = 0;
      for (let i = 0; i < x.length; i++) { both += (x[i] - mx) * (y[i] - my); one += (x[i] - mx) ** 2; two += (y[i] - my) ** 2; }
      return [mean(x.map((value, i) => Math.abs(value - y[i]))), both / Math.sqrt(one * two || 1)];
    }, pictures as [string, string]);
    expect(far, `${screen} differs from its frame by ${far.toFixed(1)} grey levels a cell`).toBeLessThan(14);
    expect(apart, `${screen} is not laid out like its frame (${apart.toFixed(2)})`).toBeGreaterThan(0.45);
  }
});
