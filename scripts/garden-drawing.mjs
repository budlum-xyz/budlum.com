#!/usr/bin/env node
/**
 * What the app shows is drawn by the page's own drawing (src/own).
 *
 *   node scripts/garden-drawing.mjs          writes the app's pictures
 *   node scripts/garden-drawing.mjs --check  says whether they are current
 *
 * The app draws its garden itself, with the same rules in Kotlin
 * (com.budlum.garden.drawing). The outlines it draws with are written here
 * for it, taken from the page's, and so is what it cannot draw while it runs:
 * the icons and the wordmark. The last is a sheet of drawings that the app's
 * own test holds against what its Kotlin draws: the two stay one drawing.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paints } from '../src/own/colour.ts';
import { flower, LEAF, MIDDLE, PETAL } from '../src/own/flower.ts';
import { FLOWER, spots } from '../src/own/ground.ts';
import { FACE, land, LAYERS } from '../src/own/land.ts';
import { laid, Living } from '../src/own/living.ts';
import { meadow, stands } from '../src/own/meadow.ts';
import { SPARK_PATH } from '../src/own/signs.ts';
import { GREEN, hsl, tones } from '../src/own/tones.ts';

const site = fileURLToPath(new URL('../', import.meta.url));
const app = `${site}garden/android/app/src/`;
const HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Written by scripts/garden-drawing.mjs from src/own. -->\n';
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"';
const n = (value, places = 2) => { const r = Math.round(value * 10 ** places) / 10 ** places; return Object.is(r, -0) ? '0' : String(r); };
const inks = paints(GREEN, 'light'); const solid = (hex) => `#FF${hex.slice(1).toUpperCase()}`;

/** An arc of a path as curves of a quarter or less, each as its two handles and its end. */
function bent([x1, y1], rx, ry, large, sweep, [x2, y2]) {
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2]; const grow = Math.max(1, Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2)); const [a, b] = [rx * grow, ry * grow];
  const under = (a * b) ** 2 - (a * dy) ** 2 - (b * dx) ** 2; const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, under / ((a * dy) ** 2 + (b * dx) ** 2)));
  const [cx, cy] = [(k * a * dy) / b + (x1 + x2) / 2, (-k * b * dx) / a + (y1 + y2) / 2]; const from = Math.atan2((y1 - cy) / b, (x1 - cx) / a); let turn = Math.atan2((y2 - cy) / b, (x2 - cx) / a) - from;
  if (sweep && turn < 0) turn += 2 * Math.PI; if (!sweep && turn > 0) turn -= 2 * Math.PI;
  const count = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9)); const step = turn / count; const h = (4 / 3) * Math.tan(step / 4); const out = [];
  for (let i = 0; i < count; i++) {
    const [p, q] = [from + i * step, from + (i + 1) * step]; const on = (w) => [cx + a * Math.cos(w), cy + b * Math.sin(w)]; const [s, e] = [on(p), on(q)];
    out.push([s[0] - h * a * Math.sin(p), s[1] + h * b * Math.cos(p)], [e[0] + h * a * Math.sin(q), e[1] - h * b * Math.cos(q)], i === count - 1 ? [x2, y2] : e);
  }
  return out;
}
/** A path as rings of points: the first, then three for every curve, whatever it was written with. */
function rings(d) {
  const out = []; let ring = null; let at = [0, 0]; let command = ''; const words = d.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+)(?:e-?\d+)?/g) ?? []; let i = 0; const next = () => Number(words[i++]);
  const straight = (to) => { ring.points.push([at[0] + (to[0] - at[0]) / 3, at[1] + (to[1] - at[1]) / 3], [to[0] - (to[0] - at[0]) / 3, to[1] - (to[1] - at[1]) / 3], to); at = to; };
  while (i < words.length) {
    if (/[a-zA-Z]/.test(words[i])) command = words[i++]; const own = command === command.toLowerCase(); const [ox, oy] = own ? at : [0, 0]; const point = () => [ox + next(), oy + next()];
    switch (command.toUpperCase()) {
      case 'M': at = point(); ring = { points: [at], open: true }; out.push(ring); command = own ? 'l' : 'L'; break;
      case 'L': straight(point()); break;
      case 'H': straight([ox + next(), at[1]]); break;
      case 'V': straight([at[0], oy + next()]); break;
      case 'C': { const [a, b, c] = [point(), point(), point()]; ring.points.push(a, b, c); at = c; break; }
      case 'A': { const [rx, ry] = [next(), next()]; next(); const [large, sweep] = [next(), next()]; const to = point(); ring.points.push(...bent(at, rx, ry, large, sweep, to)); at = to; break; }
      case 'Z': ring.open = false; at = ring.points[0]; break;
      default: throw new Error(`${command} in ${d.slice(0, 40)}`);
    }
  }
  return out;
}
const numbers = (points, places) => points.map(([x, y]) => `${n(x, places)} ${n(y, places)}`).join(' ');

/** The outlines themselves, as the Kotlin of the app reads them: numbers in pairs, and a Z behind every ring. */
const written = (d) => rings(d).map(({ points }) => `${numbers(points, 1)}Z`).join('');
const constant = (about, name, value) => `/** ${about} */\ninternal const val ${name} =\n${value.match(/.{1,120}(?:[ Z]|$)/g).map((line, i, all) => `    "${line}"${i === all.length - 1 ? '' : ' +'}`).join('\n')}\n`;
const outlines = [
  'package com.budlum.garden.drawing\n\n/* Written by scripts/garden-drawing.mjs from src/own: the outlines everything here is drawn with. */\n',
  constant('Half a petal, from where it leaves the next one to its tip.', 'PETAL', numbers(PETAL, 4)),
  constant('The left leaf, from the stem over its upper edge and back below.', 'LEAF', numbers(LEAF, 4)),
  constant('The middle of a flower, a sparkle.', 'MIDDLE', numbers(MIDDLE, 4)),
  constant('The face every layer has.', 'FACE', written(FACE)),
  ...LAYERS.flatMap((layer) => [constant(`The ${layer.name}, all of it.`, `${layer.name.toUpperCase()}_BODY`, written(layer.body)), constant(`What is drawn on the ${layer.name}.`, `${layer.name.toUpperCase()}_MARK`, written(layer.mark))]),
  constant('The four petals of a cell, 184 wide.', 'CELL', written(FLOWER)),
].join('\n');

const vector = (width, height, [w, h], body, more = '') => `${HEAD}<vector ${NS}${more} android:width="${width}dp" android:height="${height}dp" android:viewportWidth="${w}" android:viewportHeight="${h}">\n${body}\n</vector>\n`;
/** One shape as a path of a vector drawable, its wash inside it. */
function drawable({ d, fill, line, wide }) {
  const stroke = line ? ` android:strokeColor="${solid(inks[line])}" android:strokeWidth="${n(wide)}" android:strokeLineCap="round" android:strokeLineJoin="round"` : ''; const data = ` android:pathData="${d}"`;
  if (!fill) return `<path${stroke}${data} />`; if (typeof fill === 'string') return `<path android:fillColor="${solid(inks[fill])}"${stroke}${data} />`;
  const { from, to, stops } = fill;
  return `<path${stroke}${data}><aapt:attr name="android:fillColor"><gradient android:type="linear" android:startX="${n(from[0])}" android:startY="${n(from[1])}" android:endX="${n(to[0])}" android:endY="${n(to[1])}">${stops.map(([at, ink]) => `<item android:offset="${at}" android:color="${solid(inks[ink])}" />`).join('')}</gradient></aapt:attr></path>`;
}
/** The launcher icon: the flower of the garden seen from the front, on the green of the ring, inside the circle no launcher cuts. */
const PART = 10; const head = flower({ x: 54 * PART, y: (54 + 1.42 * 28) * PART, size: 28 * PART }).filter((one) => /^(?:petal|heart)/.test(one.name));
const group = (body) => `    <group android:scaleX="${1 / PART}" android:scaleY="${1 / PART}">\n        ${body.join('\n        ')}\n    </group>`;
const icon = vector(108, 108, [108, 108], group(head.map((one) => drawable(one.line ? { ...one, wide: one.wide * 1.6 } : one))), ' xmlns:aapt="http://schemas.android.com/aapt"');
/** In one colour: its lines, and the middle whole. */
const mono = vector(108, 108, [108, 108], group(head.filter((one) => one.name !== 'petal').map((one) => (one.line
  ? `<path android:strokeColor="#FFFFFFFF" android:strokeWidth="${n(one.wide * 3)}" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="${one.d}" />` : `<path android:fillColor="#FFFFFFFF" android:pathData="${one.d}" />`))));
const ground = `${HEAD}<shape ${NS} android:shape="rectangle">\n    <gradient android:angle="270" android:startColor="${solid(tones(GREEN, 'light').m7)}" android:endColor="${solid(tones(GREEN, 'light').m6)}" />\n</shape>\n`;
/** The sparkle alone, for the status bar. */
const small = vector(24, 24, [100, 100], `    <path android:fillColor="#FFFFFFFF" android:pathData="${SPARK_PATH}" />`);
/** The wordmark, line for line as the design file gives it; a circle is two arcs to Android. */
const mark = readFileSync(`${site}public/assets/wordmark.svg`, 'utf8'); const [, wide, high] = /viewBox="0 0 (\d+) (\d+)"/.exec(mark);
const wordmark = vector(n((wide / high) * 14), 14, [wide, high], [...mark.matchAll(/<(?:path|circle) ([^>]*)\/>/g)].map(([, more]) => {
  const said = (name) => new RegExp(`(?:^| )${name}="([^"]+)"`).exec(more)?.[1]; const [fill, stroke, r] = [said('fill'), said('stroke'), Number(said('r'))]; const y = said('cy');
  const d = said('d') ?? `M${said('cx') - r} ${y}A${r} ${r} 0 1 1 ${Number(said('cx')) + r} ${y}A${r} ${r} 0 1 1 ${said('cx') - r} ${y}Z`;
  return `    <path${fill ? ` android:fillColor="${solid(fill)}"` : ''}${stroke ? ` android:strokeColor="${solid(stroke)}" android:strokeWidth="${said('stroke-width')}"${said('stroke-linecap') ? ' android:strokeLineCap="round"' : ''}` : ''} android:pathData="${d}" />`;
}).join('\n'));

/** Drawings of every kind, a shape to a line: what it is called, its paints, its line, how much of it is there, its outline. */
function sheet() {
  const out = []; const some = (count) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, here: i % 3 !== 2 }));
  const wash = (fill) => (!fill ? '-' : typeof fill === 'string' ? fill : `${fill.stops.map(([at, ink]) => `${ink}@${n(at)}`).join(' ')} ${numbers([fill.from, fill.to], 1)}`);
  const say = (what, shapes) => { for (const one of shapes) out.push([what, one.name, wash(one.fill), one.line ? `${one.line} ${n(one.wide)}` : '-', n(one.alpha ?? 1), rings(one.d).map((ring) => `${numbers(ring.points, 1)}${ring.open ? '' : 'Z'}`).join('')].join('|')); };
  say('land', land()); say('land growing', land(laid(700)));
  for (const pose of [{ open: 1 }, { open: 1, grown: 0.3 }, { open: 1, grown: 0.62 }, { open: 0.5, side: 20 }, { open: 0, turn: 12 }, { open: 0.86, side: -38, nod: 14, lean: 0.09, tall: 1.8 }]) say(`flower ${Object.entries(pose).flat().join(' ')}`, flower({ x: 1000, y: 900, size: 260, ...pose }));
  for (const count of [0, 1, 2, 3, 4, 5, 9, 18]) for (const one of stands(count)) out.push(`stand ${count}|${['x', 'y', 'size', 'tall', 'side', 'nod', 'turn'].map((key) => n(one[key])).join(' ')}`);
  // The same garden through half a minute: it grows, somebody leaves for a while, two talk, and one goes for good.
  const living = new Living(); const told = (now) => out.push(...living.beings(now).map((one) => `living ${now}|${['x', 'y', 'size', 'tall', 'lean', 'side', 'nod', 'turn', 'open', 'grown'].map((key) => n(one[key])).join(' ')}`));
  living.set(some(4), 0, false, 740); for (const now of [400, 900, 1500, 2200, 3000]) told(now); living.set(some(4).map((one) => ({ ...one, here: one.id !== 'p1' })), 3100, false); for (let now = 3200; now < 24000; now += 800) told(now);
  living.set(some(3), 24000, false); for (const now of [24300, 25000, 25600, 26200]) told(now);
  say('meadow', meadow(living.beings(26300), { stone: 0, soil: 0, grass: 0 }));
  spots(16, 36, [[1, 2, 15, 32]]).forEach((edge, i) => edge.forEach((one) => out.push(`spot ${i}|${one.column} ${one.row} ${n(one.near)}`)));
  for (const where of ['light', 'dark', 'colored']) for (const hue of [96, 276]) for (const [ink, colour] of Object.entries(paints(hue, where)).sort()) out.push(`paint ${where} ${hue} ${ink}|${colour}`);
  for (const [hue, s, l] of [[96, 18.6, 61], [272, 18.6, 61], [-14, 26, 10], [348, 30, 86]]) out.push(`hsl ${hue} ${s} ${l}|${hsl(hue, s, l)}`);
  return `${out.join('\n')}\n`;
}

const files = {
  'main/res/drawable/wordmark.xml': wordmark, 'main/res/drawable/ic_notification.xml': small,
  'main/res/drawable/ic_launcher_garden.xml': icon, 'main/res/drawable/ic_launcher_mono.xml': mono, 'main/res/drawable/ic_launcher_ground.xml': ground,
  'main/java/com/budlum/garden/drawing/Outlines.kt': outlines, 'test/resources/drawing.txt': sheet(),
};
const check = process.argv.includes('--check'); let stale = 0;
for (const [name, wanted] of Object.entries(files)) {
  if (!check) { mkdirSync(dirname(app + name), { recursive: true }); writeFileSync(app + name, wanted); continue; }
  let there = ''; try { there = readFileSync(app + name, 'utf8'); } catch { /* reported below */ }
  if (there !== wanted) { console.error(`${name} is not what the drawing gives: run node scripts/garden-drawing.mjs`); stale += 1; }
}
if (stale > 0) process.exit(1);
