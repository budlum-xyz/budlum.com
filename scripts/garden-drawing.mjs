#!/usr/bin/env node
/**
 * What the app shows is drawn by the page's own drawing (src/drawing).
 *
 *   node scripts/garden-drawing.mjs          writes the app's pictures
 *   node scripts/garden-drawing.mjs --check  says whether they are current
 *
 * The app draws its garden itself, with the same rules in Kotlin
 * (com.budlum.garden.drawing). What it cannot draw while it runs, the icons
 * and the wordmark, is written here. So is a sheet of drawings that the app's
 * own test holds against what its Kotlin draws: the two stay one drawing.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { faceOf } from '../src/drawing/face.ts';
import { crowd, land } from '../src/drawing/island.ts';
import { WORDMARK } from '../src/drawing/letters.ts';
import { path, sparkle } from '../src/drawing/shape.ts';
import { solid } from '../src/drawing/things.ts';
import { GREEN, tones, WHITE } from '../src/drawing/tones.ts';
import { petalsOf, spots } from '../src/lib/ground.ts';

const app = fileURLToPath(new URL('../garden/android/app/src/', import.meta.url));
const HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Written by scripts/garden-drawing.mjs from src/drawing. -->\n';
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"';
const n = (value) => { const r = Math.round(value * 100) / 100; return Object.is(r, -0) ? '0' : String(r); };
const colours = tones(GREEN, 'light'); const solidColour = (hex) => `#FF${hex.slice(1).toUpperCase()}`;

const vector = (width, height, [w, h], body, more = '') => `${HEAD}<vector ${NS}${more} android:width="${width}dp" android:height="${height}dp" android:viewportWidth="${w}" android:viewportHeight="${h}">\n${body}\n</vector>\n`;

/** One face as a path of a vector drawable, its gradient inside it. */
function shape(face) {
  const line = face.line ? ` android:strokeColor="${solidColour(colours[face.line.tone])}" android:strokeWidth="${n(face.line.width)}" android:strokeLineCap="round" android:strokeLineJoin="round"` : '';
  const d = ` android:pathData="${face.d}"`;
  if (!face.fill) return `<path${line}${d} />`;
  if ('tone' in face.fill) return `<path android:fillColor="${solidColour(colours[face.fill.tone])}"${line}${d} />`;
  const { from, to, stops } = face.fill;
  return `<path${line}${d}><aapt:attr name="android:fillColor"><gradient android:type="linear" android:startX="${n(from[0])}" android:startY="${n(from[1])}" android:endX="${n(to[0])}" android:endY="${n(to[1])}">${stops.map((stop) => `<item android:offset="${Math.round(stop.at * 1000) / 1000}" android:color="${solidColour(colours[stop.tone])}" />`).join('')}</gradient></aapt:attr></path>`;
}

/**
 * The launcher icon is a cell that somebody lives in: the green of the ring,
 * and a flower. It stands inside the circle that no launcher cuts.
 */
const SCALE = 1.5; const flower = faceOf('aea', true);
const placed = (shapes) => `    <group android:translateX="${54 - 24 * SCALE}" android:translateY="${54 - 24 * SCALE}" android:scaleX="${SCALE}" android:scaleY="${SCALE}">\n        ${shapes.join('\n        ')}\n    </group>`;
const icon = vector(108, 108, [108, 108], placed(flower.map(shape)), ' xmlns:aapt="http://schemas.android.com/aapt"');
/** In one colour: what is light in it is thin, and its lines are whole. */
const mono = vector(108, 108, [108, 108], placed(flower.filter((face) => !/cup/.test(face.name)).map((face) => face.line
  ? `<path android:strokeColor="#FFFFFFFF" android:strokeWidth="${n(face.line.width * 1.6)}" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="${face.d}" />`
  : `<path android:fillColor="#FFFFFFFF" android:fillAlpha="${/heart/.test(face.name) ? 1 : 0.42}" android:pathData="${face.d}" />`)));
const ground = `${HEAD}<shape ${NS} android:shape="rectangle">\n    <gradient android:angle="270" android:startColor="${solidColour(colours.m7)}" android:endColor="${solidColour(colours.m6)}" />\n</shape>\n`;
/** The sparkle alone, for the status bar. */
const small = vector(24, 24, [24, 24], `    <group android:translateX="12" android:translateY="12"><path android:fillColor="#FFFFFFFF" android:pathData="${path(sparkle(11, 1.25))}" /></group>`);
const wordmark = vector(132, 16, [462, 56], [
  `    <path android:fillColor="${solidColour(WHITE)}" android:strokeColor="${solidColour(WHITE)}" android:strokeWidth="7" android:strokeLineJoin="round" android:pathData="${WORDMARK.full}" />`,
  `    <path android:strokeColor="${solidColour(WHITE)}" android:strokeWidth="7" android:strokeLineCap="round" android:pathData="${WORDMARK.line}" />`,
].join('\n'));

/** Drawings of every kind, a face to a line: what it is called, its tones, its line, how much of it is there, its outline. */
function sheet() {
  const out = []; const camera = { zoom: 3, x: 280, y: 252 }; const all = (parts) => parts.flatMap((part) => part.faces);
  const say = (what, faces) => { for (const face of faces) out.push([what, face.name, !face.fill ? '-' : 'tone' in face.fill ? face.fill.tone : face.fill.stops.map((stop) => `${stop.tone}@${n(stop.at)}`).join(' '), face.line ? `${face.line.tone} ${n(face.line.width)}` : '-', n(face.glow ?? 1), face.d].join('|')); };
  const some = (count) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, here: i % 3 === 2 ? 0 : 1 }));
  say('land growing', all(land({ look: 'light', camera, layers: { grass: 0.4 } })));
  say('crowd light 1', all(crowd({ look: 'light', camera, people: some(1), grown: 0.6 }))); say('crowd colored 3', all(crowd({ look: 'colored', camera, people: some(3) }))); say('crowd dark 14', all(crowd({ look: 'dark', camera, people: some(14) })));
  say('face', faceOf('ab5', true)); say('gem', solid('sparkle', 1, { zoom: 2.5 }));
  petalsOf(41.2).forEach((d, i) => out.push(`petal ${i + 1}|${d}`));
  const [w, h] = [412, 915]; const cell = w / 10; for (const spot of spots(w, h, cell, [[cell, 6 * cell, 9 * cell, 15 * cell]]).flat().map((one) => `spot|${n(one.x)} ${n(one.y)} ${n(one.near)}`).sort()) out.push(spot);
  for (const [look, hue] of [['light', 96], ['dark', 276], ['colored', 348]]) { const made = tones(hue, look); for (const ramp of 'msni') out.push(`tones ${look} ${hue} ${ramp}|${Array.from({ length: 9 }, (_, i) => made[`${ramp}${i + 1}`].slice(1)).join(' ')}`); }
  return `${out.join('\n')}\n`;
}

const files = {
  'main/res/drawable/wordmark.xml': wordmark, 'main/res/drawable/ic_notification.xml': small,
  'main/res/drawable/ic_launcher_garden.xml': icon, 'main/res/drawable/ic_launcher_mono.xml': mono, 'main/res/drawable/ic_launcher_ground.xml': ground,
  'test/resources/drawing.txt': sheet(),
};
const check = process.argv.includes('--check'); let stale = 0;
for (const [name, wanted] of Object.entries(files)) {
  if (!check) { mkdirSync(dirname(app + name), { recursive: true }); writeFileSync(app + name, wanted); continue; }
  let there = ''; try { there = readFileSync(app + name, 'utf8'); } catch { /* reported below */ }
  if (there !== wanted) { console.error(`${name} is not what the drawing gives: run node scripts/garden-drawing.mjs`); stale += 1; }
}
if (stale > 0) process.exit(1);
