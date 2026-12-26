#!/usr/bin/env node
/**
 * What the app shows is drawn as the page draws it (src/own, src/look).
 *
 *   node scripts/garden-drawing.mjs          writes the app's drawings
 *   node scripts/garden-drawing.mjs --check  says whether they are current
 *
 * The app draws its ground, its signs and its flowers itself, with the same
 * rules in Kotlin (com.budlum.garden.drawing). The outlines and the colours it
 * draws with are written here for it, taken from the page's, and so is what it
 * cannot draw while it runs: its icons. The last is a sheet of what the page
 * draws, which the app's own test holds against what its Kotlin draws: the two
 * stay one drawing.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLook, ring, writeLook } from '../src/look/look.ts';
import { draw, HEART, LEAF, lightOf, LONG, PETAL } from '../src/own/flower.ts';
import { Cubes, opened, PETALS, steps } from '../src/own/ground.ts';
import { kindOf, Rig } from '../src/own/living.ts';
import { numberOf, points } from '../src/own/shapes.ts';
import { BLOOM, SIGNS, SPARKLE } from '../src/own/signs.ts';
import { curve, Track } from '../src/own/time.ts';

const site = fileURLToPath(new URL('../', import.meta.url));
const app = `${site}garden/android/app/src/`;
const HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Written by scripts/garden-drawing.mjs from src/own. -->\n';
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"';
const n = (value, places = 2) => { const r = Math.round(value * 10 ** places) / 10 ** places; return Object.is(r, -0) ? '0' : String(r); };
const pairs = (all, places = 2) => all.map(([x, y]) => `${n(x, places)} ${n(y, places)}`).join(' ');

/** The colours of look.css, for every ground and everything that is written with on it. */
const css = readFileSync(`${site}src/look/look.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, said, body]) => ({ said: said.trim(), names: Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])) }));
const rule = (said) => rules.find((one) => one.said.includes(said))?.names ?? {};
const LOOKS = [['light', 'dark'], ['light', 'colored'], ['dark', 'light'], ['dark', 'colored'], ['colored', 'dark'], ['colored', 'light']].map(([ground, ink]) => ({ ground, ink, names: { ...rule(`[data-ground='${ground}']`), ...rule(`[data-ground='${ground}'][data-ink='${ink}']`) } }));
/** A colour as the app reads it: `#fbfcfa`, or how far it stands from the hue, how strong and how light it is; and how much of it there is, where that is not all. */
function said(value) {
  const fixed = /^#([0-9a-f]{6})$/i.exec(value); if (fixed) return value.toLowerCase();
  const rgb = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(value); if (rgb) return `#${rgb.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}${rgb[4] ? ` ${n(Number(rgb[4]), 3)}` : ''}`;
  const hsl = /^hsl\((?:var\(--hue\)|calc\(var\(--hue\) ([+-]) ([\d.]+)\)) ([\d.]+)% ([\d.]+)%(?: \/ ([\d.]+))?\)$/.exec(value); if (!hsl) throw new Error(`a colour the app cannot read: ${value}`);
  return `${hsl[1] === '-' ? '-' : '+'}${hsl[2] ?? 0} ${hsl[3]} ${hsl[4]}${hsl[5] ? ` ${n(Number(hsl[5]), 3)}` : ''}`;
}
/** What of them the app needs. */
const TONES = ['ground', 'glow-1', 'glow-2', 'glow-3', 'glow-4', 'grid', 'opened', 'ink', 'ink-2', 'sign', 'main', 'on-main', 'shine', 'shade', 'press-2', 'press-3', 'bloom', 'bloom-line', 'bloom-bare',
  ...[1, 2, 3, 4, 5, 6].flatMap((i) => [`face-${i}`, `on-face-${i}`]), ...['white', 'green', 'purple', 'deep'].flatMap((tint) => ['petal', 'foot', 'line'].map((part) => `${tint}-${part}`))];
const hslToHex = (h, s, l) => { const a = (s / 100) * Math.min(l / 100, 1 - l / 100); const part = (i) => { const k = (i + (((h % 360) + 360) % 360) / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${part(0)}${part(8)}${part(4)}`; };
/** A colour at a hue: what it is, and how much of it there is. */
function colour(value, hue) { const word = said(value).split(' '); return word[0].startsWith('#') ? [word[0], Number(word[1] ?? 1)] : [hslToHex(hue + Number(word[0]), Number(word[1]), Number(word[2])), Number(word[3] ?? 1)]; }

/** An outline as the Kotlin of the app reads it: numbers in pairs, and behind every ring a Z, or a semicolon where it stays open. */
const written = (d) => d.split(/(?=M)/).filter(Boolean).map((one) => `${pairs(points(one))}${/Z\s*$/i.test(one) ? 'Z' : ';'}`).join('');
const closed = (outline) => `${pairs(outline)}Z`;
const lines = (value) => (value.match(/.{1,110}(?:[ Z;]|$)/g) ?? []).filter(Boolean);
const constant = (about, name, value) => { const all = lines(value); return `/** ${about} */\ninternal const val ${name} =\n${all.map((line, i) => `    "${line}"${i === all.length - 1 ? '' : ' +'}`).join('\n')}\n`; };
const outlines = [
  'package com.budlum.garden.drawing\n\n/* Written by scripts/garden-drawing.mjs from src/own and src/look: his outlines, and the colours of the page. */\n',
  constant('The four petals of a cube, on a paper of 192.', 'CUBE', written(PETALS)),
  constant('His petal: it hangs at 0 0 and its tip is above.', 'PETAL', closed(PETAL)),
  constant('The middle of his flower.', 'HEART', closed(HEART)),
  constant('The leaf at its stem, which it touches at 0 0.', 'LEAF', closed(LEAF)),
  constant('The sign that says whether something is on, on a paper of 100.', 'POWER', (SIGNS.power.line ?? []).map(written).join('')),
  constant('His flower of eight seen from above, on the same paper.', 'BLOOM', BLOOM.petals.map(written).join('')),
  constant('And its middle.', 'BLOOM_HEART', written(BLOOM.heart)),
  `/**\n * What a colour is for, by the names look.css has for it. Each of them for the\n * white ground, for the black and for the one that has the colour, and on every\n * one of these for the two things that can be written with.\n */\nenum class Tone(internal vararg val said: String) : Ink {\n${TONES.map((name) => `    ${name.toUpperCase().replaceAll('-', '_')}(${LOOKS.map(({ names }) => { if (!names[name]) throw new Error(`look.css has no ${name}`); return `"${said(names[name])}"`; }).join(', ')}),`).join('\n')}\n    ;\n\n    override val says get() = name.lowercase().replace('_', '-')\n}\n`,
].join('\n');

const light = LOOKS[0].names; const solid = (hex) => `#FF${hex.slice(1).toUpperCase()}`; const green = (name) => solid(colour(light[name], 96)[0]);
const vector = (width, height, [w, h], body, more = '') => `${HEAD}<vector ${NS}${more} android:width="${width}dp" android:height="${height}dp" android:viewportWidth="${w}" android:viewportHeight="${h}">\n${body}\n</vector>\n`;
const path = (all, k, turn, [x, y]) => { const [c, s] = [Math.cos((turn * Math.PI) / 180) * k, Math.sin((turn * Math.PI) / 180) * k]; const at = all.map(([a, b]) => `${n(a * c - b * s + x)} ${n(a * s + b * c + y)}`); let d = `M${at[0]}`; for (let i = 1; i + 2 < at.length + 1; i += 3) d += `C${at[i]} ${at[i + 1]} ${at[i + 2]}`; return `${d}Z`; };
/** The launcher icon: his flower of four seen from the front, on the green, inside the circle no launcher cuts. */
const SIZE = 27 / LONG; const MIDDLE = [54, 54]; const turns = [45, 135, 225, 315];
const tip = (turn) => [54 + 27 * Math.sin((turn * Math.PI) / 180), 54 - 27 * Math.cos((turn * Math.PI) / 180)];
const icon = vector(108, 108, [108, 108], [...turns.map((turn) => { const [x, y] = tip(turn); return `    <path android:strokeColor="${green('white-line')}" android:strokeWidth="0.7" android:strokeLineJoin="round" android:pathData="${path(PETAL, SIZE, turn, MIDDLE)}"><aapt:attr name="android:fillColor"><gradient android:type="linear" android:startX="54" android:startY="54" android:endX="${n(x)}" android:endY="${n(y)}"><item android:offset="0" android:color="${green('white-foot')}" /><item android:offset="0.62" android:color="${green('white-petal')}" /></gradient></aapt:attr></path>`; }),
  `    <path android:fillColor="#FFADAC88" android:pathData="${path(HEART, SIZE * 0.46, 0, MIDDLE)}" />`].join('\n'), ' xmlns:aapt="http://schemas.android.com/aapt"');
/** In one colour: the same petals, and the middle left out of them. */
const mono = vector(108, 108, [108, 108], turns.map((turn) => `    <path android:strokeColor="#FFFFFFFF" android:strokeWidth="2" android:strokeLineJoin="round" android:pathData="${path(PETAL, SIZE * 0.97, turn, MIDDLE)}" />`).join('\n') + `\n    <path android:fillColor="#FFFFFFFF" android:pathData="${path(HEART, SIZE * 0.46, 0, MIDDLE)}" />`);
const ground = `${HEAD}<shape ${NS} android:shape="rectangle">\n    <gradient android:angle="270" android:startColor="${solid(hslToHex(98, 25, 71))}" android:endColor="${green('main')}" />\n</shape>\n`;
/** The sparkle alone, for the status bar. */
const small = vector(24, 24, [100, 100], `    <path android:fillColor="#FFFFFFFF" android:pathData="${SPARKLE}" />`);
/** A brush that writes down what it would paint, and where that comes to lie. */
function recorder(out, what) {
  let m = [1, 0, 0, 1, 0, 0]; let clipped = false; let ring = []; let at = [0, 0]; const kept = [];
  const put = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; const times = (a, b, c, d, e, f) => { m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, ...put(e, f)]; };
  const curveTo = (a, b, c) => { ring.push(put(...a), put(...b), put(...c)); at = c; }; const say = (kind, ...more) => out.push([what, kind, ...more, n(brush.globalAlpha, 3), pairs(ring)].join('|'));
  const brush = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    save() { kept.push([[...m], clipped, brush.globalAlpha]); }, restore() { [m, clipped, brush.globalAlpha] = kept.pop(); },
    translate: (x, y) => times(1, 0, 0, 1, x, y), scale: (x, y) => times(x, 0, 0, y, 0, 0), rotate: (a) => times(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0), transform: times,
    beginPath() { ring = []; }, closePath() {}, moveTo(x, y) { ring.push(put(x, y)); at = [x, y]; }, bezierCurveTo: (a, b, c, d, e, f) => curveTo([a, b], [c, d], [e, f]),
    lineTo: (x, y) => curveTo([at[0] + (x - at[0]) / 3, at[1] + (y - at[1]) / 3], [at[0] + ((x - at[0]) * 2) / 3, at[1] + ((y - at[1]) * 2) / 3], [x, y]),
    quadraticCurveTo: (a, b, x, y) => curveTo([at[0] + ((a - at[0]) * 2) / 3, at[1] + ((b - at[1]) * 2) / 3], [x + ((a - x) * 2) / 3, y + ((b - y) * 2) / 3], [x, y]),
    createLinearGradient: (a, b, c, d) => { const stops = []; const line = pairs([put(a, b), put(c, d)]); return { addColorStop: (part, ink) => stops.push(`${ink}@${n(part)}`), toString: () => `${stops.join(' ')} ${line}` }; },
    clip() { clipped = true; }, fill: () => say('fill', String(brush.fillStyle)),
    stroke: () => say(clipped ? 'edge' : 'line', `${brush.strokeStyle} ${n((brush.lineWidth * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))) / (clipped ? 2 : 1), 3)}`),
  };
  return brush;
}
/** What the page draws and does, a thing to a line. */
function sheet() {
  const out = []; const tenths = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85];
  for (const name of ['l', 'o', 'io', 's', 'd', 'i', 'b', 'bb', 'up', 'dn']) out.push(`curve ${name}|${tenths.map((u) => n(curve(name, u), 4)).join(' ')}`);
  const track = new Track(1); track.to(0.2, 0.5, 4, 'b'); track.to(0.5, 0.4, -2, 'io'); track.to(1.4, 0.2, 3); out.push(`track|${[0, 0.2, 0.3, 0.45, 0.5, 0.6, 0.8, 1, 1.45, 2].map((t) => n(track.at(t), 3)).join(' ')}`);
  for (const who of ['', 'budlum', '0x4741000000000001', `0x${'ab'.repeat(32)}`, `0x${'0123456789abcdef'.repeat(4)}`]) { const { n: petals, tint } = kindOf(numberOf(who)); out.push(`who ${who || '-'}|${numberOf(who)} ${petals} ${tint} ${(numberOf(who) % 6) + 1}`); }
  for (const word of ['light', 'dark', 'colored', 'light-276', 'light-276-c', 'dark-348-c', 'colored-w', 'colored-12-k', 'light-w', 'red', '', 'light-360', 'dark-96-x']) { const look = readLook(word); out.push(`look ${word || '-'}|${look ? `${look.ground} ${look.ink} ${look.hue} ${writeLook(look)}` : '-'}`); }
  for (const hue of [96, 276]) for (const { ground: where, ink, names } of LOOKS) for (const name of TONES) { const [hex, part] = colour(names[name], hue); out.push(`tone ${where} ${ink} ${hue} ${name}|${hex} ${n(part, 3)}`); }
  for (const hue of [0, 96, 216, 348]) out.push(`ring ${hue}|${ring(hue)}`);

  const open = opened(18, 39, 21); for (let r = 0; r < 39; r++) out.push(`opened ${r}|${Array.from({ length: 18 }, (_, c) => open.get(r * 18 + c) ?? '.').join('')}`);
  for (const holes of [[[1, 6, 16, 10]], [[1, 6, 16, 10], [1, 17, 16, 11]], [[1, 8, 16, 9], [1, 18, 16, 11]]]) out.push(`steps ${holes.map((one) => one.join(' ')).join(';')}|${steps(holes, 18, 39).map((one) => one.join(' ')).join(';')}`);
  // A place opens, a drop goes through the cubes, and the place closes again.
  const cubes = new Cubes(21); cubes.size(18, 39); cubes.holes([[1, 6, 16, 10]], 0); const seen = (t) => { out.push(`cubes ${n(t)}|${Array.from({ length: 39 }, (_, r) => Array.from({ length: 18 }, (_, c) => (cubes.there(r * 18 + c, t) ? '#' : '.')).join('')).join('/')}`); };
  seen(0.1); cubes.holes([[1, 6, 16, 10], [1, 17, 16, 11]], 1); for (const t of [1.02, 1.08, 1.16, 1.4]) seen(t); cubes.holes([[1, 6, 16, 10]], 2); for (const t of [2.04, 2.12, 2.4]) seen(t);
  cubes.wave(9.4, 20.6, 3); for (const t of [3.05, 3.3, 3.7, 4.2]) for (const i of [20 * 18 + 9, 21 * 18 + 11, 24 * 18 + 6, 26 * 18 + 9]) { const lit = cubes.light(i, t); out.push(`light ${n(t)} ${i}|${lit ? `${n(lit.alpha, 3)} ${n(lit.size, 3)}` : '-'}`); }

  // A flower comes up, blinks, nods and goes; and it is drawn, one of every kind.
  const inks = Object.fromEntries([...['white', 'green', 'purple', 'deep'].flatMap((tint) => ['petal', 'foot', 'line'].map((part) => [`${tint}-${part}`, `${tint}-${part}`])), ['shine', 'shine']]);
  const stand = { x: 0, y: 0, s: 0.95, stem: 170, bend: 0, rx: 14, ry: -10 }; const rigs = [{ n: 8, tint: 'purple' }, { n: 4, tint: 'green' }, { n: 16, tint: 'white' }].map((kind) => { const rig = new Rig(kind, stand, false); rig.gone().grow(0, stand); rig.blink(2.5); rig.nod(3.2); rig.leave(5); return rig; });
  const numbers = (pose) => [pose.rx, pose.ry, pose.hx, pose.hy, pose.head, pose.there, pose.heart, pose.up, pose.stem, pose.bend, pose.lean, ...pose.leaves.flatMap((leaf) => [leaf.grown, leaf.turn]), ...pose.bends].map((value) => n(value, 3)).join(' ');
  for (const rig of rigs) for (const t of [0.05, 0.3, 0.55, 0.8, 1.2, 2.58, 2.7, 3.3, 3.5, 4.6, 5.3, 5.7, 6]) { const pose = rig.pose(t, { lean: 0.7, leaf: -1.2 }); out.push(`pose ${rig.kind.n} ${n(t)}|${numbers(pose)}`); const light = lightOf(pose, 0.95); out.push(`shine ${rig.kind.n} ${n(t)}|${light ? `${n(light.x, 3)} ${n(light.y, 3)} ${n(light.far, 3)}` : '-'}`); if ([0.55, 1.2, 4.6, 5.7].includes(t)) draw(recorder(out, `flower ${rig.kind.n} ${n(t)}`), pose, 0.95, inks, null); }
  return `${out.join('\n')}\n`;
}

const files = {
  'main/res/drawable/ic_notification.xml': small,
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
