import { expect as sure, test, type Page } from '@playwright/test';
import { cells, layersRow } from '../../src/own/cells';

/** The world is painted by a graphics card, and here there is none: it is small and slow, and where there is no WebGL 2 at all the page says so. */
test.use({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 1 }); test.describe.configure({ timeout: 300_000 }); /** Everything there goes on by the pictures, and one machine paints three times as many of them as another. */ const expect = sure.configure({ timeout: 75_000 });
const place = (page: Page) => page.locator('#soon');
async function arrive(page: Page): Promise<boolean> { const wrong: string[] = []; page.on('pageerror', (error) => wrong.push(error.message)); page.on('console', (message) => { if (message.type() === 'error') wrong.push(message.text()); }); await page.goto('soon/'); await expect(place(page)).toHaveAttribute('data-state', /there|missing/, { timeout: 75_000 }); expect(wrong).toEqual([]); return (await place(page).getAttribute('data-state')) === 'there'; }

test('somebody falls out of the sparkle into the garden, walks where the keys say, and jumps twice', async ({ page }) => {
  if (!(await arrive(page))) { await expect(page.getByText('This place needs WebGL 2')).toBeVisible(); return; }
  await expect(page).toHaveTitle(/soon/); await expect(place(page)).toHaveAttribute('data-who', 'lubo'); await expect(place(page)).toHaveAttribute('data-view', 'behind'); await expect(page.locator('.life > .life-cube')).toHaveCount(10); await expect.poll(async () => Number(await place(page).getAttribute('data-beds'))).toBeGreaterThan(2);
  const at = async () => (await place(page).getAttribute('data-at'))?.split(' ').map(Number) ?? [0, 0]; const before = await at(); await page.keyboard.down('KeyW'); await expect(place(page)).toHaveAttribute('data-gait', /^(walks|runs)$/); /* Whoever keeps to it becomes faster, and has nothing else to press. */ await expect(place(page)).toHaveAttribute('data-gait', /^(runs|dashes)$/); await page.keyboard.down('ArrowUp'); await page.keyboard.up('KeyW'); await page.waitForTimeout(400); await expect(place(page)).toHaveAttribute('data-gait', /^(runs|dashes)$/); await page.keyboard.up('ArrowUp'); await expect(place(page)).toHaveAttribute('data-gait', 'stands'); const now = await at(); expect(Math.hypot(now[0] - before[0], now[1] - before[1])).toBeGreaterThan(8);
  const high = async () => Number(await place(page).getAttribute('data-high')); for (let i = 0; i < 40 && (await high()) < 34; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(120); } expect(await high()).toBeGreaterThan(30); await expect(place(page)).toHaveAttribute('data-gait', 'air'); await expect(place(page)).toHaveAttribute('data-gait', 'stands');
});

test('the sparkle opens the four, the views and the colours, and closes them again', async ({ page }) => {
  if (!(await arrive(page))) return; const open = page.getByRole('button', { name: 'Choose' }); await expect(open).toHaveAttribute('aria-expanded', 'false'); await expect(page.getByRole('button', { name: 'Ebysa' })).toHaveCount(0);
  await open.click(); await expect(page.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-expanded', 'true'); await expect(page.getByRole('group', { name: 'Who walks' }).getByRole('button')).toHaveCount(5); await expect(page.getByRole('group', { name: 'From where you see' }).getByRole('button')).toHaveCount(3); await expect(page.locator('.cube')).toHaveCount(3);
  const boxes = await page.evaluate(() => { const box = (name: string) => { const { left, right, top, bottom } = (document.querySelector(name) as HTMLElement).getBoundingClientRect(); return { left, right, top, bottom }; }; return { open: box('.open'), people: box('.people'), views: box('.views'), cubes: box('.cubes') }; });
  expect(boxes.people.right).toBeLessThanOrEqual(boxes.open.left); expect(boxes.views.bottom).toBeLessThanOrEqual(boxes.open.top); expect(boxes.cubes.right).toBeLessThanOrEqual(boxes.views.left); expect(boxes.cubes.bottom).toBeLessThanOrEqual(boxes.people.top);
  await page.getByRole('button', { name: 'See with their own eyes' }).click(); await expect(place(page)).toHaveAttribute('data-view', 'eyes'); await page.getByRole('button', { name: 'Ebysa' }).click(); await expect(place(page)).toHaveAttribute('data-who', 'bordo');
  await page.getByRole('button', { name: 'Another floor' }).click(); await expect(place(page)).toHaveAttribute('data-floor', 'colored'); await page.getByRole('button', { name: 'Another sky' }).click(); await expect(place(page)).toHaveAttribute('data-sky', 'colored');
  await page.getByRole('button', { name: 'The ring of colours' }).click(); const ring = page.getByRole('slider'); await ring.focus(); await page.keyboard.press('ArrowRight'); await expect(place(page)).toHaveAttribute('data-hue', '108'); await page.keyboard.press('Escape'); await expect(open).toHaveAttribute('aria-expanded', 'false'); await expect(page.getByRole('slider')).toHaveCount(0);
});

test('the bar of a phone and the page behind the world go along with another floor and another sky', async ({ page }) => {
  if (!(await arrive(page))) return; const round = () => page.evaluate(() => [document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? '', document.documentElement.style.background]); const [bar, back] = await round(); await page.getByRole('button', { name: 'Choose' }).click();
  await page.getByRole('button', { name: 'Another floor' }).click(); await expect(place(page)).toHaveAttribute('data-floor', 'colored'); expect((await round())[0]).not.toBe(bar); await page.getByRole('button', { name: 'Another sky' }).click(); await expect(place(page)).toHaveAttribute('data-sky', 'colored'); expect((await round())[1]).not.toBe(back);
});

test('nobody walks on because of a key that came up while a Mac had its command key down', async ({ page }) => {
  if (!(await arrive(page))) return; await page.keyboard.down('KeyW'); await expect(place(page)).toHaveAttribute('data-gait', 'walks'); await page.keyboard.down('Meta'); /* A Mac says nothing about the other key now. */ await page.keyboard.up('Meta'); await expect(place(page)).toHaveAttribute('data-gait', 'stands');
});

test('a card that forgets everything gets the world again', async ({ page }) => {
  if (!(await arrive(page))) return; const card = (what: 'loseContext' | 'restoreContext') => page.evaluate((name) => { const all = window as unknown as { card?: WEBGL_lose_context | null }; all.card ??= (document.querySelector('canvas.world') as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context'); all.card?.[name](); }, what);
  await card('loseContext'); await page.waitForTimeout(300); await card('restoreContext'); const at = await place(page).getAttribute('data-at'); await page.keyboard.down('KeyW'); await expect(place(page)).not.toHaveAttribute('data-at', at ?? ''); await page.keyboard.up('KeyW'); await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the layers lead to one\'s friends and to the land, and what one wants there goes along', async ({ page }) => {
  if (!(await arrive(page))) return; const key = page.getByRole('button', { name: 'Layers' }); await expect(key).toHaveAttribute('aria-expanded', 'false'); await expect(page.getByRole('button', { name: 'Chats' })).toHaveCount(0); await key.click(); await expect(key).toHaveAttribute('aria-expanded', 'true');
  // The highest stands at the top, and the ground is always there.
  const layers = page.locator('.layers .layer'); await expect(layers).toHaveText(['Budlum network', 'Garden', 'Playground']); await expect(page.getByRole('switch', { checked: true })).toHaveCount(0); const way = page.getByRole('link', { name: 'Connect to Garden' }); await expect(way).toHaveCount(0);
  await page.getByRole('switch', { name: 'Budlum network' }).click(); await expect(way).toHaveAttribute('href', '../garden/#invite=budlum-com-plays-net'); await page.getByRole('switch', { name: 'Garden' }).click(); await expect(way).toHaveCount(1); await expect(way).toHaveAttribute('href', '../garden/#invite=budlum-com-plays-garden');
  // Somewhere on the land, and somebody there.
  const seek = page.getByLabel('Coordinate or address'); await seek.fill('12, -3'); await seek.press('Enter'); await expect(way).toHaveAttribute('href', '../garden/#invite=budlum-com-plays-net-x12y-3'); await seek.fill(`0x${'ab'.repeat(32)}`); await seek.press('Enter'); await expect(way).toHaveAttribute('href', `../garden/#invite=budlum-com-plays-net-a${'ab'.repeat(32)}`); await seek.fill('0, 4'); await seek.press('Enter'); await expect(way).toHaveCount(0); await expect(page.getByText('There is no such coordinate')).toBeVisible();
  // What is written there is no step in the world, and Escape shuts it.
  await expect(place(page)).toHaveAttribute('data-gait', 'stands'); await page.keyboard.press('Escape'); await expect(key).toHaveAttribute('aria-expanded', 'false'); await key.click(); await page.getByRole('switch', { name: 'Budlum network' }).click(); await way.click(); await expect(page).toHaveURL(/\/garden\/#invite=budlum-com-plays-net$/); await expect(page.getByText('the game of your friends opens')).toBeVisible();
});

test('whoever wants to make a character is led to their wallet, and comes back to just that', async ({ page }) => {
  if (!(await arrive(page))) return; await page.getByRole('button', { name: 'Choose' }).click(); const plus = page.getByRole('button', { name: 'Make your own character' }); await plus.click(); const way = page.getByRole('link', { name: 'Connect to Garden' }); await expect(way).toHaveAttribute('href', '../garden/#invite=budlum-com-plays-make'); await expect(place(page)).toHaveAttribute('data-who', 'lubo');
});

test('the layers stand on the left in the middle, as they do in the game of a group', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }); await page.goto('soon/'); const box = await page.locator('.layers-key').boundingBox(); if (isMobile) { expect((box?.x ?? 99) + (box?.y ?? 99)).toBeLessThan(40); expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44); return; } const { cell, row, rows } = cells(1440, 900); expect(Math.abs((box?.x ?? 0) - 2 * cell)).toBeLessThan(2); expect(Math.abs((box?.y ?? 0) - layersRow(rows) * row)).toBeLessThan(2); expect((box?.y ?? 0) / 900).toBeGreaterThan(0.4); expect((box?.y ?? 0) / 900).toBeLessThan(0.65);
});

test('on a phone that lies on its side the layers stand above, away from the petals, and all of them are on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); await page.goto('soon/'); await expect(page.locator('#soon')).toHaveAttribute('data-state', 'there', { timeout: 60_000 }); const key = await page.locator('.layers-key').boundingBox(); expect(key?.y ?? 99).toBeLessThan(20); const pad = await page.locator('.pad').boundingBox(); if (pad) expect((key?.y ?? 0) + (key?.height ?? 0)).toBeLessThanOrEqual(pad.y);
  // Somebody in many groups still sees all three: their list moves within its place, and begins with the one that is open.
  await page.locator('.layers-key').click(); await page.evaluate(() => { const list = document.querySelector('.layer-groups') as HTMLElement; list.replaceChildren(...Array.from({ length: 12 }, (_, n) => { const one = document.createElement('button'); one.className = 'layer-group'; one.textContent = `Whoever is left of the university, the summer camp and the street ${n}`; return one; })); });
  for (const one of await page.locator('.layers .layer, .seek').all()) { await expect(one).toBeInViewport({ ratio: 1 }); } const list = await page.locator('.layer-groups').evaluate((one) => [one.scrollHeight > one.clientHeight, one.scrollWidth <= one.clientWidth]); expect(list).toEqual([true, true]); await expect(page.locator('.pad')).toBeHidden();
});
test('the right button held is a card in the hand, and it flies where it is let go', async ({ page }) => {
  if (!(await arrive(page))) return; const up = await place(page).getAttribute('data-up'); await page.mouse.move(250, 30); await page.mouse.down({ button: 'right' }); await expect(place(page)).toHaveAttribute('data-holds', '2'); await page.mouse.move(120, 60, { steps: 4 }); await page.waitForTimeout(300); await expect(place(page)).toHaveAttribute('data-cards', '0'); await expect(place(page)).toHaveAttribute('data-up', up ?? ''); await page.mouse.up({ button: 'right' }); await expect(place(page)).toHaveAttribute('data-cards', /^[12]$/); await expect(place(page)).toHaveAttribute('data-holds', '0'); /* The keys it was on have no card any more. */ for (const key of ['KeyE', 'KeyQ']) { await page.keyboard.down(key); await page.waitForTimeout(700); await expect(place(page)).toHaveAttribute('data-holds', '0'); await page.keyboard.up(key); } await expect(place(page)).toHaveAttribute('data-life', '10');
});

test('whoever has no keys has buttons: a card, and a book that rolls; and nobody to speak with where one is alone', async ({ page, isMobile }) => {
  if (!(await arrive(page))) return; const [card, roll] = [page.getByRole('button', { name: 'Hold a card' }), page.getByRole('button', { name: 'Roll', exact: true })]; if (!isMobile) { await expect(page.locator('.duel-key')).toHaveCount(0); return; } await expect(page.locator('.duel-key')).toHaveCount(3); await expect(roll).toBeVisible(); await expect(page.locator('.talk-key')).toBeHidden();
  const boxes = await Promise.all([card, roll, page.getByRole('button', { name: 'Choose' })].map((one) => one.boundingBox())); const [a, b, c] = boxes.map((box) => box ?? { x: 0, y: 0, width: 0, height: 0 }); expect(b.y + b.height).toBeLessThanOrEqual(a.y); expect(a.y + a.height).toBeLessThanOrEqual(c.y); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); await roll.tap(); await expect(roll).not.toHaveClass(/is-held/);
});

test('who drags with the left button looks round and up into the sky, and nothing is kept for the next time', async ({ page }) => {
  if (!(await arrive(page))) return; const up = async () => Number(await place(page).getAttribute('data-up')); await expect.poll(up).toBeLessThan(10); await page.mouse.move(150, 60); await page.mouse.down(); await page.mouse.move(150, 160, { steps: 3 }); await page.mouse.move(150, 280, { steps: 3 }); await page.mouse.up(); await expect.poll(up).toBeGreaterThan(20); await expect(place(page)).toHaveAttribute('data-cards', '0');
  expect(await page.evaluate(() => [document.cookie, Object.keys(window.localStorage).length, Object.keys(window.sessionStorage).length])).toEqual(['', 0, 0]); await page.reload(); await expect(place(page)).toHaveAttribute('data-state', 'there', { timeout: 75_000 }); await expect.poll(up).toBeLessThan(10);
});

test('while the world is on its way the sparkle fills, step by step, and then it stands in the sky', async ({ page }) => {
  let come = () => {}; const held = new Promise<void>((done) => { come = done; }); await page.route(/stones-[\w-]+\.webp$/, async (route) => { await held; await route.continue(); }); await page.goto('soon/', { waitUntil: 'domcontentloaded' }); if (await page.getByText('This place needs WebGL 2').isVisible()) return;
  await expect(place(page)).toHaveAttribute('aria-busy', 'true'); await expect(page.locator('.fills')).toHaveAttribute('data-step', '1'); await expect(page.locator('.fills')).toHaveCSS('opacity', '1'); come(); await expect(place(page)).toHaveAttribute('data-state', 'there', { timeout: 75_000 }); await expect(page.locator('.fills')).toHaveCount(0); await expect(place(page)).not.toHaveAttribute('aria-busy', 'true');
});

test('where something does not come the page says so, and tries again', async ({ page }) => {
  await page.route(/stones-[\w-]+\.webp$/, (route) => route.abort()); await page.goto('soon/'); await expect(place(page)).toHaveAttribute('data-state', 'missing'); if (await page.getByText('This place needs WebGL 2').isVisible()) return;
  await expect(page.getByRole('alert')).toContainText('This place could not be loaded.'); await page.unroute(/stones-[\w-]+\.webp$/); await page.getByRole('button', { name: 'Try again' }).click(); await expect(place(page)).toHaveAttribute('data-state', 'there', { timeout: 75_000 });
});

test('the word in the last corner of the first page leads there, and the colours come along', async ({ page }) => {
  await page.goto('./?look=light-276'); const word = page.getByRole('contentinfo').getByRole('link', { name: 'Soon' }); await word.scrollIntoViewIfNeeded(); await expect(word).toBeVisible(); await word.click(); await expect(page).toHaveURL(/\/soon\/\?look=light-276$/);
  await expect(place(page)).toHaveAttribute('data-state', /there|missing/, { timeout: 75_000 }); if (await page.getByText('This place needs WebGL 2').isVisible()) return; await expect(place(page)).toHaveAttribute('data-state', 'there'); await expect(place(page)).toHaveAttribute('data-floor', 'light'); await expect(place(page)).toHaveAttribute('data-sky', 'light'); await expect(place(page)).toHaveAttribute('data-hue', '276');
});

test.describe('for whoever likes things that move', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('somebody falls out of the sparkle, is surprised, says hello, and later does something of their own', async ({ page }) => {
    if (!(await arrive(page))) return; await expect(place(page)).toHaveAttribute('data-act', 'surprise'); await expect(place(page)).toHaveAttribute('data-act', 'hello'); await expect(place(page)).toHaveAttribute('data-act', ''); await expect(place(page)).toHaveAttribute('data-act', /^(pet|love|laugh|dance|wink|think|read|wonder|write|yawn|lean|sit|cards|lie|folds|sniff|waltz|kiss|crown)$/); await page.keyboard.down('KeyW'); await expect(place(page)).toHaveAttribute('data-act', ''); await page.keyboard.up('KeyW');
  });
});
