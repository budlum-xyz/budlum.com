#!/usr/bin/env node
/**
 * The desktop app's icons, from the drawings the page and the phone have.
 *
 *   node scripts/garden-desktop-icons.mjs
 *
 * The app's own icon is the launcher's: the flower of four on the green, as
 * scripts/garden-drawing.mjs wrote it for Android. Each system gets it in its
 * own shape: on a Mac inside the margin its Dock expects, elsewhere as large
 * as the paper. The sign beside the clock is the sparkle, its lines while the
 * garden is off and full while it is on, for a Mac in black alone, which the
 * system colours itself.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { SIGNS, SPARKLE } from '../src/own/signs.ts';

const site = fileURLToPath(new URL('../', import.meta.url));
const drawn = (name) => readFileSync(`${site}garden/android/app/src/main/res/drawable/${name}.xml`, 'utf8');
const said = (text, name) => new RegExp(`android:${name}="([^"]*)"`).exec(text)?.[1] ?? '';
const ink = (argb) => `#${argb.slice(3)}`;

/** The flower of the launcher, on a paper of 108. */
const flower = [...drawn('ic_launcher_garden').matchAll(/<path ([^>]*?)(?:\/>|>([\s\S]*?)<\/path>)/g)].map(([, own, inside = ''], i) => {
  const stops = [...inside.matchAll(/<item [^>]*>/g)].map(([item]) => `<stop offset="${said(item, 'offset')}" stop-color="${ink(said(item, 'color'))}"/>`).join('');
  const line = said(own, 'strokeColor'); const edge = line ? ` stroke="${ink(line)}" stroke-width="${said(own, 'strokeWidth')}" stroke-linejoin="round"` : '';
  const fill = stops ? `url(#p${i})` : ink(said(own, 'fillColor'));
  return `${stops ? `<linearGradient id="p${i}" gradientUnits="userSpaceOnUse" x1="${said(inside, 'startX')}" y1="${said(inside, 'startY')}" x2="${said(inside, 'endX')}" y2="${said(inside, 'endY')}">${stops}</linearGradient>` : ''}<path d="${said(own, 'pathData')}" fill="${fill}"${edge}/>`;
}).join('');
const ground = drawn('ic_launcher_ground');
/** On a paper of 1024: a cube with soft corners `side` wide, and the flower `part` of it. */
const icon = (side, round, part) => { const at = (1024 - side) / 2; const k = (side * part) / 54; const f = 512 - 54 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ink(said(ground, 'startColor'))}"/><stop offset="1" stop-color="${ink(said(ground, 'endColor'))}"/></linearGradient><rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}" fill="url(#g)"/><g transform="translate(${f} ${f}) scale(${k})">${flower}</g></svg>`; };
const MAC = icon(824, 185, 0.7); const OTHER = icon(1024, 210, 0.74);
/** The sparkle as a sign beside the clock: its lines, or its body. */
const sign = (on, colour) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 92 92"><path d="${on ? SPARKLE : SIGNS.sparkle.rest}" fill="${colour}" fill-rule="evenodd"${on ? '' : ` stroke="${colour}" stroke-width="2.4"`}/></svg>`;

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const page = await browser.newPage();
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ omitBackground: true, type: 'png' });
}
/** Windows' and the Mac's own files hold pictures of several sizes, as PNG. */
function ico(all) {
  const head = Buffer.alloc(6 + 16 * all.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(all.length, 4); let at = head.length;
  all.forEach(([size, data], i) => { const o = 6 + 16 * i; head[o] = size % 256; head[o + 1] = size % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(data.length, o + 8); head.writeUInt32LE(at, o + 12); at += data.length; });
  return Buffer.concat([head, ...all.map(([, data]) => data)]);
}
function icns(all) {
  const parts = all.map(([kind, data]) => { const head = Buffer.alloc(8); head.write(kind, 'latin1'); head.writeUInt32BE(data.length + 8, 4); return Buffer.concat([head, data]); });
  const head = Buffer.alloc(8); head.write('icns', 'latin1'); head.writeUInt32BE(8 + parts.reduce((sum, one) => sum + one.length, 0), 4); return Buffer.concat([head, ...parts]);
}
const put = (name, data) => { writeFileSync(`${site}garden/desktop/icons/${name}`, data); console.log(`${name}: ${data.length} bytes`); };
for (const [name, size] of [['32x32.png', 32], ['128x128.png', 128], ['128x128@2x.png', 256], ['icon.png', 512]]) put(name, await png(OTHER, size));
const windows = []; for (const size of [16, 20, 24, 32, 40, 48, 64, 256]) windows.push([size, await png(OTHER, size)]); put('icon.ico', ico(windows));
const mac = []; for (const [kind, size] of [['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]]) mac.push([kind, await png(MAC, size)]); put('icon.icns', icns(mac));
for (const on of [false, true]) { put(`tray-${on ? 'on' : 'off'}.png`, await png(sign(on, '#98ae89'), 32)); put(`tray-mac-${on ? 'on' : 'off'}.png`, await png(sign(on, '#000000'), 44)); }
await browser.close();
