#!/usr/bin/env node
/**
 * The app's one control, drawn from the same paths as the page's garden.
 *
 *   node scripts/garden-drawing.mjs          writes the app's drawables
 *   node scripts/garden-drawing.mjs --check  says whether they are current
 *
 * src/garden/drawing.json is the layered garden of the Budlum Figma file: a
 * white base, the soil on it, the grass on that and four flowers. Off, the
 * control is the bare base. Switched on, the soil settles, the grass grows
 * and a flower opens every five seconds, as the note beside the drawing asks.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = `${root}garden/android/app/src/main/res/drawable/`;
const { size, base, soil, grass, flower, flowers } = JSON.parse(readFileSync(`${root}src/garden/drawing.json`, 'utf8'));

const COLORS = { base: 'white', baseLine: 'sage', soil: 'soil', soilLine: 'soil_deep', grass: 'sage', grassLine: 'sage_deep', petals: 'white', heart: 'heart', outline: 'ground' };
/** Flowers open from the left, the front one last: it stands before the others. */
const ORDER = [1, 0, 2, 3];
const EVERY = 5000;

const HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Written by scripts/garden-drawing.mjs from src/garden/drawing.json. -->\n';
const path = (name, d, color, { outline = false, shown = true } = {}) =>
  `<path${name ? ` android:name="${name}"` : ''} android:fillColor="@color/${COLORS[color]}"${shown ? '' : ' android:fillAlpha="0"'}${outline ? ` android:strokeColor="@color/${COLORS.outline}" android:strokeWidth="1.2"` : ''} android:pathData="${d}" />`;

/** The drawing with its soil, grass and flowers there or not. */
function vector(open, xmlns = '') {
  const layer = (name, part, color) => [
    `    <group android:name="${name}"${open ? '' : ' android:translateY="-26"'}>`,
    `        ${path(`${name}_slab`, part.slab, color, { shown: open })}`,
    `        ${path(`${name}_line`, part.line, `${color}Line`, { shown: open })}`,
    '    </group>',
  ].join('\n');
  const bloom = ([x, y], i) => [
    `    <group android:translateX="${x}" android:translateY="${y}">`,
    `        <group android:name="flower_${i}" android:pivotX="${flower.root[0]}" android:pivotY="${flower.root[1]}"${open ? '' : ' android:scaleX="0" android:scaleY="0"'}>`,
    `            ${path('', flower.stem, 'grass', { outline: true })}`,
    `            ${path('', flower.leaves, 'grass', { outline: true })}`,
    `            ${path('', flower.petals, 'petals', { outline: true })}`,
    `            ${path('', flower.heart, 'heart')}`,
    '        </group>',
    '    </group>',
  ].join('\n');
  return [
    `<vector${xmlns} android:width="340dp" android:height="${Math.round((340 * size[1]) / size[0])}dp" android:viewportWidth="${size[0]}" android:viewportHeight="${size[1]}">`,
    `    ${path('', base.slab, 'base')}`,
    `    ${path('', base.line, 'baseLine')}`,
    layer('soil', soil, 'soil'),
    layer('grass', grass, 'grass'),
    ...flowers.map(bloom),
    '</vector>',
  ].join('\n');
}

const NS = ' xmlns:android="http://schemas.android.com/apk/res/android"';
const animator = (property, from, to, start, duration, interpolator) =>
  `<objectAnimator android:propertyName="${property}" android:valueFrom="${from}" android:valueTo="${to}" android:valueType="floatType" android:startOffset="${start}" android:duration="${duration}" android:interpolator="${interpolator}" />`;
const target = (name, ...animators) => [
  `    <target android:name="${name}">`,
  '        <aapt:attr name="android:animation">',
  '            <set>',
  ...animators.map((one) => `                ${one}`),
  '            </set>',
  '        </aapt:attr>',
  '    </target>',
].join('\n');
const SETTLE = '@android:interpolator/fast_out_slow_in';
const OPEN = '@android:interpolator/overshoot';

function animated(opening) {
  const targets = [];
  const layer = (name, start, duration) => {
    const [from, to] = opening ? [0, 1] : [1, 0];
    targets.push(target(name, animator('translateY', opening ? -26 : 0, opening ? 0 : -26, start, duration, SETTLE)));
    for (const part of ['slab', 'line']) targets.push(target(`${name}_${part}`, animator('fillAlpha', from, to, start, duration, SETTLE)));
  };
  if (opening) {
    layer('soil', 0, 420);
    layer('grass', 300, 420);
    ORDER.forEach((i, turn) => targets.push(target(`flower_${i}`, ...['scaleX', 'scaleY'].map((axis) => animator(axis, 0, 1, 760 + turn * EVERY, 620, OPEN)))));
  } else {
    ORDER.forEach((i, turn) => targets.push(target(`flower_${i}`, ...['scaleX', 'scaleY'].map((axis) => animator(axis, 1, 0, turn * 60, 220, SETTLE)))));
    layer('grass', 260, 260);
    layer('soil', 400, 260);
  }
  return `<animated-vector${NS} xmlns:aapt="http://schemas.android.com/aapt">\n<aapt:attr name="android:drawable">\n${vector(!opening)}\n</aapt:attr>\n${targets.join('\n')}\n</animated-vector>\n`;
}

/** The wordmark of the site, for the top of the app's screen. */
function wordmark() {
  const svg = readFileSync(`${root}public/assets/wordmark.svg`, 'utf8');
  const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  const shapes = [...svg.matchAll(/<(path|circle) ([^>]*?)\/?>/g)].map(([, tag, attributes]) => {
    const get = (name) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1];
    const [cx, cy, r] = ['cx', 'cy', 'r'].map((name) => Number(get(name)));
    const d = tag === 'path' ? get('d') : `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
    const fill = get('fill') ? ' android:fillColor="@color/white"' : '';
    const stroke = get('stroke') ? ` android:strokeColor="@color/white" android:strokeWidth="${get('stroke-width') ?? 1}" android:strokeLineCap="${get('stroke-linecap') ?? 'butt'}"` : '';
    return `    <path${fill}${stroke} android:pathData="${d}" />`;
  });
  return `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="132dp" android:height="16dp" android:viewportWidth="${width}" android:viewportHeight="${height}">\n${shapes.join('\n')}\n</vector>\n`;
}

/** The launcher icon: the open garden inside the circle no launcher cuts, and the same in one colour. */
function icon(mono) {
  const scale = 0.142;
  const [x, y] = [54 - (size[0] * scale) / 2, 54 - (size[1] * scale) / 2];
  const plain = (d, alpha) => `<path android:fillColor="@color/white" android:fillAlpha="${alpha}" android:pathData="${d}" />`;
  const shapes = mono
    ? [plain(base.slab, 0.45), ...flowers.map(([fx, fy]) => `<group android:translateX="${fx}" android:translateY="${fy}">${plain(flower.petals, 1)}</group>`)]
    : [
      path('', base.slab, 'base'), path('', soil.slab, 'soil'), path('', grass.slab, 'grass'), path('', grass.line, 'grassLine'),
      ...flowers.map(([fx, fy]) => `<group android:translateX="${fx}" android:translateY="${fy}">${path('', flower.stem, 'grassLine')}${path('', flower.leaves, 'grassLine')}${path('', flower.petals, 'petals')}${path('', flower.heart, 'heart')}</group>`),
    ];
  return `<vector${NS} android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">\n    <group android:translateX="${x.toFixed(2)}" android:translateY="${y.toFixed(2)}" android:scaleX="${scale}" android:scaleY="${scale}">\n        ${shapes.join('\n        ')}\n    </group>\n</vector>\n`;
}

const files = {
  'wordmark.xml': wordmark(),
  'ic_launcher_garden.xml': icon(false),
  'ic_launcher_mono.xml': icon(true),
  'garden_closed.xml': `${vector(false, NS)}\n`,
  'garden_open.xml': `${vector(true, NS)}\n`,
  'garden_opening.xml': animated(true),
  'garden_closing.xml': animated(false),
  'garden.xml': `<animated-selector${NS}>
    <item android:id="@+id/open" android:drawable="@drawable/garden_open" android:state_checked="true" />
    <item android:id="@+id/closed" android:drawable="@drawable/garden_closed" />
    <transition android:drawable="@drawable/garden_opening" android:fromId="@id/closed" android:toId="@id/open" />
    <transition android:drawable="@drawable/garden_closing" android:fromId="@id/open" android:toId="@id/closed" />
</animated-selector>
`,
};

const check = process.argv.includes('--check');
let stale = 0;
for (const [name, body] of Object.entries(files)) {
  const wanted = HEAD + body;
  if (!check) { writeFileSync(out + name, wanted); continue; }
  let there = '';
  try { there = readFileSync(out + name, 'utf8'); } catch { /* reported below */ }
  if (there !== wanted) { console.error(`${name} is not what the drawing gives: run node scripts/garden-drawing.mjs`); stale += 1; }
}
process.exit(stale ? 1 : 0);
