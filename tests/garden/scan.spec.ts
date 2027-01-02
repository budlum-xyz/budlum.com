/**
 * The scan of the testnet: a page without a server, which asks the garden that
 * is open in the same browser. And what the page before a garden shows of the
 * machine. The app is the stand-in of the other tests.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { SECRET } from './fake-node.mjs';

const APP = 'http://127.0.0.1:47613'; let app: ChildProcess;
test.use({ locale: 'en-GB', colorScheme: 'light' });
test.beforeAll(async () => { app = spawn(process.execPath, [fileURLToPath(new URL('./fake-node.mjs', import.meta.url))], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise<void>((resolve) => app.stdout?.once('data', () => resolve())); });
test.afterAll(() => { app?.kill(); });
test.beforeEach(async () => { await fetch(`${APP}/control`, { method: 'POST', body: JSON.stringify({ reset: true }) }); });
const hex = (text: string) => createHash('sha256').update(text).digest('hex');

test('garden_scan_says_where_the_testnet_lives_when_nobody_answers', async ({ page }) => {
  const others: string[] = []; page.on('request', (one) => { if (!one.url().startsWith(new URL(page.url() === 'about:blank' ? one.url() : page.url()).origin)) others.push(one.url()); });
  await page.goto('./'); const foot = page.getByRole('contentinfo'); const [scan, soon] = [foot.getByRole('link', { name: 'Scan' }), foot.getByRole('link', { name: 'Soon' })]; await scan.scrollIntoViewIfNeeded(); const [a, b] = [await scan.boundingBox(), await soon.boundingBox()]; if (!a || !b) throw new Error('no foot');
  // The last row mirrors the first one: they are as large as the ways to Garden and Docs are at the top, and stand to each other as those two do.
  const [garden, docs] = [await page.locator('.top-garden').boundingBox(), await page.locator('.top-docs').boundingBox()]; if (!garden || !docs) throw new Error('no top'); for (const side of ['x', 'y'] as const) expect(Math.abs(b[side] - a[side] - (docs[side] - garden[side]))).toBeLessThan(1); expect(Math.abs(a.x - garden.x)).toBeLessThan(1); for (const one of [a, b]) { expect(Math.abs(one.width - garden.width)).toBeLessThan(1); expect(Math.abs(one.height - garden.height)).toBeLessThan(1); }
  await scan.click(); await expect(page).toHaveURL(/\/scan\/$/); await expect(page.getByRole('heading', { name: 'Scan' })).toBeVisible(); await expect(page.getByText('no server keeps it')).toBeVisible(); await expect(page.getByRole('searchbox')).toBeDisabled(); await expect(page.locator('table')).toHaveCount(0); expect(others).toEqual([]);
});

test('garden_scan_asks_the_open_garden', async ({ page, context }) => {
  await page.goto(`garden/#paired=${SECRET}`); const inside = page.locator('.garden.is-inside'); const ask = page.getByRole('button', { name: 'Continue', exact: true }); await expect(inside.or(ask).first()).toBeVisible(); if (await ask.isVisible()) await ask.click(); await expect(inside).toBeVisible();
  // Whatever goes from page to page is written down: the secret is never in it, and neither is a name somebody gave.
  const scan = await context.newPage(); await scan.addInitScript(() => { const heard: string[] = []; Object.assign(window, { heard }); new BroadcastChannel('budlum-scan').addEventListener('message', ({ data }) => heard.push(JSON.stringify(data))); });
  await scan.goto('scan/'); await expect(scan.locator('.is-live')).toBeVisible(); await expect(scan.locator('.scan-list tbody tr')).toHaveCount(9); await expect(scan.locator('.scan-cubes button')).toHaveCount(32);
  const number = Number((await scan.locator('.scan-list tbody button').nth(3).textContent())?.replace(/\D/g, '')); await scan.locator('.scan-list tbody tr').nth(3).click(); await expect(scan.locator('.scan-one h2')).toHaveText(`Block ${new Intl.NumberFormat('en').format(number)}`);
  // An address, a payment and a block of long ago are found as well, and what is not there is said to be not there.
  const find = scan.getByRole('searchbox'); const one = scan.locator('.scan-one'); for (const [what, says] of [[hex('somebody'), '1,000 BUD'], [hex('payment 5'), '25 BUD'], ['5', 'Block 5'], ['999999999', 'Nothing in the chain has this name.']]) { await find.fill(what); await find.press('Enter'); await expect(one).toContainText(says); }
  const heard = await scan.evaluate(() => (window as unknown as { heard: string[] }).heard.join('\\n')); expect(heard).toContain('"chain"'); expect(heard).not.toContain(SECRET); expect(heard).not.toContain('Rosa');
  expect((await new AxeBuilder({ page: scan }).analyze()).violations.map((one) => one.id)).toEqual([]); expect(await scan.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('garden_entry_shows_twenty_four_codes_become_one_picture', async ({ page }) => {
  await page.goto('garden/'); const film = page.locator('.becomes'); await film.scrollIntoViewIfNeeded(); await expect(film).toContainText('24 codes'); await expect(film.getByRole('img')).toHaveAccessibleName(/twenty-four QR codes/);
  await expect.poll(() => film.locator('canvas').evaluate((one) => { const canvas = one as HTMLCanvasElement; const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? []; const colours = new Set<number>(); for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 255) colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]); return colours.size; })).toBeGreaterThan(60);
});

test('garden_entry_ends_with_the_film_in_the_language_of_the_page', async ({ page }) => {
  await page.goto('garden/'); const place = page.locator('.film'); await expect(place).toHaveCount(1);
  const film = place.locator('video'); for (const [language, name] of [['en', /film of one minute/], ['tr-TR', /sessiz film/]] as const) {
    if (language !== 'en') await page.locator('.menu-words button').dispatchEvent('click');
    await place.scrollIntoViewIfNeeded(); await expect(film).toHaveAttribute('src', new RegExp(`/garden-${language.slice(0, 2)}-[^/]+\\.mp4$`)); await expect(film).toHaveAttribute('aria-label', name);
  }
  // It is the last thing of the page, and what is said of the codes stands over it.
  const [codes, own] = [await page.locator('.becomes').boundingBox(), await place.boundingBox()]; expect(codes && own && own.y >= codes.y + codes.height).toBe(true); expect(Math.abs((own?.width ?? 0) / (own?.height ?? 1) - 16 / 9)).toBeLessThan(0.1);
});
