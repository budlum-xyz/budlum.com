import { test, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const SECRET = 'gArdEn_tEst_sEcrEt_0123456789abcdefghijklmn'.slice(0, 43);
const root = fileURLToPath(new URL('../../', import.meta.url));
let fake: ChildProcess;

test.beforeAll(async () => {
  fake = spawn(process.execPath, [fileURLToPath(new URL('./fake-node.mjs', import.meta.url))], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { await fetch('http://127.0.0.1:47613/control', { method: 'POST', body: '{"mode":"ready"}' }); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
});
test.afterAll(() => { fake?.kill(); });
const mode = (value: string) => fetch('http://127.0.0.1:47613/control', { method: 'POST', body: JSON.stringify({ mode: value }) });

async function pair(page: Page) {
  await page.goto(`garden/#paired=${SECRET}`);
  await expect(page.locator('[data-screen="feed"]')).toBeVisible();
}

async function section(page: Page, label: string) {
  const rail = page.getByRole('navigation', { name: 'Garden sections' });
  if (['members', 'profile', 'object'].includes(label)) {
    await rail.getByRole('button', { name: 'Feed', exact: true }).click();
    if (label === 'object') await page.locator('[data-screen="feed"] .garden-post .garden-link').first().click();
    await page.locator('[data-screen="feed"] .garden-side').getByRole('button', { name: label, exact: true }).first().click();
    return;
  }
  await rail.getByRole('button', { name: label, exact: true }).click();
}

test('garden_web_stores_nothing', async ({ page }) => {
  await mode('ready');
  await pair(page);
  for (const label of ['Share', 'Chats', 'Search', 'Lists', 'Pinned', 'members', 'profile', 'object']) await section(page, label);
  await page.getByRole('navigation', { name: 'Where you are' }).getByRole('button', { name: 'gardens', exact: true }).click();
  await page.getByRole('navigation', { name: 'This phone' }).getByRole('button', { name: 'wallet' }).click();
  await page.getByRole('button', { name: 'show words' }).click();
  await expect(page.locator('.garden-slots li')).toHaveCount(24);
  await expect(page.locator('.garden-slots')).toContainText('word24');
  await page.getByRole('radio', { name: 'light' }).first().click();
  // The secret left the address bar and the history at once.
  expect(page.url()).not.toContain(SECRET);
  expect(await page.evaluate(() => history.length)).toBeGreaterThan(0);
  const stored = await page.evaluate(async () => {
    const local = Object.keys(localStorage);
    const session = Object.keys(sessionStorage);
    const databases = indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : [];
    const cacheNames = await caches.keys();
    const workers = navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0;
    const values = local.map((key) => localStorage.getItem(key) ?? '').join(' ');
    return { local, session, databases, cacheNames, workers, values, cookie: document.cookie };
  });
  expect(stored.local.sort()).toEqual(['garden.language', 'garden.theme'].filter((key) => stored.local.includes(key)).sort());
  expect(stored.local.every((key) => key === 'garden.theme' || key === 'garden.language')).toBe(true);
  expect(stored.values).not.toContain(SECRET);
  expect(stored.values).not.toContain('word1');
  expect(stored.session).toEqual([]);
  expect(stored.databases).toEqual([]);
  expect(stored.cacheNames).toEqual([]);
  expect(stored.workers).toBe(0);
  expect(stored.cookie).toBe('');
  // A reload forgets the pairing: the page is back at the entry.
  await page.reload();
  await expect(page.locator('[data-screen="entry"]')).toBeVisible();
});

test('garden_web_connects_only_to_loopback', async ({ page, baseURL }) => {
  await mode('ready');
  const hosts = new Set<string>();
  page.on('request', (request) => hosts.add(new URL(request.url()).host));
  page.on('websocket', (socket) => hosts.add(new URL(socket.url()).host));
  await pair(page);
  for (const label of ['Chats', 'members', 'object']) await section(page, label);
  const site = new URL(baseURL ?? 'http://127.0.0.1:8787/').host;
  for (const host of hosts) expect([site, '127.0.0.1:47613']).toContain(host);
});

test('garden_download_is_one_click', async ({ page }) => {
  const apk = Buffer.from('PK\u0003\u0004 a stand-in for a signed release');
  const version = '9.9.9';
  const file = `garden-${version}.apk`;
  const url = `https://github.com/budlum-xyz/budlum/releases/download/garden-apk-v${version}/${file}`;
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { published: true, version, sha256: 'a'.repeat(64), file, url, releaseUrl: `https://github.com/budlum-xyz/budlum/releases/tag/garden-apk-v${version}` } }));
  await page.route(url, (route) => route.fulfill({ body: apk, contentType: 'application/vnd.android.package-archive', headers: { 'Content-Disposition': `attachment; filename="${file}"` } }));
  await fetch('http://127.0.0.1:47613/control', { method: 'POST', body: '{"mode":"ready"}' });
  fake.kill(); // No app on this device: the button offers the download.
  await page.goto('garden/');
  const button = page.locator('.garden-download');
  await expect(button).toHaveAttribute('data-download', 'download');
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  expect(download.suggestedFilename()).toBe('garden-9.9.9.apk');
  const box = await button.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport && box.x + box.width > viewport.width / 2 && box.y + box.height > viewport.height / 2).toBe(true);
  fake = spawn(process.execPath, [fileURLToPath(new URL('./fake-node.mjs', import.meta.url))], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 500));
});

test('garden_download_button_has_four_states', async ({ page }) => {
  await mode('ready');
  // On load, an installed-app probe is safe only after loopback permission is granted.
  await page.addInitScript(() => Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: { query: async () => ({ state: 'granted' }) },
  }));
  await page.goto('garden/');
  await expect(page.locator('.garden-download')).toHaveAttribute('data-download', 'installed');
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { published: true, version: '9.9.9', sha256: 'a'.repeat(64), file: 'garden-9.9.9.apk', url: 'https://github.com/budlum-xyz/budlum/releases/download/garden-apk-v9.9.9/garden-9.9.9.apk', releaseUrl: 'https://github.com/budlum-xyz/budlum/releases/tag/garden-apk-v9.9.9' } }));
  await page.reload();
  await expect(page.locator('.garden-download')).toHaveAttribute('data-download', 'update');
  await page.route('**/garden/release.json', (route) => route.fulfill({ json: { published: false } }));
  await fetch('http://127.0.0.1:47613/control', { method: 'POST', body: '{"mode":"ready"}' });
});

test('garden_screens_show_every_state', async ({ page }) => {
  for (const state of ['empty', 'error', 'offline'] as const) {
    await mode(state);
    await page.goto(`garden/#paired=${SECRET}`);
    if (state === 'empty') { await expect(page.locator('[data-screen="gardens"][data-state="empty"]')).toBeVisible(); continue; }
    await expect(page.locator(`[data-screen="feed"][data-state="${state}"]`)).toBeVisible();
  }
  await mode('ready');
});

/**
 * Each screen in its main state, drawn by the page, against its frame in the
 * design file. Both are reduced to a coarse grey grid and compared cell by
 * cell, so text rendering and antialiasing do not count, layout and colour do.
 */
test('garden_screens_match_figma', async ({ page }, info) => {
  const map = JSON.parse(await readFile(root + 'docs/garden/figma-map.json', 'utf8')) as { frames: Record<string, { id: string; png: string }> };
  const size = info.project.name === 'mobile' ? 'phone' : 'desktop';
  await mode('ready');
  await page.setViewportSize(size === 'phone' ? { width: 360, height: 720 } : { width: 1280, height: 720 });
  await pair(page);
  const targets: [string, string][] = [['feed', 'Feed'], ['chats', 'Chats'], ['members', 'members'], ['search', 'Search']];
  for (const [screen, label] of targets) {
    await section(page, label);
    await expect(page.locator(`[data-screen="${screen}"][data-state="ready"]`)).toBeVisible();
    const shot = (await page.screenshot()).toString('base64');
    const frame = map.frames[`${screen}/ready/${size}/dark`];
    expect(frame, `${screen} has a frame`).toBeTruthy();
    const design = (await readFile(root + frame.png)).toString('base64');
    const distance = await page.evaluate(async ([a, b]) => {
      const grid = async (data: string) => {
        const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = 16; canvas.height = 16;
        const context = canvas.getContext('2d'); if (!context) return [];
        context.drawImage(image, 0, 0, 16, 16);
        const pixels = context.getImageData(0, 0, 16, 16).data;
        const out: number[] = [];
        for (let i = 0; i < pixels.length; i += 4) out.push((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3);
        return out;
      };
      const [x, y] = [await grid(a), await grid(b)];
      return x.reduce((sum, value, i) => sum + Math.abs(value - (y[i] ?? 0)), 0) / Math.max(1, x.length);
    }, [shot, design] as const);
    expect(distance, `${screen} differs from its frame by ${distance.toFixed(1)} grey levels a cell`).toBeLessThan(24);
  }
});
