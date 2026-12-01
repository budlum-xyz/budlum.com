import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const asset = async (name, mime) => `data:${mime};base64,${(await readFile(resolve(root, 'public/assets', name))).toString('base64')}`;
const [pattern, art, wordmark, headline, emblem, cultivate] = await Promise.all([
  asset('grid-idle.png', 'image/png'), asset('hero-art-1536.webp', 'image/webp'),
  asset('wordmark.svg', 'image/svg+xml'), asset('headline.svg', 'image/svg+xml'),
  asset('emblem.webp', 'image/webp'), asset('grow-cultivate.webp', 'image/webp'),
]);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html><head><style>
    *{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:#060705}
    .pattern{position:absolute;inset:0;background:url('${pattern}') top left/18.75px 18.75px;opacity:1}
    .art{position:absolute;left:-60px;top:68px;width:1320px;height:auto}
    .wordmark{position:absolute;left:52px;top:42px;width:190px}
    .emblem{position:absolute;right:52px;top:38px;width:87px}
    .headline{position:absolute;left:160px;top:130px;width:880px}
    .bottom{position:absolute;inset:480px 0 0;background:linear-gradient(transparent,#060705 85%)}
    .cultivate{position:absolute;left:52px;bottom:46px;width:280px}
    .domain{position:absolute;right:54px;bottom:48px;color:#e7eadf;font:22px Arial,sans-serif;letter-spacing:.02em}
  </style></head><body><div class="pattern"></div><img class="art" src="${art}" alt=""/><img class="wordmark" src="${wordmark}" alt="Budlum"/><img class="emblem" src="${emblem}" alt=""/><img class="headline" src="${headline}" alt="Consensus of consensuses"/><div class="bottom"></div><img class="cultivate" src="${cultivate}" alt="Grow and cultivate"/><div class="domain">budlum.com</div></body></html>`);
  await page.locator('img').evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
  await mkdir(resolve(root, 'public/assets'), { recursive: true });
  await page.screenshot({ path: resolve(root, 'public/assets/budlum-com-social.png') });
  console.log('Created budlum.com social image from the original artwork and supplied grid tile.');
} finally { await browser.close(); }
