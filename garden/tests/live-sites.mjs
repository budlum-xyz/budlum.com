/**
 * budlum.com/soon, budlum.com/garden and budlum.xyz as they are published, in a
 * browser on a desk and one on a phone. What is asked is said line by line, and
 * a picture of each step is kept in the folder that is named.
 *
 *   node garden/tests/live-sites.mjs OUT [pages] [files] [land]
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [out, ...kinds] = process.argv.slice(2); mkdirSync(out, { recursive: true }); const does = (kind) => !kinds.length || kinds.includes(kind);
const COM = process.env.COM ?? 'https://budlum.com'; const XYZ = process.env.XYZ ?? 'https://budlum.xyz';
let wrong = 0; const said = []; const tell = (ok, what, more = '') => { if (!ok) wrong += 1; const line = `${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`; said.push(line); console.log(line); };
const step = async (what, work) => { try { const more = await work(); tell(true, what, typeof more === 'string' ? more : ''); } catch (error) { tell(false, what, String(error.message).split('\n').slice(0, 3).join(' | ')); } };
const is = (found, wanted, what = '') => { if (JSON.stringify(found) !== JSON.stringify(wanted)) throw new Error(`${what} ${JSON.stringify(found)} is not ${JSON.stringify(wanted)}`); };
const SIZES = { desk: { viewport: { width: 1280, height: 800 }, locale: 'en-GB' }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'tr-TR' } };
const WORDS = { desk: { layers: 'Layers', net: 'Budlum network', garden: 'Garden', ground: 'Playground' }, phone: { layers: 'Katmanlar', net: 'Budlum ağı', garden: 'Garden', ground: 'Oyun alanı' } };

const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });

if (does('files')) {
  const get = async (path) => { const answer = await fetch(`${COM}/garden/${path}`); if (!answer.ok) throw new Error(`${path} ${answer.status}`); return Buffer.from(await answer.arrayBuffer()); };
  await step('release.json', async () => {
    const release = JSON.parse((await get('release.json')).toString()); writeFileSync(`${out}/release.json`, JSON.stringify(release, null, 2)); console.log(JSON.stringify(release).slice(0, 1500)); is(release.version, '1.5.0', 'version');
    const files = []; const walk = (one) => { if (!one || typeof one !== 'object') return; if (typeof one.file === 'string') files.push([one.file, one.sha256, one.bytes]); for (const value of Object.values(one)) walk(value); }; walk(release);
    for (const [file, sha, bytes] of files) await step(`  ${file}`, async () => { const body = await get(file.replace(/^.*\/garden\//, '').replace(/^\//, '')); const has = createHash('sha256').update(body).digest('hex'); if (sha) is(has, sha, 'sha256'); if (bytes) is(body.length, bytes, 'bytes'); return `${body.length} bytes`; }); return `${files.length} files`;
  });
  for (const arch of ['x64', 'arm64']) await step(`garden-node for ${arch}`, async () => { const body = await get(`garden-node-linux-${arch}.gz`); const sum = (await get(`garden-node-linux-${arch}.gz.sha256`)).toString().split(/\s/)[0]; is(createHash('sha256').update(body).digest('hex'), sum, 'sha256'); return `${body.length} bytes`; });
}

if (does('pages')) for (const [name, size] of Object.entries(SIZES)) {
  const context = await browser.newContext(size); const page = await context.newPage(); const faults = []; page.on('pageerror', (error) => faults.push(error.message)); let bytes = 0; page.on('requestfinished', async (one) => { try { const { responseBodySize, responseHeadersSize } = await one.sizes(); bytes += responseBodySize + responseHeadersSize; } catch { /* It is gone. */ } });
  const press = (what) => (size.hasTouch ? what.tap({ timeout: 60_000 }) : what.click({ timeout: 60_000 })); const shot = (what) => page.screenshot({ path: `${out}/${name}-${what}.png`, timeout: 120_000 }); const words = WORDS[name]; const world = page.locator('.soon');
  await step(`${name}: /soon opens and somebody stands there`, async () => { await page.goto(`${COM}/soon/`); await page.waitForSelector('.soon[data-state="there"]', { timeout: 180_000 }); await shot('soon'); if (bytes > 1_250_000) throw new Error(`${bytes} bytes`); return `${bytes} bytes`; });
  await step(`${name}: nobody else is there, and nothing but the ground`, async () => { is(await world.locator('.name').count(), 0, 'names'); is(await page.locator('.door-book, .play-book').count(), 0, 'books'); });
  await step(`${name}: the layers, three eyes and the search`, async () => { await press(page.getByRole('button', { name: words.layers })); await page.waitForTimeout(900); is(await page.locator('.layer').evaluateAll((all) => all.map((one) => [one.textContent.trim(), (one.getAttribute('aria-checked') ?? one.dataset.open) === 'true'])), [[words.net, false], [words.garden, false], [words.ground, true]], 'eyes'); is(await page.locator('.seek input').count(), 1, 'search'); await shot('layers'); });
  await step(`${name}: whoever is not connected is led to Garden`, async () => { await press(page.getByRole('switch', { name: words.garden, exact: true })); const way = page.locator('a[href*="invite=budlum-com-plays"]').first(); await way.waitFor({ timeout: 30_000 }); await page.waitForTimeout(700); await shot('connect'); return `${await way.textContent()} -> ${await way.getAttribute('href')}`; });
  await step(`${name}: they walk`, async () => { await page.goto(`${COM}/soon/`); await page.waitForSelector('.soon[data-state="there"]', { timeout: 180_000 }); const before = await world.getAttribute('data-at'); if (size.hasTouch) { const hand = await context.newCDPSession(page); const pad = await page.locator('.soon .pad').first().boundingBox(); const [x, y] = [pad.x + pad.width / 2, pad.y + pad.height * 0.2]; await hand.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await page.waitForTimeout(2500); await hand.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else { await page.keyboard.down('w'); await page.waitForTimeout(2500); await page.keyboard.up('w'); } const after = await world.getAttribute('data-at'); if (before === after) throw new Error(`still at ${after}`); await shot('walks'); return `${before} -> ${after}`; });
  await step(`${name}: /garden`, async () => { await page.goto(`${COM}/garden/`); await page.waitForTimeout(2500); await shot('garden'); return (await page.title()); });
  tell(!faults.length, `${name}: nothing went wrong in the page`, faults.join(' | ')); await context.close();
}

if (does('land')) for (const [name, size] of Object.entries(SIZES)) {
  const context = await browser.newContext(size); const page = await context.newPage(); const faults = []; page.on('pageerror', (error) => faults.push(error.message)); const shot = (what) => page.screenshot({ path: `${out}/${name}-xyz-${what}.png`, timeout: 120_000 }); const turkish = size.locale === 'tr-TR'; const wallet = page.locator('.sheet.is-wallet:not([data-leaves])');
  await step(`${name}: budlum.xyz, and what it says of the network`, async () => { await page.goto(`${XYZ}/`); await page.waitForTimeout(6000); await shot('land'); const body = await page.evaluate(() => document.body.innerText); if (/örnek ağ|example network/i.test(body)) throw new Error('it is called an example network'); return (await page.locator('.tells').allTextContents()).join(' ') || 'it has a network'; });
  await step(`${name}: an example wallet says so`, async () => { await page.goto(`${XYZ}/#wallet/ayaz.example`); await wallet.waitFor({ timeout: 30_000 }); await page.waitForTimeout(1200); const title = await wallet.locator('.with-it').first().textContent(); is(title, turkish ? 'Ayaz(örnek cüzdan)' : 'Ayaz(example wallet)'); is(await wallet.getByRole('link').count(), 0, 'links'); await shot('example'); return title; });
  await step(`${name}: the market has no price for show`, async () => { await page.goto(`${XYZ}/#market`); await page.waitForTimeout(2500); await shot('market'); const text = await page.locator('.page').innerText(); if (/\b120\b/.test(text)) throw new Error('120 is there'); });
  await step(`${name}: nor does the swap`, async () => { await page.goto(`${XYZ}/#participation`); await page.waitForTimeout(2500); await shot('participation'); const text = await page.locator('.page').innerText(); if (/1[.,]?200/.test(text)) throw new Error('1200 is there'); });
  tell(!faults.length, `${name}: nothing went wrong on budlum.xyz`, faults.join(' | ')); await context.close();
}
await browser.close(); writeFileSync(`${out}/said.txt`, `${said.join('\n')}\n`); process.exit(wrong ? 1 : 0);
