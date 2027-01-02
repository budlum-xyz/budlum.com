/**
 * What the tests of the Garden page share: the stand-in for the app on the
 * other side of the loopback address (fake-node.mjs), and how one opens the
 * page and finds something on it.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SECRET } from './fake-node.mjs';

export const APP = 'http://127.0.0.1:47613';
export const root = fileURLToPath(new URL('../../', import.meta.url));
/** Every test of a file has the stand-in on the other side, and finds it as it was at the beginning. */
export function withApp() {
  let app: ChildProcess;
  test.use({ locale: 'en-GB', colorScheme: 'dark' });
  test.beforeAll(async () => {
    app = spawn(process.execPath, [fileURLToPath(new URL('./fake-node.mjs', import.meta.url))], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((resolve) => app.stdout?.once('data', () => resolve()));
  });
  test.afterAll(() => { app?.kill(); }); test.beforeEach(async () => { await control({ reset: true }); });
}
export const control = (change: object) => fetch(`${APP}/control`, { method: 'POST', body: JSON.stringify(change) });
export const asked = async () => await (await fetch(`${APP}/asked`)).json() as string[];
/** What was handed over to the app, as it came there. */
export const uploads = async () => (await (await fetch(`${APP}/uploads`)).json() as string[]).map((one) => Buffer.from(one, 'base64'));
export type Phone = { chain: string; second: string; chat: string; milo: string; rosa: string; theo: string; ines: string; lena: string; deniz: string };
export const phone = async () => await (await fetch(`${APP}/session`)).json() as Phone;

/** Open the page the way the app opens it. The browser may want a word from the user first. */
export async function pair(page: Page, more = '') {
  await page.goto(`garden/#paired=${SECRET}${more}`);
  const inside = page.locator('.garden.is-inside'); const ask = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(inside.or(ask).first()).toBeVisible();
  if (await ask.isVisible()) await ask.click();
  await expect(inside).toBeVisible();
}
export const open = (page: Page, path: string) => page.evaluate((to) => { location.hash = `/${to}`; }, path);
/** The tab of a kind that is seen: whatever lies behind it is there and hidden. */
export const tab = (page: Page, kind: string) => page.locator(`.tab.is-${kind}:not([data-slot='off'])`);
export const seen = (page: Page) => page.locator(".tab:not([data-slot='off'])");
export const post = (page: Page, text: string | RegExp) => tab(page, 'mix').locator('.post').filter({ hasText: text });
/** The three dots of a post. */
export const more = (of: Locator) => of.getByRole('button', { name: 'What to do with this post' });
/** One of the five buttons: what is new is said after its name. */
export const key = (page: Page, name: string) => page.locator('.rail').getByRole('button', { name: new RegExp(`^${name}(,|$)`) });
export const said = (place: Locator, text: string) => place.locator('.said').filter({ hasText: text });
/** The cubes of the colours, pressed until the page stands on `ground` and is written on with `ink`. */
export async function stand(page: Page, ground: string, ink: string) {
  const html = page.locator('html'); const settings = tab(page, 'settings');
  for (const [of, wanted] of [['ground', ground], ['ink', ink], ['ground', ground]] as const) for (let i = 0; i < 3 && await html.getAttribute(`data-${of}`) !== wanted; i++) { const before = await html.getAttribute(`data-${of}`) ?? ''; await settings.locator(`.choose-cube[data-of='${of}']`).click(); await expect(html).not.toHaveAttribute(`data-${of}`, before); }
  await expect(html).toHaveAttribute('data-ground', ground); await expect(html).toHaveAttribute('data-ink', ink);
}

/** One question to the app on its way: it goes on, waits, or is refused before it comes there. */
export type Asks = { /** Which time it is asked, from one on. */ n: number; params: Record<string, unknown>; go: () => Promise<void>; /** The app gets it and does it, and its answer is kept back. */ quiet: () => Promise<void>; /** The way is cut off: with `after` the app had it by then. */ cut: (after?: boolean) => Promise<void>; refuse: (code?: string, status?: number) => Promise<void> };
/** What the page asks the app for under this name goes through `how` first. */
export async function between(page: Page, method: string, how: (asks: Asks) => Promise<void>) {
  let n = 0; await page.route('**/v1/call', async (route) => {
    const said = route.request().postDataJSON() as { method?: string; params?: Record<string, unknown> } | null; if (said?.method !== method) { await route.fallback(); return; }
    const origin = await route.request().headerValue('origin') ?? '*'; const quiet = async () => { await route.fetch(); }; await how({ n: ++n, params: said.params ?? {}, go: () => route.continue(), quiet, cut: async (after = false) => { if (after) await quiet(); await route.abort('connectionreset'); }, refuse: (code = 'node', status = 422) => route.fulfill({ status, headers: { 'Access-Control-Allow-Origin': origin }, json: { error: { code, message: 'a test' } } }) }).catch(() => undefined);
  });
}
/** Something that is waited for until it is said. */
export function later() { let say = () => {}; const when = new Promise<void>((resolve) => { say = resolve; }); return { when, say }; }
