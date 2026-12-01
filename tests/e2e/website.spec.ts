import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('landing uses loaded original assets and semantic navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveTitle('Budlum · Consensus of consensuses');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Consensus of consensuses');
  await expect(page.getByRole('link', { name: 'Docs', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Grow and cultivate. Explore Garden.' })).toBeVisible();
  await expect.poll(() => page.locator('img').evaluateAll((images) => images.every((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('menu can be opened, navigated, and dismissed with Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close navigation' })).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeFocused();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Documentation' }).click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Start small.');
});

test('Docs and Garden are actual navigable React pages', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Docs', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Separate networks. Real nodes.' })).toBeVisible();
  await page.getByRole('link', { name: 'View the live Garden observations' }).click();
  await expect(page).toHaveURL(/\/garden$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('A little world.');
  await expect(page.getByText('This is not a public testnet or a multi-machine deployment.', { exact: false })).toBeVisible();
});

test('missing live service is reported honestly and refresh is usable', async ({ page }) => {
  // This fixture tests the error UI only. It is not Garden verification evidence.
  await page.route('**/api/garden', (route) => route.fulfill({
    status: 503, contentType: 'application/json',
    body: JSON.stringify({ available: false, reason: 'The test lab is stopped.', updatedAt: null, topology: 'Test fixture', hosts: [], checks: [] }),
  }));
  await page.goto('/garden');
  await expect(page.getByRole('alert')).toContainText('No live result is being claimed.');
  await expect(page.getByRole('alert')).toContainText('The test lab is stopped.');
  await expect(page.getByText('Garden is running', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
});

test('keyboard skip navigation and unknown routes work', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main-content$/);
  await page.goto('/not-a-page');
  await expect(page).toHaveTitle('Page not found · Budlum');
  await page.getByRole('link', { name: 'Return home' }).click();
  await expect(page).toHaveURL('/');
});

test('landing and documentation satisfy automated accessibility checks', async ({ page }) => {
  for (const route of ['/', '/docs']) {
    await page.goto(route);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations).toEqual([]);
  }
});

test('reduced motion, mobile sizing, and direct page loads work', async ({ page }) => {
  for (const path of ['/', '/docs', '/garden']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.goto('/');
  const transition = await page.locator('.cultivate-link').evaluate((element) => getComputedStyle(element).transitionDuration);
  expect(Number.parseFloat(transition)).toBeLessThan(0.01);
  const flower = await page.getByRole('button', { name: 'Open navigation' }).boundingBox();
  expect(flower?.width).toBeGreaterThanOrEqual(44);
  expect(flower?.height).toBeGreaterThanOrEqual(44);
});

test('live Garden observation is genuinely fresh when the lab is required', async ({ page, request }) => {
  test.skip(!process.env.GARDEN_REQUIRE_LIVE, 'Enable only for an actual running Garden lab; never use a fixture here.');
  const response = await request.get('/api/garden');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.available).toBe(true);
  expect(body.hosts).toHaveLength(3);
  expect(new Set(body.hosts.map((host: { namespace: string }) => host.namespace)).size).toBe(3);
  expect(body.hosts.every((host: { reachable: boolean; status: string }) => host.reachable && host.status === 'Active')).toBe(true);
  expect(body.checks.length).toBeGreaterThanOrEqual(8);
  expect(body.checks.every((check: { passed: boolean }) => check.passed)).toBe(true);
  expect(Date.now() - Date.parse(body.updatedAt)).toBeLessThan(20_000);
  await page.goto('/garden');
  await expect(page.getByText('Garden is running', { exact: true })).toBeVisible();
  await expect(page.locator('.host-card')).toHaveCount(3);
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations).toEqual([]);
});
