import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { INVITE, SECRET } from './fake-node.mjs';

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
const column = (page: Page, kind: string) => page.locator(`.column.is-${kind}`);
const card = (page: Page, text: string) => page.locator('.column.is-feed .post').filter({ hasText: text });
const rail = (page: Page, name: string) => page.locator('.rail').getByRole('button', { name, exact: true });

/** Every column, by its address, and something that is only in it. */
const COLUMNS: [string, string][] = [
  ['feed', 'Kiraz Street'], ['search', 'Everything the garden shared'], ['lists', 'Path'], ['list=6', 'The first tomatoes'], ['write', 'every member'], ['draft', 'Preview'], ['chats', 'Found the ladder'],
  ['people', 'reached directly|on the same network'], ['people=chat', 'Milo'], ['invite', 'It lets 8 people in'], ['me', 'Tomatoes, mostly'], ['gardens', 'Open now'], ['settings', 'Space for gardens'], ['node', 'made by'], ['wallet', 'Testnet: validator'],
];

test('garden_web_stores_nothing', async ({ page, context }) => {
  await pair(page);
  // The secret left the address bar and the history at once.
  expect(page.url()).not.toContain(SECRET);
  for (const [path] of COLUMNS) { await open(page, path); await page.waitForTimeout(80); }
  await open(page, 'settings');
  await page.getByRole('radio', { name: 'Light' }).click(); await expect(page.locator('.garden')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('radio', { name: 'T\u00fcrk\u00e7e' }).click(); await expect(page.locator('html')).toHaveAttribute('lang', 'tr-TR');
  await page.getByRole('radio', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Show the words' }).click();
  await expect(page.locator('.key-words li')).toHaveCount(24);
  const kept = await page.evaluate(async () => ({
    databases: (await indexedDB.databases()).length, local: localStorage.length, session: sessionStorage.length, cookie: document.cookie, caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length, files: await (async () => { let n = 0; for await (const _ of (await navigator.storage.getDirectory() as unknown as { keys(): AsyncIterable<string> }).keys()) n += 1; return n; })(),
  }));
  expect(kept).toEqual({ databases: 0, local: 0, session: 0, cookie: '', caches: 0, workers: 0, files: 0 });
  expect(await context.cookies()).toEqual([]);
  // The app remembers how it looks, and a page that is loaded again knows nothing.
  await page.goto('garden/'); await page.reload();
  await expect(page.locator('.outside')).toBeVisible();
  await pair(page);
  await expect(page.locator('.garden')).toHaveAttribute('data-theme', 'light');
});

test('garden_web_connects_only_to_loopback', async ({ page, baseURL }) => {
  const hosts = new Set<string>();
  page.on('request', (request) => { if (!request.url().startsWith('blob:') && !request.url().startsWith('data:')) hosts.add(new URL(request.url()).host); });
  page.on('websocket', (socket) => hosts.add(new URL(socket.url()).host));
  await pair(page);
  for (const [path, text] of COLUMNS) { await open(page, path); await expect(page.locator('#main-content')).toContainText(new RegExp(text)); }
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
  if (isMobile) await expect(page.locator('a[href^="intent://pair"]').first()).toHaveAttribute('href', new RegExp(`^intent://pair\\?invite=${INVITE}#Intent;scheme=budlum-garden;package=com\\.budlum\\.garden;`));
  await control({ closed: true });
  await page.goto('about:blank');
  await pair(page, `&invite=${INVITE}`);
  await expect(page.locator('.entering h2')).toHaveText('Kiraz Street');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(card(page, 'The first tomatoes are ripe')).toBeVisible();
});

test('garden_asks_for_a_newer_app', async ({ page }) => {
  await control({ version: '1.0.0' }); const release = (version: string) => ({ json: { published: true, version, file: `budlum-garden-${version}.apk`, bytes: 21_500_000, sha256: 'a'.repeat(64), certificate: 'b'.repeat(64) } });
  await page.route('**/garden/release.json', (route) => route.fulfill(release('1.0.0')));
  await page.goto(`garden/#paired=${SECRET}`); const ask = page.getByRole('button', { name: 'Continue', exact: true }); const old = page.getByText('This page talks to version 1.1.0 of the app');
  await expect(old.or(ask).first()).toBeVisible(); if (await ask.isVisible()) await ask.click();
  await expect(old).toBeVisible(); await expect(page.getByText('The new version is on its way.')).toBeVisible(); await expect(page.locator('.garden.is-inside')).toHaveCount(0);
  expect(await (await fetch(`${APP}/asked`)).json()).toEqual([]);
  // Nobody is offered the older one either.
  await page.goto('about:blank'); await page.goto('garden/'); await expect(page.locator('.way-facts')).toHaveText('The new version is on its way.'); await expect(page.locator('a[download]')).toHaveCount(0); await expect(page.locator('.digest')).toHaveCount(0);
  // The site has it: one touch away.
  await page.unroute('**/garden/release.json'); await page.route('**/garden/release.json', (route) => route.fulfill(release('1.1.0')));
  await page.goto('about:blank'); await page.goto(`garden/#paired=${SECRET}`); await expect(old.or(ask).first()).toBeVisible(); if (await ask.isVisible()) await ask.click();
  await expect(page.getByRole('link', { name: 'Update the app' })).toHaveAttribute('href', /budlum-garden-1\.1\.0\.apk$/);
});

test('garden_begins_with_a_name', async ({ page }) => {
  await control({ closed: true });
  await pair(page);
  await page.getByLabel('Name of the garden').fill('Allotment');
  await page.getByRole('button', { name: 'Found it' }).click();
  await expect(page.locator('.island')).toContainText('Allotment');
  await expect(page.locator('.island')).toContainText('Only you are here so far');
});

test('garden_has_five_buttons_where_the_design_has_them', async ({ page, isMobile }) => {
  await pair(page);
  const keys = page.locator('.rail-key'); await expect(keys).toHaveCount(5);
  expect(await keys.evaluateAll((all) => all.map((key) => key.getAttribute('aria-label')))).toEqual(['Wallet', 'Search', 'Lists', 'You', 'Chats']);
  const view = page.viewportSize() ?? { width: 0, height: 0 };
  const at = await keys.evaluateAll((all) => all.map((key) => { const box = key.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; }));
  if (isMobile) {
    // The sparkle stands in the left corner above, the magnifier in the right one, and the others below.
    expect(at[0].x).toBeLessThan(60); expect(at[0].y).toBeLessThan(60); expect(at[1].x).toBeGreaterThan(view.width - 60); expect(at[1].y).toBeLessThan(60);
    for (const one of at.slice(2)) expect(one.y).toBeGreaterThan(view.height - 60);
  } else {
    for (const one of at) expect(one.x).toBeLessThan(84);
    expect(at[2].y - at[1].y).toBeGreaterThan((at[1].y - at[0].y) * 2);
  }
});

test('garden_arrows_fold_and_open_columns', async ({ page, isMobile }) => {
  await pair(page);
  await rail(page, 'Search').click(); await expect(column(page, 'search')).toBeVisible();
  await expect(rail(page, 'Search')).toHaveAttribute('aria-expanded', 'true');
  if (isMobile) {
    await expect(column(page, 'feed')).toHaveCount(0);
    await page.getByRole('button', { name: 'Fold Search away' }).click();
  } else {
    // Several stand beside each other, each under its own arrow.
    await rail(page, 'Chats').click(); await expect(page.locator('.column')).toHaveCount(3);
    const tops = await page.locator('.column > .fold').evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().y))); expect(new Set(tops).size).toBe(1);
    await page.getByRole('button', { name: 'Fold Chats away' }).click(); await expect(column(page, 'chats')).toHaveCount(0);
    await page.getByRole('button', { name: 'Fold Search away' }).click();
  }
  await expect(column(page, 'search')).toHaveCount(0); await expect(column(page, 'feed')).toBeVisible();
  // The arrow stays, pointing down, and opens it again; the way back undoes the last step.
  await page.getByRole('button', { name: 'Open Search' }).click(); await expect(column(page, 'search')).toBeVisible();
  await page.goBack(); await expect(column(page, 'search')).toHaveCount(0);
  // With every column folded the garden itself is there.
  await page.getByRole('button', { name: 'Fold Garden away' }).click(); await expect(page.locator('.island.is-whole')).toBeVisible();
});

test('garden_text_is_small_and_in_the_file_s_face', async ({ page }) => {
  await pair(page);
  for (const [path] of COLUMNS) {
    await open(page, path); await expect(page.locator('.column').first()).toBeVisible();
    const found = await page.locator('.columns').evaluate((columns) => { const large: string[] = []; const walk = document.createTreeWalker(columns, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) { const text = walk.currentNode; const box = text.parentElement; if (!text.textContent?.trim() || !box || box.closest('.figure, .avatar, svg, .garden-sr, code')) continue; const style = getComputedStyle(box); if (parseFloat(style.fontSize) > 16 || !style.fontFamily.startsWith('Mako')) large.push(`${text.textContent.trim().slice(0, 30)} ${style.fontSize} ${style.fontFamily}`); } return large; });
    expect(found, path).toEqual([]);
  }
});

test('garden_share_goes_into_the_garden_and_back_out', async ({ page, isMobile }) => {
  await pair(page);
  await page.getByRole('button', { name: 'Something new' }).click(); await page.getByRole('button', { name: 'Post', exact: true }).click();
  const write = column(page, 'write');
  await write.getByLabel('Title').fill('The path'); await write.getByLabel('What grows today?').fill('A photograph of the stones');
  await write.locator('input[type="file"]').first().setInputFiles({ name: 'path.png', mimeType: 'image/png', buffer: await readFile(root + 'public/assets/grid-idle.png') });
  if (!isMobile) { await write.getByRole('button', { name: 'Add' }).click(); await write.getByRole('button', { name: 'Preview' }).click(); await expect(column(page, 'draft').locator('.post')).toContainText('A photograph of the stones'); }
  const share = write.locator('.post-said').getByRole('button', { name: 'Share', exact: true });
  await expect(share).toBeEnabled(); await share.click();
  await expect(write).toHaveCount(0);
  const mine = card(page, 'A photograph of the stones');
  await expect(mine).toBeVisible(); await expect(mine.locator('img').first()).toBeVisible();
  // It is put into a list from the column beside it, and taken back from there.
  await mine.locator('.post-said').click(); const words = column(page, 'words');
  await expect(words).toContainText('3 of 3 phones keep it');
  await words.getByRole('button', { name: 'What to do with it' }).click(); await words.getByRole('button', { name: 'Put into a list' }).click();
  const list = words.getByRole('button', { name: 'Path', exact: true }); await list.click(); await expect(list).toHaveAttribute('aria-pressed', 'true');
  await open(page, 'list=6/feed'); if (!isMobile) await expect(column(page, 'list')).toContainText('A photograph of the stones');
  await mine.locator('.post-said').click();
  await words.getByRole('button', { name: 'What to do with it' }).click(); await words.getByRole('button', { name: 'Take it back from everyone' }).click();
  await expect(words).toHaveCount(0); await open(page, 'feed'); await expect(card(page, 'The first tomatoes')).toBeVisible(); await expect(mine).toHaveCount(0);
});

test('garden_sparkle_fills_in_four_and_empties', async ({ page }) => {
  await pair(page);
  const post = card(page, 'long ladder'); const seam = post.locator('.seam'); const full = post.locator('.quarter.is-full');
  await expect(full).toHaveCount(0); await expect(post.locator('.post-said')).toContainText('3.1 (2)');
  for (const step of [1, 2, 3, 4]) { await seam.click(); await expect(full).toHaveCount(step); }
  await expect(post.locator('.post-said')).toContainText('3.8 (3)');
  await seam.click(); await expect(full).toHaveCount(0);
  await expect(post.locator('.post-said')).toContainText('3.1 (2)');
});

test('garden_words_stand_under_a_post', async ({ page }) => {
  await pair(page);
  await card(page, 'Stones for the path').locator('.post-said').click(); const words = column(page, 'words');
  await expect(words.locator('.answers .word')).toHaveCount(2);
  await words.locator('.word').first().getByRole('button', { name: 'Answer' }).click();
  await words.getByLabel('Answer Ines').fill('Bring the cart'); await words.getByRole('button', { name: 'Send' }).click();
  await expect(words.locator('.answers .word')).toHaveCount(3); await expect(words.locator('.answers .word').last()).toContainText('Bring the cart');
  await words.locator('.answers .word').last().getByRole('button', { name: 'Take back' }).click(); await expect(words.locator('.answers .word')).toHaveCount(2);
});

/** What a canvas shows, as a short text. */
const seen = (page: Page, canvas: string) => page.locator(canvas).first().evaluate((one: HTMLCanvasElement) => { const data = one.getContext('2d')?.getImageData(0, 0, one.width, one.height).data ?? []; let dark = 0; let sum = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 128) { dark += 1; sum = (sum * 31 + i) % 1_000_003; } return `${one.width} ${dark} ${sum}`; });

test('garden_everything_is_seen_as_qr_codes', async ({ page }) => {
  await pair(page);
  await card(page, 'Stones for the path').locator('.post-said').click(); const words = column(page, 'words');
  await words.getByRole('button', { name: 'What to do with it' }).click(); await words.getByRole('button', { name: 'Watch its QR video' }).click();
  await expect(words.locator('.film-count')).toContainText('/ 24');
  const first = await seen(page, '.film canvas'); expect(Number(first.split(' ')[1])).toBeGreaterThan(200);
  await expect.poll(() => seen(page, '.film canvas')).not.toBe(first);
  // And a message as well.
  await open(page, `chat=${(await session()).chat}`); const line = page.locator('.said-line').last();
  await line.locator('.bubble').click(); await line.getByRole('button', { name: 'Watch its QR video' }).click();
  await expect(line.locator('.film-count')).toContainText('/ 24');
});

test('garden_chat_goes_both_ways', async ({ page, isMobile }) => {
  await pair(page);
  const badge = page.locator('.rail .news');
  await expect(badge).toHaveText('1');
  await control({ message: 'I am at the gate' });
  await expect(badge).toHaveText('2');
  await rail(page, 'Chats').click();
  await column(page, 'chats').getByRole('button', { name: /Milo/ }).click(); const chat = column(page, 'chat');
  await expect(chat.locator('.talk-said')).toContainText('I am at the gate');
  // Whoever wants no movement gets none, however short: what comes in from
  // nothing was not painted on a busy phone when it did so in a moment.
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0); await expect(chat.locator('.said-line').last()).toHaveCSS('animation-name', 'none');
  await expect(badge).toHaveText('1');
  await chat.getByLabel('Message', { exact: true }).fill('Coming');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  const last = chat.locator('.said-line').last(); await expect(last).toContainText('Coming'); await expect(last).toHaveClass(/is-mine/);
  // An answer to one message carries it.
  await chat.locator('.said-line').filter({ hasText: 'at the gate' }).locator('.bubble').click(); await chat.getByRole('button', { name: 'Answer' }).click();
  await chat.getByLabel('Message', { exact: true }).fill('Which one?'); await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(chat.locator('.said-line').last().locator('.said-to')).toContainText('I am at the gate');
  // What is taken back is gone.
  await chat.locator('.said-line').last().locator('.bubble').click(); await chat.getByRole('button', { name: 'Delete for everyone' }).click(); await expect(chat.locator('.talk-said')).not.toContainText('Which one?');
  // A voice: recorded, sent, and heard again from the chat.
  await chat.getByRole('button', { name: 'Add something' }).click(); await chat.getByRole('button', { name: 'Voice', exact: true }).click();
  await expect(chat.locator('.recording')).toContainText('Recording'); await page.waitForTimeout(1500);
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  const voice = chat.locator('.said-line.is-mine .sound').last();
  await expect(voice.locator('.sound-clock')).toHaveText(/0:0[1-9]/);
  await voice.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => voice.locator('input').evaluate((line: HTMLInputElement) => Number(line.value))).toBeGreaterThan(0.2);
  if (!isMobile) await expect(column(page, 'chats')).toBeVisible();
});

test('garden_columns_fit_at_every_width', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a window that changes its size');
  await pair(page); await open(page, 'wallet/me/lists/chats/feed');
  for (const width of [340, 390, 600, 759, 760, 820, 875, 876, 1024, 1180, 1280, 1366, 1440, 1600, 1657, 1700, 1920, 2299, 2560, 3440]) {
    await page.setViewportSize({ width, height: 1000 }); await page.waitForTimeout(120);
    const seen = await page.evaluate(() => {
      const box = (element: Element) => { const { left, right } = element.getBoundingClientRect(); return [Math.round(left), Math.round(right)]; };
      return { columns: [...document.querySelectorAll('.columns > .column, .columns > .folded')].map(box), icons: [...document.querySelectorAll('.rail-key')].map(box), wide: document.documentElement.scrollWidth };
    });
    expect(seen.wide, `${width}`).toBeLessThanOrEqual(width); expect(seen.columns.length, `${width}`).toBeGreaterThan(0);
    let end = width < 760 ? 0 : Math.max(...seen.icons.map(([, right]) => right));
    for (const [left, right] of seen.columns) { expect(left, `${width}: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(end); expect(right - left, `${width}`).toBeGreaterThanOrEqual(30); end = right; }
    expect(end, `${width}`).toBeLessThanOrEqual(width);
  }
});

test('garden_chats_are_pinned_muted_named_and_blocked', async ({ page }) => {
  await pair(page); await open(page, 'chats'); const chats = column(page, 'chats');
  // The pinned one stands above the X, the rest below it.
  const pinned = chats.getByRole('group', { name: 'Pinned' }); await expect(pinned.locator('.row')).toHaveCount(1); await expect(pinned).toContainText('Milo'); await expect(chats.locator('.between')).toBeVisible();
  // A row that is held is chosen, and the tools of the design stand above.
  await chats.getByRole('button', { name: /^Ines/ }).click({ button: 'right' }); await expect(chats.getByRole('toolbar').getByRole('button')).toHaveCount(4);
  await chats.getByRole('toolbar').getByRole('button', { name: 'Pin to the top' }).click(); await expect(pinned.locator('.row')).toHaveCount(2); await expect(chats.locator('.between')).toHaveCount(0);
  await open(page, `chat=${(await session()).chat}`); const chat = column(page, 'chat'); const gear = chat.locator('.head').getByRole('button', { name: 'Chat settings' });
  await gear.click(); await expect(chat.locator('.head .menu button')).toHaveText(['Give a nickname', 'Mute notifications', 'Mark as unread', 'Unpin', 'Call', 'Video call', 'Block']);
  await chat.getByRole('button', { name: 'Give a nickname' }).click(); await chat.getByLabel('Give a nickname').fill('Neighbour'); await chat.getByRole('button', { name: 'Save' }).click();
  await expect(chat.locator('.head')).toContainText('Neighbour');
  await gear.click(); await chat.getByRole('button', { name: 'Mute notifications' }).click(); await expect(chat.locator('.head .menu button')).toHaveText(['1 hour', '8 hours', '1 day', 'Until I unmute it']);
  await chat.getByRole('button', { name: '8 hours' }).click(); await gear.click(); await expect(chat.getByRole('button', { name: 'Unmute notifications' })).toBeVisible();
  await chat.getByRole('button', { name: 'Block' }).click(); await expect(chat.locator('.head .menu button')).toHaveText(['Delete the whole chat and block', 'Block']);
  await chat.getByRole('button', { name: 'Block', exact: true }).click(); await expect(chat.locator('.talk-bar')).toContainText('You cannot write before you unblock them.');
  await gear.click(); await chat.getByRole('button', { name: 'Unblock' }).click(); await expect(chat.getByLabel('Message', { exact: true })).toBeVisible();
});

test('garden_list_is_filled_from_the_garden', async ({ page }) => {
  await pair(page); await open(page, 'list=6'); const list = column(page, 'list'); await expect(list.locator('.post')).toHaveCount(1);
  await list.getByRole('button', { name: 'Choose from the garden' }).click();
  // On a phone the garden's column takes the place of the list's, and the choosing goes on.
  const feed = column(page, 'feed'); const bar = feed.locator('.choosing'); await expect(bar).toContainText('Path'); await expect(bar).toContainText('1 post');
  const post = card(page, 'Who has the long ladder?'); await post.getByRole('button', { name: 'Put into the list' }).click(); await expect(post.getByRole('button', { name: 'Take out of the list' })).toHaveAttribute('aria-pressed', 'true'); await expect(bar).toContainText('2 posts');
  await bar.getByRole('button', { name: 'Done' }).click(); await expect(list.locator('.post')).toHaveCount(2); await expect(page.locator('.post-choose')).toHaveCount(0);
  // It ends with the list's column, too.
  await list.getByRole('button', { name: 'Choose from the garden' }).click(); await expect(bar).toBeVisible(); await open(page, 'feed'); await expect(bar).toHaveCount(0);
});

test('garden_a_new_chat_begins_with_people', async ({ page }) => {
  await pair(page); await open(page, 'chats');
  await page.getByRole('button', { name: 'Start a chat' }).click(); const people = column(page, 'people');
  await people.getByRole('button', { name: /Ines/ }).click(); await people.getByRole('button', { name: /Milo/ }).click(); await expect(people.locator('.chip')).toHaveCount(2);
  await people.getByRole('button', { name: 'Start a chat' }).click();
  await expect(column(page, 'chat').locator('.head')).toContainText('Ines, Milo'); await expect(column(page, 'chat')).toContainText('Say something');
});

test('garden_is_a_validator_of_the_testnet', async ({ page }) => {
  await pair(page); await rail(page, 'Wallet').click(); const wallet = column(page, 'wallet');
  await expect(wallet).toContainText('Testnet: validator'); await expect(wallet).toContainText('2 of 3 validators here, block 128'); await expect(wallet.locator('.figure')).toHaveText('1,000 BUD');
  await wallet.getByRole('button', { name: 'Send', exact: true }).click(); const send = wallet.locator('form');
  await send.getByLabel('To').fill((await session()).milo); await send.getByLabel('Amount in BUD').fill('5'); await send.getByRole('button', { name: 'Send' }).click(); await expect(wallet).toContainText('On its way');
  // Nowhere does the page say that the testnet is still to come.
  await expect(page.locator('body')).not.toContainText(/not open|not yet open/i);
  await open(page, 'settings'); await page.getByRole('checkbox', { name: /Testnet/ }).click(); await expect(column(page, 'settings')).toContainText('Testnet: off');
});

test('garden_screens_show_every_state', async ({ page }) => {
  await pair(page);
  await control({ mode: 'empty' });
  for (const [path, text] of [['chats', 'A chat is on the phones'], ['lists', 'A list gathers posts'], ['words=3', 'Nobody has said anything']]) { await open(page, path); await expect(page.locator('#main-content')).toContainText(text); }
  await control({ mode: 'broken' });
  await open(page, 'node');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await control({ mode: 'ready' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#main-content')).toContainText('made by');
  await control({ mode: 'slow' });
  await open(page, 'list=6');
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
    const look = async (where: string) => {
      await page.waitForTimeout(500);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map((one) => `${where}: ${one.id} ${one.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
      const over = await page.evaluate(() => Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, ...[...document.querySelectorAll('.column-body')].map((one) => one.scrollWidth - one.clientWidth)));
      expect(over, `${where} is wider than its place`).toBeLessThanOrEqual(0);
    };
    if (theme === 'dark') { await page.goto('garden/'); await expect(page.locator('.outside')).toBeVisible(); await look('entry'); }
    await pair(page); await open(page, 'settings');
    await page.getByRole('radio', { name: { dark: 'Dark', colored: 'Colored', light: 'Light' }[theme] ?? '' }).click(); await expect(page.locator('.garden')).toHaveAttribute('data-theme', theme);
    for (const [path, text] of [...COLUMNS, ['words=3', 'Coffee is on me'], [`member=${(await session()).milo}`, 'Night shifts'], [`chat=${(await session()).chat}`, 'wheelbarrow']]) { await open(page, path); await expect(page.locator('#main-content')).toContainText(new RegExp(text)); await look(path); }
  });
}

test('garden_call_carries_sound_and_picture_as_qr_codes', async ({ page }) => {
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
    // The code each side sends is there to see, and never the same twice.
    await expect(page.locator('.scene canvas')).toHaveCount(2); const code = await seen(page, '.scene canvas'); await expect.poll(() => seen(page, '.scene canvas')).not.toBe(code);
    await page.getByRole('button', { name: 'Mute', exact: true }).click(); await expect(page.getByRole('button', { name: 'Unmute' })).toBeVisible();
    await page.getByRole('button', { name: 'Hide picture' }).click(); await expect(page.locator('.calling-own')).toHaveCount(0);
    await page.getByRole('button', { name: 'End', exact: true }).click(); await expect(page.locator('.calling')).toHaveCount(0);
  };
  await pair(page); const people = await session();
  await open(page, `member=${people.milo}`); await page.getByRole('button', { name: 'Video call' }).click();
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
  test.slow();
  const map = JSON.parse(await readFile(root + 'docs/garden/figma-map.json', 'utf8')) as { frames: Record<string, { png: string; columns: string }> };
  const size = isMobile ? 'phone' : 'desktop';
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await control({ reset: true, turkish: true });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await pair(page); await open(page, 'settings'); await page.getByRole('radio', { name: 'Light' }).click(); await page.getByRole('radio', { name: 'T\u00fcrk\u00e7e' }).click();
  for (const [name, frame] of Object.entries(map.frames).filter(([key]) => key.endsWith(`/${size}/light`) && !/^(entry|found|call)\//.test(key))) {
    await open(page, frame.columns.replace('CHAT', (await session()).chat).replace('MEMBER', (await session()).milo)); await expect(page.locator('.column').first()).toBeVisible(); await page.waitForTimeout(700);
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
});
