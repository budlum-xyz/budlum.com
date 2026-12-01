import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const output = resolve(process.argv[2] || '.runtime/screenshots');
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, path, width, height] of [
    ['home-desktop', '/', 1440, 1000],
    ['home-mobile', '/', 390, 844],
    ['garden-desktop', '/garden', 1440, 1000],
    ['docs-desktop', '/docs', 1440, 1000],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await page.goto((process.env.WEBSITE_URL || 'http://127.0.0.1:5173') + path);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('img').evaluateAll((images) => Promise.all(images.map((image) => image.decode().catch(() => {}))));
    if (path === '/garden') await page.getByRole('button', { name: 'Refresh status' }).waitFor();
    await page.screenshot({ path: resolve(output, name + '.png'), fullPage: true });
    console.log(`${name}: ${width}×${height}, saved`);
    await page.close();
  }
} finally { await browser.close(); }
