/**
 * One page of the Garden in a browser of its own, paired with a real app beside
 * it. It stands between garden/tests/pages.py and the browser: what the page is
 * to do comes in line by line, and after each of them goes out how it went.
 *
 * `node garden/tests/page.mjs SECRET WIDTH HEIGHT [touch]`, with the built page
 * on 127.0.0.1:8787. The world is painted by the processor here, so all of it
 * takes its time.
 */
import { createInterface } from 'node:readline';
import { chromium } from '@playwright/test';

let [secret, width, height, touch] = process.argv.slice(2); const SITE = process.env.SITE ?? 'http://127.0.0.1:8787'; const WORLD = '.play-world .soon'; const LONG = 90_000;
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' }),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: Number(width), height: Number(height) }, locale: 'en-US', ...(touch && { hasTouch: true, isMobile: true }) });
for (const one of ['local-network-access', 'loopback-network']) await context.grantPermissions([one], { origin: SITE }).catch(() => undefined);
const page = await context.newPage(); const says = (line) => process.stdout.write(`${line}\n`); const world = page.locator(WORLD);
page.on('pageerror', (error) => says(`! ${error.message.split('\n')[0]}`));
const there = () => page.waitForSelector(`${WORLD}[data-state="there"]`, { timeout: LONG });
/** Who has their name over them or beside a pin: for whoever is here it is seen. */
const names = () => world.locator('.name').evaluateAll((all) => all.filter((one) => one.style.opacity !== '0').map((one) => ({ name: one.textContent, far: one.classList.contains('is-far') })));

const DOES = {
  pair: async (invite) => { await page.goto(`${SITE}/garden/#paired=${secret}${invite ? `&invite=${invite}` : ''}`); const inside = page.locator('.garden.is-inside'); const asks = page.getByRole('button', { name: 'Continue' }); await inside.or(asks).first().waitFor({ timeout: LONG }); if (await asks.isVisible()) await asks.click(); await inside.waitFor({ timeout: LONG }); },
  there, names, hash: () => page.evaluate(() => location.hash), goes: (to) => page.evaluate((hash) => { location.hash = hash; }, to),
  at: async () => (await world.getAttribute('data-at')).split(' ').map(Number),
  click: (selector) => page.click(selector, { timeout: LONG }), tap: (selector) => page.tap(selector, { timeout: LONG }), press: (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: LONG }), switch: (name) => page.locator('.play-world').getByRole('switch', { name, exact: true }).click({ timeout: LONG }), key: (key) => page.keyboard.press(key), type: (text) => page.keyboard.type(text), down: (key) => page.keyboard.down(key), up: (key) => page.keyboard.up(key),
  /* Where somebody is sought who is somewhere on the land. */ seek: async (text) => { const key = page.locator('.play-world .layers-key'); if (await key.getAttribute('aria-expanded', { timeout: LONG }) !== 'true') await key.click({ timeout: LONG }); await page.fill('.play-world .seek input', text, { timeout: LONG }); await page.keyboard.press('Enter'); await page.waitForTimeout(2500); await there(); },
  /* Whether somebody shows a picture in a call, and another one a moment later. */ films: async () => { const look = () => page.locator('.call-stage .stage-shown canvas').evaluateAll(([one]) => (one?.width ? one.toDataURL('image/webp', 0.3) : '')); const first = await look(); await page.waitForTimeout(900); return first !== '' && first !== await look(); },
  count: (selector) => page.locator(selector).count(), texts: (selector) => page.locator(selector).evaluateAll((all) => all.map((one) => one.textContent.trim())), sees: (selector) => page.locator(selector).first().waitFor({ timeout: LONG }), waits: (ms) => page.waitForTimeout(Number(ms)), leaves: () => page.goto('about:blank'),
  shot: (path) => page.screenshot({ path, timeout: LONG }),
  /* The app was started again, and has another one. */ secret: async (now) => { secret = now; },
  /* What budlum.xyz says of a wallet, asked in a tab of its own beside the same app. */ beside: async (address) => { const site = process.env.XYZ ?? 'https://budlum.xyz'; for (const one of ['local-network-access', 'loopback-network']) await context.grantPermissions([one], { origin: site }).catch(() => undefined); const other = await context.newPage(); try { await other.goto(`${site}/#wallet/${address}`); const wallet = other.locator('.sheet.is-wallet:not([data-leaves])'); await wallet.waitFor({ timeout: LONG }); await other.waitForTimeout(2500); return [(await wallet.innerText()).replace(/\s+/g, ' '), await wallet.locator('a').evaluateAll((all) => all.map((one) => one.getAttribute('href'))), (await other.locator('.tells').allTextContents()).join(' ')]; } finally { await other.close(); } },
};
says('ready');
for await (const line of createInterface({ input: process.stdin })) { const [, what, with_] = /^(\w+) ?(.*)$/.exec(line) ?? []; if (what === 'end') break; try { const said = await DOES[what](with_); says(`. ${JSON.stringify(typeof said === 'object' && said && !Array.isArray(said) ? null : said ?? null)}`); } catch (error) { says(`x ${what}: ${String(error.message).split('\n')[0]}`); } }
await browser.close();
