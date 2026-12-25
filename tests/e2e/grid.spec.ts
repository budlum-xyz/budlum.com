import { test, expect } from '@playwright/test';

async function metrics(page: import('@playwright/test').Page) {
  return page.locator('.interactive-grid').evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      size: parseFloat(style.backgroundSize), offsetX: parseFloat(style.backgroundPositionX) };
  });
}

test('the supplied tiles are used without a DOM node per cell', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(new URL(request.url()).pathname));
  await page.goto('./');
  const grid = page.locator('.interactive-grid');
  await expect(grid).toHaveCSS('background-image', /grid-idle\.png/);
  await expect(page.locator('.grid-highlight')).toHaveCSS('background-image', /grid-hover\.png/);
  await expect(grid.locator(':scope > *')).toHaveCount(1);
  await expect(grid).toHaveAttribute('aria-hidden', 'true');
  await expect(grid).toHaveCSS('pointer-events', 'none');
  await expect(page.locator('.grid-highlight')).toHaveCSS('pointer-events', 'none');
  expect(requested).not.toContain('/assets/pattern.webp');
});

test('mouse input changes one aligned cell while touch leaves the texture quiet', async ({ page, isMobile }) => {
  await page.goto('./');
  const highlight = page.locator('.grid-highlight');
  if (isMobile) {
    await page.touchscreen.tap(100, 110);
    await expect(highlight).toHaveAttribute('data-active', 'false');
    await expect(highlight).toHaveCSS('display', 'none');
    return;
  }
  await page.mouse.move(506, 101);
  await expect(highlight).toHaveAttribute('data-cell', '22:4');
  await expect(highlight).toHaveCSS('opacity', '1');
  const rectangle = await highlight.boundingBox();
  expect(rectangle?.x).toBeCloseTo(495, 1);
  expect(rectangle?.y).toBeCloseTo(90, 1);
  const style = await highlight.getAttribute('style');
  await page.mouse.move(510, 104);
  await expect(highlight).toHaveAttribute('data-cell', '22:4');
  await expect(highlight).toHaveAttribute('style', style!);
  await page.mouse.move(530, 101);
  await expect(highlight).toHaveAttribute('data-cell', '23:4');
  await expect(page.locator('.grid-highlight[data-active="true"]')).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(highlight).toHaveAttribute('data-active', 'false');
});

test('the highlight visibly replaces the original cell, rather than only changing an attribute', async ({ page, isMobile }) => {
  await page.goto('./');
  await page.evaluate(() => document.fonts.ready);
  await page.locator('img').evaluateAll((images) => Promise.all(images.map((image) => image instanceof HTMLImageElement && image.offsetParent !== null ? image.decode() : Promise.resolve())));
  if (isMobile) {
    await expect(page.locator('.interactive-grid')).toBeVisible();
    await expect(page.locator('.grid-highlight')).toHaveCSS('display', 'none');
    return;
  }
  const clip = { x: 495, y: 90, width: 23, height: 23 };
  const before = await page.screenshot({ clip });
  await page.mouse.move(506, 101);
  await expect(page.locator('.grid-highlight')).toHaveCSS('opacity', '1');
  const after = await page.screenshot({ clip });
  expect(after.equals(before)).toBe(false);
});

test('grid geometry stays aligned through compact resizing and page scrolling', async ({ page, isMobile }) => {
  await page.goto('./');
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const expectedSize = width * (width <= 600 ? 1.9 : 1) / 64;
    await expect.poll(async () => (await metrics(page)).size).toBeCloseTo(expectedSize, 2);
    const grid = await metrics(page);
    expect(grid.offsetX).toBeCloseTo(width <= 600 ? -width * 0.45 : 0, 1);
    if (!isMobile) {
      const x = width * 0.42;
      const y = 110;
      await page.mouse.move(x, y);
      await expect(page.locator('.grid-highlight')).toHaveAttribute('data-active', 'true');
      const previous = await page.locator('.grid-highlight').getAttribute('data-cell');
      await page.evaluate(() => window.scrollTo(0, 120));
      await expect(page.locator('.grid-highlight')).not.toHaveAttribute('data-cell', previous!);
      const active = await page.locator('.grid-highlight').boundingBox();
      expect(active!.x).toBeLessThanOrEqual(x + 0.1);
      expect(active!.x + active!.width).toBeGreaterThan(x - 0.1);
      expect(active!.y).toBeLessThanOrEqual(y + 0.1);
      expect(active!.y + active!.height).toBeGreaterThan(y - 0.1);
      await page.evaluate(() => window.scrollTo(0, 0));
    }
  }
});

test('leaving the background hides the active cell without blocking navigation', async ({ page, isMobile }) => {
  await page.goto('./');
  if (!isMobile) {
    await page.mouse.move(506, 101);
    await expect(page.locator('.grid-highlight')).toHaveAttribute('data-active', 'true');
    await page.locator('footer').hover();
    await expect(page.locator('.grid-highlight')).toHaveAttribute('data-active', 'false');
  }
  await page.getByRole('banner').getByRole('link', { name: 'Docs', exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Build with Budlum');
  await expect(page.locator('.interactive-grid')).toHaveCount(0);
});
