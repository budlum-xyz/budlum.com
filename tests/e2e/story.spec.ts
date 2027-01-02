import { expect as sure, test, type Page } from '@playwright/test';
import { LONG, TIMES, type Span } from '../../src/story/times';

/** The first page as it is told where something may move. A graphics card paints it, and here there is none: it is small and slow, and where there is no WebGL 2 at all its five pictures stand one under the other, which site.spec.ts looks at. */
test.use({ reducedMotion: 'no-preference', deviceScaleFactor: 1 }); test.describe.configure({ timeout: 300_000 }); const expect = sure.configure({ timeout: 75_000 });
const half = ([from, to]: Span) => (from + to) / 2;
/** The moment at which the screen between the land and the end has nothing on it, and one at which both grounds are on their way to each other. */
const EMPTY = (TIMES.empties[1] + TIMES.gathers[0]) / 2; const MEETS = TIMES.gathers[0] + 0.17;

const small = (page: Page, isMobile: boolean) => page.setViewportSize(isMobile ? { width: 360, height: 640 } : { width: 800, height: 500 });
/** Opens the first page and waits until the story is painted. Says so if nothing here can paint it. */
async function told(page: Page, isMobile: boolean, size?: { width: number; height: number }): Promise<boolean> {
  await (size ? page.setViewportSize(size) : small(page, isMobile)); await page.goto('./'); const all = page.locator('.page'); await expect(all).toHaveClass(/is-(told|still)/); if (await page.locator('.page.is-still').count()) return false; await expect(all).toHaveAttribute('data-painted', ''); return true;
}
/** Scrolls to a place of the story, in screens, and waits until both grounds have come to rest there. */
async function goes(page: Page, s: number) {
  await page.evaluate((to) => window.scrollTo({ top: to * document.querySelector('.stage')!.clientHeight, behavior: 'instant' }), s); const where = () => page.evaluate(() => ['.slides', '.low'].map((one) => (document.querySelector(one) as HTMLElement).style.transform).join());
  await expect.poll(async () => { const before = await where(); await page.waitForTimeout(350); return (await where()) === before; }).toBe(true); await page.waitForTimeout(500);
}
type Box = { x: number; y: number; width: number; height: number };
/** A piece of the screen, in parts of it. */
const piece = (page: Page, x: number, y: number, w: number, h: number): Box => { const { width, height } = page.viewportSize()!; return { x: x * width, y: y * height, width: w * width, height: h * height }; };
/** What is seen there: how sharp its sharpest edge is, how much of it is unlike the rest, and all of it in a few large points. */
async function seen(page: Page, clip: Box): Promise<{ edge: number; some: number; all: number[] }> {
  const shot = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (bytes) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), (one) => one.charCodeAt(0))])); const { width, height } = image; const brush = new OffscreenCanvas(width, height).getContext('2d')!; brush.drawImage(image, 0, 0); const { data } = brush.getImageData(0, 0, width, height); const light = (i: number) => data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
    const sorted = Array.from({ length: width * height }, (_, i) => light(i)).sort((a, b) => a - b); const middle = sorted[sorted.length >> 1]; let edge = 0; for (let y = 1; y < height; y++) for (let x = 1; x < width; x++) { const i = y * width + x; edge = Math.max(edge, Math.abs(light(i) - light(i - 1)), Math.abs(light(i) - light(i - width))); }
    const few = new OffscreenCanvas(24, 16).getContext('2d')!; few.imageSmoothingQuality = 'high'; few.drawImage(image, 0, 0, 24, 16); return { edge, some: sorted.filter((one) => Math.abs(one - middle) > 26).length / sorted.length, all: [...few.getImageData(0, 0, 24, 16).data].filter((_, i) => i % 4 === 1) };
  }, shot);
}
const whole = (page: Page) => seen(page, piece(page, 0, 0, 1, 1)); const between = (a: readonly number[], b: readonly number[]) => a.reduce((sum, one, i) => sum + Math.abs(one - b[i]), 0) / a.length;

/** What stands there has no line in it, and no letter: two points beside each other are as good as the same. */
const NOTHING = 6;

test('the story is told by scrolling alone, and every sentence can be read where it belongs', async ({ page, isMobile }) => {
  const wrong: string[] = []; page.on('pageerror', (error) => wrong.push(error.message)); if (!(await told(page, isMobile))) return; const all = page.locator('.page'); await expect(all).toHaveAttribute('data-now', 'hands');
  // Held upright the name goes round the world: there its letters do not stand where the text does.
  const names = isMobile ? [] : [[half(TIMES.world), 'budlum', 'world'], [half(TIMES.world), 'xyz', 'world']] as const;
  for (const [s, name, now] of [[0.66, 'hands1', 'hands'], [1.16, 'hands2', 'hands'], [1.39, 'hands3', 'hands'], [2.25, 'land1', 'land'], [3.08, 'land2', 'land'], ...names] as const) { await goes(page, s); await expect(all).toHaveAttribute('data-now', now); const box = await page.locator(`[data-said="${name}"]`).boundingBox(); if (!box) throw new Error(`${name} is nowhere`); const { edge, some } = await seen(page, box); expect(edge, name).toBeGreaterThan(90); expect(some, name).toBeGreaterThan(0.06); }
  // The browser scrolls, and the page is no longer than it has to be.
  expect(await page.evaluate(() => (document.documentElement.scrollHeight - innerHeight) / document.querySelector('.stage')!.clientHeight)).toBeCloseTo(LONG, 1); expect(wrong).toEqual([]);
});

test('on the empty screen what is above and what is below come together and are the world, and the way back is the way there', async ({ page, isMobile }) => {
  if (!(await told(page, isMobile))) return; const pieces = async () => { const [above, middle, below] = [await seen(page, piece(page, 0, 0, 1, 0.16)), await seen(page, piece(page, 0, 0.42, 1, 0.16)), await seen(page, piece(page, 0, 0.84, 1, 0.16))]; return { above: above.edge, middle: middle.edge, below: below.edge }; };
  // Nothing at all: no cube, no line, no letter, from one edge of the screen to the other.
  await goes(page, EMPTY); const empty = await whole(page); expect(empty.edge).toBeLessThan(NOTHING);
  // Then the grounds of both screens come in over their edges as they are, and the middle is still free.
  await goes(page, MEETS); const meets = await whole(page); const parts = await pieces(); expect(parts.above).toBeGreaterThan(25); expect(parts.below).toBeGreaterThan(25); expect(parts.middle).toBeLessThan(NOTHING);
  await goes(page, half(TIMES.world)); expect((await pieces()).middle).toBeGreaterThan(60); await expect(page.locator('.page')).toHaveAttribute('data-now', 'world');
  await goes(page, MEETS); expect(between((await whole(page)).all, meets.all)).toBeLessThan(1); await goes(page, EMPTY); const again = await whole(page); expect(again.edge).toBeLessThan(NOTHING); expect(between(again.all, empty.all)).toBeLessThan(1);
});

test('the half of the world that lies down and the ground that lies there already are one, without a step of light between them', async ({ page, isMobile }) => {
  // In a small window the ground that lies comes into sight only when the light between the halves has gone.
  test.skip(isMobile, 'a phone is small'); if (!(await told(page, isMobile, { width: 1440, height: 810 }))) return; const [from, to] = TIMES.opens; const rows = await page.evaluate(() => Number(getComputedStyle(document.documentElement).getPropertyValue('--rows')));
  for (const u of [0.58, 0.65]) {
    await goes(page, from + (to - from) * u); const { height } = page.viewportSize()!; const high = height / rows; /* The edge of the ground is that high by now. */ const top = height * (1 - u) + high; const clip = { ...piece(page, 0.44, 0, 0.12, 1), y: top, height: height - top };
    // The darkest points of each row of cubes lie between its lines. From one row to the next they hardly change: what lights the page from its corners is that soft.
    const shot = (await page.screenshot({ clip })).toString('base64'); const floors = await page.evaluate(async ([bytes, row]) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), (one) => one.charCodeAt(0))])); const { width, height: tall } = image; const brush = new OffscreenCanvas(width, tall).getContext('2d')!; brush.drawImage(image, 0, 0); const { data } = brush.getImageData(0, 0, width, tall); const out: number[] = [];
      for (let y = 0; y + row <= tall; y += row) { const light: number[] = []; for (let j = Math.round(y); j < Math.round(y + row); j++) for (let x = 0; x < width; x++) { const i = (j * width + x) * 4; light.push(data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11); } light.sort((a, b) => a - b); out.push(light[Math.floor(light.length * 0.08)]); } return out;
    }, [shot, high] as const);
    expect(floors.length).toBeGreaterThan(8); expect(Math.max(...floors.slice(1).map((one, i) => Math.abs(one - floors[i]))), `${u}: ${floors.map((one) => one.toFixed(1)).join(' ')}`).toBeLessThan(2.5);
  }
});

test('the flower that goes along lives at the end of the page alone, and the arrow beside it leads back', async ({ page, isMobile }) => {
  if (!(await told(page, isMobile))) return; const hand = page.locator('.stage-hand'); const up = page.getByRole('button', { name: 'Back to the top' }); await expect(hand).toBeHidden();
  await goes(page, LONG); await expect(page.locator('.page')).toHaveAttribute('data-now', 'heart'); await expect(hand).toBeVisible(); await goes(page, 5.2); await expect(hand).toBeHidden(); await goes(page, LONG); await expect(hand).toBeVisible();
  // The way back goes by the whole story, and whoever touches the page has it again.
  await up.click(); await expect.poll(() => page.evaluate(() => scrollY)).toBe(0); await expect(hand).toBeHidden(); await expect(page.locator('.page')).toHaveAttribute('data-now', 'hands'); await expect(page.locator('.stage')).not.toHaveAttribute('data-top', 'away');
});

test('whoever goes by the keys is led through the story, and into the world', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has none'); if (!(await told(page, isMobile))) return; const at = () => page.evaluate(() => scrollY / document.querySelector('.stage')!.clientHeight); const all = page.locator('.page');
  await page.locator('.top-key').focus(); const on = async (name: string) => { for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); if (await page.locator(name).evaluate((one) => one === document.activeElement)) return; } throw new Error(`the keys do not lead to ${name}`); };
  await on('.world'); await expect.poll(at).toBeCloseTo(half(TIMES.world), 1); await expect(all).toHaveAttribute('data-now', 'world'); await expect(page.locator('.world')).toHaveAttribute('href', /^https:\/\/budlum\.xyz\/\?look=dark/);
  await on('.low-garden'); await expect.poll(at).toBeCloseTo(LONG, 1); await expect(all).toHaveAttribute('data-now', 'heart'); await on('.low-up'); await page.keyboard.press('Enter'); await expect.poll(at).toBe(0);
});

test('the open menu takes the cubes it stands on out of the painted ground as well', async ({ page, isMobile }) => {
  if (!(await told(page, isMobile))) return; const flower = page.locator('.top-flower'); await flower.click(); const more = await page.locator('#site-menu .menu-more').boundingBox(); if (!more) throw new Error('no menu'); const corner = { x: more.x + 3, y: more.y + more.height - 14, width: 20, height: 11 };
  await expect.poll(async () => (await seen(page, corner)).edge).toBeLessThan(NOTHING); await page.keyboard.press('Escape'); await expect.poll(async () => (await seen(page, corner)).edge).toBeGreaterThan(12);
});

test('loaded again the story goes on where it was, and nothing of it is kept in the browser', async ({ page, isMobile }) => {
  if (!(await told(page, isMobile))) return; await goes(page, 2.6); const before = await page.evaluate(() => scrollY); await expect.poll(() => page.evaluate(() => (history.state as { story?: number } | null)?.story ?? 0)).toBeCloseTo(2.6, 1); await page.reload(); await expect(page.locator('.page')).toHaveAttribute('data-painted', '');
  await expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(6); await expect(page.locator('.page')).toHaveAttribute('data-now', 'land'); expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, '']);
});

test('where what is painted does not come, or the card gives up, the five pictures are there', async ({ page, isMobile }) => {
  await small(page, isMobile); await page.route(/\/assets\/stones-[\w-]+\.gz$/, (route) => route.abort()); await page.goto('./'); const all = page.locator('.page'); await expect(all).toHaveClass(/is-still/); await expect(page.locator('.still-world')).toBeAttached(); await expect(page.getByText('Budlum brought them together')).toBeVisible(); await page.unrouteAll();
  if (!(await told(page, isMobile))) return; await page.locator('.stage-card').evaluate((one) => { (one as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); }); await expect(all).toHaveClass(/is-still/); await expect(page.getByText('A shared proof')).toBeVisible(); await expect(page.locator('.ground')).toBeVisible();
});
