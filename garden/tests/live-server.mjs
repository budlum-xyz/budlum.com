/**
 * budlum.xyz as it is published, for somebody who has no Garden: the page asks
 * the server that one line has just set up on this machine, which stands on the
 * testnet itself. Only the name is another one here.
 *
 *   node garden/tests/live-server.mjs OUT
 */
import { mkdirSync } from 'node:fs';
import { chromium, request } from '@playwright/test';

const [out] = process.argv.slice(2); mkdirSync(out, { recursive: true }); const HERE = process.env.HERE ?? 'https://localhost'; const XYZ = process.env.XYZ ?? 'https://budlum.xyz';
const asks = await request.newContext({ ignoreHTTPSErrors: true }); const get = async (path) => { const answer = await asks.get(`${HERE}${path}`); if (!answer.ok()) throw new Error(`${path} ${answer.status()}`); return answer.json(); };
const status = await get('/v1/status'); console.log('status', JSON.stringify(status)); const cubes = []; for (let x = -450; x < 450; x += 150) for (let y = -450; y < 450; y += 150) cubes.push(...(await get(`/v1/land?left=${x}&right=${x + 149}&low=${y}&high=${y + 149}`)).cubes); console.log(`${cubes.length} cubes`, JSON.stringify(cubes.slice(0, 4))); if (!status.month || !cubes.length) throw new Error('nobody is there');
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--no-sandbox'] }); const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-GB' }); const page = await context.newPage();
await page.route('https://api.budlum.xyz/**', async (route) => { const one = route.request(); const { pathname, search } = new URL(one.url()); if (pathname === '/v1/live') { await route.abort(); return; } const answer = await asks.fetch(`${HERE}${pathname}${search}`, { method: one.method(), headers: { 'content-type': 'application/json' }, ...(one.postData() ? { data: one.postData() } : {}) }); await route.fulfill({ status: answer.status(), headers: { ...answer.headers(), 'access-control-allow-origin': '*' }, body: await answer.body() }); });
const wallet = page.locator('.sheet.is-wallet:not([data-leaves])'); const who = cubes.find((one) => one.address) ?? cubes[0];
await page.goto(`${XYZ}/#wallet/${who.address}`); await wallet.waitFor({ timeout: 40_000 }); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/real-wallet.png` }); const text = (await wallet.innerText()).replace(/\s+/g, ' ').replaceAll('\u2212', '-'); console.log('real wallet:', text.slice(0, 300)); if (/example wallet/.test(text)) throw new Error('somebody real is called an example'); if (!text.includes(`x ${who.x < 0 ? who.x : who.x + 1} y ${who.y < 0 ? who.y : who.y + 1}`)) throw new Error('they stand somewhere else');
if (await page.locator('.tells').count()) throw new Error('the page says that there is no network');
await page.goto(`${XYZ}/#wallet/ayaz.example`); await page.waitForTimeout(2000); const other = (await wallet.innerText()).replace(/\s+/g, ' '); if (!/example wallet/.test(other)) throw new Error(`an example does not say so: ${other}`); await page.screenshot({ path: `${out}/example-beside.png` }); console.log('ok'); await browser.close(); await asks.dispose();
