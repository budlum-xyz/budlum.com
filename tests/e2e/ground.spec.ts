import { test, expect, type Page } from '@playwright/test';

/** What is painted at a place of the ground, in cubes: how much of it, and how strongly in all. */
const painted = (page: Page, column: number, row: number, across = 1, down = 1) => page.locator('.ground canvas').evaluate((canvas, [c, r, w, h]) => {
  if (!(canvas instanceof HTMLCanvasElement)) return [0, 0]; const style = getComputedStyle(document.documentElement); const [wide, high] = ['--c', '--r'].map((name) => parseFloat(style.getPropertyValue(name))); const ratio = canvas.width / canvas.getBoundingClientRect().width;
  const { data } = canvas.getContext('2d')!.getImageData(Math.round(c * wide * ratio), Math.round(r * high * ratio), Math.round(w * wide * ratio), Math.round(h * high * ratio)); let some = 0; let all = 0;
  for (let i = 3; i < data.length; i += 4) { if (data[i]) some++; all += data[i]; } return [some / (data.length / 4), all / (data.length / 4)];
}, [column, row, across, down] as const);
/** Where an element stands, in cubes. */
const standing = (page: Page, selector: string) => page.locator(selector).evaluateAll((all) => all.filter((one) => one.getClientRects().length).map((one) => {
  const style = getComputedStyle(document.documentElement); const [wide, high] = ['--c', '--r'].map((name) => parseFloat(style.getPropertyValue(name))); const box = one.getBoundingClientRect(); return [box.left / wide, (box.top + scrollY) / high, box.right / wide, (box.bottom + scrollY) / high];
}));
const measure = (page: Page) => page.evaluate(() => { const style = getComputedStyle(document.documentElement); const [cell, row, columns, rows] = ['--c', '--r', '--columns', '--rows'].map((name) => parseFloat(style.getPropertyValue(name))); return { cell, row, columns, rows, wide: document.documentElement.clientWidth, high: innerHeight }; });

test('the ground is painted from one drawing, without an element for each cube', async ({ page }) => {
  await page.goto('./'); const ground = page.locator('.ground'); await expect(ground).toHaveCount(1);
  await expect(ground.locator('canvas')).toHaveCount(1); expect(await ground.locator('*').count()).toBeLessThan(4); await expect(ground).toHaveAttribute('aria-hidden', 'true'); await expect(ground).toHaveCSS('pointer-events', 'none');
  // Every cube has its petals in it: none is an empty frame.
  await expect.poll(async () => (await painted(page, 10, 20, 1, 1))[0]).toBeGreaterThan(0.08);
});

test('the cubes fit the page exactly, whatever its size', async ({ page }) => {
  await page.goto('./');
  for (const [width, height] of [[320, 700], [390, 844], [430, 932], [768, 1024], [1024, 768], [1366, 768], [1440, 1000], [1920, 1080], [2560, 1300]]) {
    await page.setViewportSize({ width, height }); await expect.poll(async () => { const { cell, columns, wide } = await measure(page); return Math.abs(cell * columns - wide); }).toBeLessThan(0.1);
    const { cell, row, rows, high } = await measure(page); expect(Math.abs(row * rows - high), `${width} by ${height}`).toBeLessThan(0.6); expect(row / cell, 'a cube is a square to the eye').toBeGreaterThan(0.94); expect(row / cell).toBeLessThan(1.06);
  }
});

test('where something stands the cubes are missing, whole ones', async ({ page }) => {
  for (const [width, height] of [[1440, 1000], [390, 844], [820, 1100]]) {
    await page.setViewportSize({ width, height });
    for (const route of ['./', 'docs/', 'garden/', 'not-a-page']) {
      await page.goto(route); await page.evaluate(() => document.fonts.ready); if (route === 'garden/') await expect(page.locator('.entry-ways a[download], .entry-ways p').first()).toBeAttached(); await page.waitForTimeout(200); const places = await standing(page, '[data-hole=""]:not(.said)'); expect(places.length).toBeGreaterThan(3);
      // A sentence is as long as it is, and takes every cube that it touches.
      const said = (await standing(page, '.said[data-hole]')).map(([left, top, right, bottom]) => [Math.floor(left + 0.06), Math.floor(top + 0.06), Math.ceil(right - 0.06), Math.ceil(bottom - 0.06)]); expect(said).toHaveLength(route === './' ? 7 : 0);
      for (const [left, top, right, bottom] of [...places, ...said]) {
        for (const edge of [left, top, right, bottom]) expect(Math.abs(edge - Math.round(edge)), `${route} at ${width}: ${[left, top, right, bottom].map((n) => n.toFixed(2))}`).toBeLessThan(0.06);
        const [c, r, w, h] = [Math.round(left), Math.round(top), Math.round(right - left), Math.round(bottom - top)]; await expect.poll(async () => (await painted(page, c + 0.1, r + 0.1, w - 0.2, h - 0.2))[0], { message: `${route} at ${width}: something is under ${c}, ${r}`, timeout: 2000 }).toBe(0);
      }
    }
  }
});

test('the open menu takes away the cubes it stands on, and those between its parts stay', async ({ page, isMobile }) => {
  // On a phone the map of the docs lies there as well. Where the first page is told its ground is painted by a card, and story.spec.ts looks at that.
  for (const route of ['./', 'garden/', 'not-a-page', ...(isMobile ? [] : ['docs/'])]) {
    await page.emulateMedia({ reducedMotion: route === './' ? 'reduce' : 'no-preference' }); await page.goto(route); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700); await page.locator('.top-flower').click(); await page.waitForTimeout(900); const [[left, top, right, bottom]] = await standing(page, '.menu-cubes'); const [[, below]] = await standing(page, '.menu-more'); expect(Math.round(bottom - top)).toBe(1); expect(Math.round(below - bottom), 'a row of the ground lies between them').toBe(1);
    for (let c = Math.round(left); c < Math.round(right); c++) { expect((await painted(page, c + 0.1, Math.round(top) + 0.1, 0.8, 0.8))[0], `${route}: under the cubes, ${c}`).toBe(0); expect((await painted(page, c + 0.1, Math.round(bottom) + 0.1, 0.8, 0.8))[0], `${route}: between them, ${c}`).toBeGreaterThan(0); }
  }
});

test('a cube opens under the mouse and closes behind it, and a finger leaves it quiet', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.goto('docs/'); await page.waitForTimeout(400); const { cell, row } = await measure(page); const [c, r] = isMobile ? [9, 4] : [6, 26];
  const before = (await painted(page, c, r))[1]; expect(before, 'there is a cube').toBeGreaterThan(0);
  if (isMobile) { await page.touchscreen.tap((c - 0.5) * cell, (r + 0.5) * row); await page.waitForTimeout(2600); expect((await painted(page, c, r))[1]).toBeCloseTo(before, 0); return; }
  await page.mouse.move((c - 2) * cell, r * row); await page.mouse.move((c + 0.5) * cell, (r + 0.5) * row, { steps: 4 }); await expect.poll(async () => (await painted(page, c, r))[1]).toBeGreaterThan(before + 8);
  await page.mouse.move((c + 12) * cell, (r - 9) * row, { steps: 6 }); await expect.poll(async () => (await painted(page, c, r))[1], { timeout: 15_000 }).toBeLessThan(before + 2);
});

test('whoever wants no movement has a ground that lies still', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a finger never moves it'); await page.goto('docs/'); await page.waitForTimeout(300); const { cell, row } = await measure(page); const before = await painted(page, 6, 26); expect(before[1], 'there is a cube').toBeGreaterThan(0); await page.mouse.move(5 * cell, 26 * row); await page.mouse.move(6.5 * cell, 26.5 * row, { steps: 4 }); await page.waitForTimeout(400); expect(await painted(page, 6, 26)).toEqual(before);
});

test('the pointer is the drawing of the brand, in its two colours, and gives way when it presses', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.goto('not-a-page'); const pointer = page.locator('.pointer'); const root = page.locator('html');
  if (isMobile) { await page.touchscreen.tap(100, 200); await expect(root).not.toHaveClass(/has-pointer/); return; }
  // It is the system's own that wears it: wherever that is seen there is one, a question of the browser's over the page as well.
  const worn = async (of = 'body') => { const said = decodeURIComponent(await page.locator(of).first().evaluate((one) => getComputedStyle(one).cursor)); return { said, first: said.split('</svg>')[0] }; }; const colours = async () => { const { first } = await worn(); return [/stroke="([^"]+)"/.exec(first)?.[1], /fill="(rgb[^"]+)"/.exec(first)?.[1]]; };
  await page.mouse.move(300, 300); await page.mouse.move(420, 260); await expect(root).toHaveClass(/has-pointer/); await expect(pointer).toHaveAttribute('data-kind', 'point'); expect((await worn()).said).toMatch(/^url\("data:image\/svg.*\) 2 2, default$/s); const [line, fill] = await colours(); expect(fill).toMatch(/^rgb/); expect(fill).not.toBe(line);
  for (const one of ['a', 'button', '.ground', 'main']) expect((await worn(one)).said).not.toContain('none,'); expect(await page.evaluate(() => [...document.querySelectorAll('*')].filter((one) => getComputedStyle(one).cursor === 'none').length)).toBe(0);
  await page.locator('.top-flower').hover(); await expect(pointer).toHaveAttribute('data-kind', 'press'); await expect.poll(async () => (await worn('.top-flower')).said).toMatch(/, pointer$/); await expect.poll(async () => (await worn('.top-flower')).first).not.toContain('scale(');
  await page.mouse.down(); await expect.poll(async () => (await worn('.top-flower')).first).toMatch(/scale\(0\.8[28]\)/); await page.mouse.up(); await expect.poll(async () => (await worn('.top-flower')).first).not.toContain('scale('); await expect(page.locator('.top')).toHaveClass(/is-open/);
  // On every ground it has two colours.
  for (let i = 0; i < 3; i++) { await page.locator(".choose-cube[data-of='ground']").click(); await page.waitForTimeout(450); const [body, rim] = await colours(); expect(body).not.toBe(rim); }
  // Whoever looks away for a question of the browser's has it still.
  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.waitForTimeout(200); expect((await worn()).said).toContain('data:image/svg');
  await page.goto('docs/'); await page.locator('.docs-find input').hover(); await expect(pointer).toHaveAttribute('data-kind', 'text');
});

test('the ground breathes round a mouse that is held down, and rests when it is let go', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a finger scrolls'); await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.goto('garden/'); const pointer = page.locator('.pointer'); const lit = () => page.locator('.ground canvas').first().evaluate((one) => { const canvas = one as HTMLCanvasElement; const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, Math.min(canvas.height, 1000)).data ?? []; let sum = 0; for (let i = 3; i < data.length; i += 4) sum += data[i]; return sum; });
  const at = [720, 90] as const; await page.mouse.move(at[0] - 5, at[1]); await page.mouse.move(...at); await page.waitForTimeout(1500); const calm = await lit(); await page.mouse.down(); await expect(pointer).toHaveClass(/is-held/); await page.waitForTimeout(900); expect(await lit()).toBeGreaterThan(calm);
  await page.mouse.up(); await expect(pointer).not.toHaveClass(/is-held/); await expect.poll(async () => Math.abs((await lit()) - calm) / calm, { timeout: 8000 }).toBeLessThan(0.02);
});

/** Counts what is painted on the ground, and does not hear a release while `deaf` is set: as when it happens over another window, or over a menu of the browser. */
const watched = (page: Page) => page.addInitScript(() => {
  const all = { strokes: 0, deaf: false }; Object.assign(window, { watched: all }); for (const name of ['pointerup', 'lostpointercapture']) window.addEventListener(name, (event) => { if (all.deaf) event.stopImmediatePropagation(); }, true);
  for (const name of ['fillRect', 'drawImage', 'fill'] as const) { const was = CanvasRenderingContext2D.prototype[name] as (...all: unknown[]) => void; Object.assign(CanvasRenderingContext2D.prototype, { [name](this: CanvasRenderingContext2D, ...said: unknown[]) { if (this.canvas.closest('.ground')) all.strokes += 1; was.apply(this, said); } }); }
});
type Watched = Window & { watched: { strokes: number; deaf: boolean } };
const strokes = (page: Page) => page.evaluate(() => (window as unknown as Watched).watched.strokes);
/** The mouse is let go, and nobody hears it. */
const slips = async (page: Page) => { await page.evaluate(() => { (window as unknown as Watched).watched.deaf = true; }); await page.mouse.up(); await page.evaluate(() => { (window as unknown as Watched).watched.deaf = false; }); };
const rests = (page: Page) => expect.poll(async () => { const from = await strokes(page); await page.waitForTimeout(500); return await strokes(page) - from; }, { timeout: 15_000 }).toBe(0);

test('another colour is painted row by row, and not each cube for itself', async ({ page }) => {
  await watched(page); await page.goto('./'); await page.locator('.top-flower').click(); await page.getByRole('button', { name: 'Colour ring', exact: true }).click(); const ring = page.getByRole('slider', { name: 'Colour' }); await expect(ring).toBeFocused(); await rests(page);
  const { row, columns } = await measure(page); /* The ground is as long as the page. */ const rows = Math.round(await page.locator('.ground canvas').evaluate((one) => one.getBoundingClientRect().height) / row); const looks = () => page.locator('.ground canvas').evaluate((one) => { const canvas = one as HTMLCanvasElement; const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? []; let sum = 0; for (let i = 3; i < data.length; i += 4) sum += data[i]; return sum; });
  await page.getByRole('button', { name: 'Colour of the ground', exact: true }).click(); await rests(page); const from = await strokes(page); const before = await looks(); await ring.press('ArrowRight'); await expect.poll(() => strokes(page)).toBeGreaterThan(from); await rests(page); const cost = await strokes(page) - from; expect(cost, `${cost} strokes for ${columns * rows} cubes`).toBeLessThan(columns * rows); expect(await looks(), 'as much of it is painted as before').toBe(before);
});

test('whoever lets go where the page does not hear of it has let go', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a finger scrolls'); await page.emulateMedia({ reducedMotion: 'no-preference' }); await watched(page); await page.goto('docs/'); await page.waitForTimeout(400); const { cell, row } = await measure(page); await page.mouse.move(5.5 * cell, 26 * row); await page.mouse.move(6.5 * cell, 26.5 * row); const before = await strokes(page); await page.mouse.down(); await page.waitForTimeout(700); expect(await strokes(page), 'the ground breathes under it').toBeGreaterThan(before); await slips(page);
  await page.mouse.move(6.6 * cell, 26.6 * row); await rests(page);
  // And the ring stays where it was turned to.
  await page.locator('.top-flower').click(); await page.getByRole('button', { name: 'Colour ring', exact: true }).click(); const ring = page.getByRole('slider', { name: 'Colour' }); await page.waitForTimeout(600); const box = await ring.boundingBox(); if (!box) throw new Error('no ring'); const at = (degrees: number) => [box.x + box.width * (0.5 + 0.42 * Math.sin(degrees * Math.PI / 180)), box.y + box.height * (0.5 - 0.42 * Math.cos(degrees * Math.PI / 180))] as const;
  await page.mouse.move(...at(90)); await page.mouse.down(); await page.mouse.move(...at(150), { steps: 3 }); const turned = await ring.getAttribute('aria-valuenow'); expect(turned).not.toBe('96'); await slips(page); await page.mouse.move(...at(240), { steps: 3 }); await page.mouse.move(...at(300), { steps: 3 }); await expect(ring).toHaveAttribute('aria-valuenow', turned ?? '');
  // Another button does not turn it at all.
  await page.mouse.down({ button: 'right' }); await page.mouse.move(...at(200), { steps: 3 }); await page.mouse.up({ button: 'right' }); await expect(ring).toHaveAttribute('aria-valuenow', turned ?? '');
});

test('the bars of a phone come and go, and nothing on the page moves for them', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a window of a computer has none'); await watched(page);
  for (const route of ['./', 'docs/', 'scan/', 'not-a-page']) {
    await page.goto(route); await page.evaluate(() => document.fonts.ready); /* A page that looks for a node says something else once it has found none. */ if (route === 'scan/') await expect(page.locator('.scan-alone .quiet')).toBeVisible({ timeout: 15_000 }); await rests(page); const where = () => page.locator('header a, header button, main h1, main p, main section, .hero, .slip, .cross, .low').evaluateAll((all) => all.map((one) => `${one.className} ${Math.round(one.getBoundingClientRect().top + scrollY)}`)); const before = await where(); expect(before.length).toBeGreaterThan(4); const { rows } = await measure(page); const from = await strokes(page);
    // The window becomes higher, and what is as high as the smallest window stays as it is.
    await page.evaluate(() => { Object.defineProperty(window, 'innerHeight', { value: innerHeight + 74, configurable: true }); window.dispatchEvent(new Event('resize')); }); await page.waitForTimeout(400); expect(await where(), route).toEqual(before); expect((await measure(page)).rows).toBe(rows); expect(await strokes(page), 'the ground is not painted anew').toBe(from);
  }
});

test('a page that was opened where nobody sees it is there when somebody looks', async ({ page }) => {
  // A tab in the background, or a frame that is hidden: the window has no height yet.
  await page.addInitScript(() => { Object.defineProperty(window, 'innerHeight', { value: 0, configurable: true }); }); const wrong: string[] = []; page.on('pageerror', (error) => wrong.push(error.message)); const high = page.viewportSize()?.height ?? 0;
  for (const route of ['./', 'docs/', 'scan/', 'garden/', 'not-a-page']) {
    await page.goto(route); await page.waitForTimeout(250); await expect(page.locator('main')).toBeAttached(); await page.evaluate((value) => { Object.defineProperty(window, 'innerHeight', { value, configurable: true }); window.dispatchEvent(new Event('resize')); }, high);
    await expect.poll(async () => { const { cell, row, rows } = await measure(page); return Math.abs(row * rows - high) < 0.6 && Math.abs(row / cell - 1) < 0.06; }, { message: route }).toBe(true); await expect(page.locator('.top-name')).toBeVisible();
  }
  expect(wrong).toEqual([]);
});
