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
      await page.goto(route); await page.evaluate(() => document.fonts.ready); if (route === 'garden/') await expect(page.locator('.entry-ways a[download], .entry-ways p').first()).toBeAttached(); await page.waitForTimeout(200); const places = await standing(page, '[data-hole]'); expect(places.length).toBeGreaterThan(3);
      for (const [left, top, right, bottom] of places) {
        for (const edge of [left, top, right, bottom]) expect(Math.abs(edge - Math.round(edge)), `${route} at ${width}: ${[left, top, right, bottom].map((n) => n.toFixed(2))}`).toBeLessThan(0.06);
        const [c, r, w, h] = [Math.round(left), Math.round(top), Math.round(right - left), Math.round(bottom - top)]; await expect.poll(async () => (await painted(page, c + 0.1, r + 0.1, w - 0.2, h - 0.2))[0], { message: `${route} at ${width}: something is under ${c}, ${r}`, timeout: 2000 }).toBe(0);
      }
    }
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
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.goto('./'); const pointer = page.locator('.pointer'); const root = page.locator('html');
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
