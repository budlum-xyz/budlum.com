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
 * and a flower opens every five seconds, as the note beside the drawing asks:
 * from its foot, and then one petal after another, the lowest first, as the
 * flowers of the page do (src/garden/Drawing.tsx).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = `${root}garden/android/app/src/main/res/drawable/`;
const { size, base, soil, grass, flower, flowers } = JSON.parse(readFileSync(`${root}src/garden/drawing.json`, 'utf8'));

const COLORS = { base: 'white', baseLine: 'sage', soil: 'soil', soilLine: 'soil_deep', grass: 'sage', grassLine: 'sage_deep', petals: 'white', heart: 'heart', outline: 'ground' };
/** They open from below, from the right, from above and from the left. */
const ORDER = [3, 2, 0, 1];
const EVERY = 5000;
/** The middle of the petals, and the quarters around it in the same order. */
const HEART = [69.5, 69];
const QUARTERS = [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]].map(([ax, ay, bx, by]) => `M${HEART[0]} ${HEART[1]}L${HEART[0] + ax * 90} ${HEART[1] + ay * 90}L${HEART[0] + bx * 90} ${HEART[1] + by * 90}Z`);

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
  const part = (name, [x, y], rest, body) => `<group android:name="${name}" android:pivotX="${x}" android:pivotY="${y}"${open ? '' : rest}>${body}</group>`;
  const none = ' android:scaleX="0" android:scaleY="0"';
  const bloom = ([x, y], i) => [
    `    <group android:translateX="${x}" android:translateY="${y}">`,
    `        ${part(`stem_${i}`, flower.root, ' android:scaleY="0"', path('', flower.stem, 'grass', { outline: true }))}`,
    `        ${part(`leaves_${i}`, [69.5, 112], none, path('', flower.leaves, 'grass', { outline: true }))}`,
    ...QUARTERS.map((quarter, q) => `        <group><clip-path android:pathData="${quarter}" />${part(`petal_${i}_${q}`, HEART, `${none} android:rotation="-34"`, path('', flower.petals, 'petals', { outline: true }))}</group>`),
    `        ${part(`heart_${i}`, HEART, none, path('', flower.heart, 'heart'))}`,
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
  const both = (from, to, start, duration, how) => ['scaleX', 'scaleY'].map((axis) => animator(axis, from, to, start, duration, how));
  if (opening) {
    layer('soil', 0, 420);
    layer('grass', 300, 420);
    ORDER.forEach((i, turn) => {
      const at = 760 + turn * EVERY;
      targets.push(target(`stem_${i}`, animator('scaleY', 0, 1, at, 620, SETTLE)), target(`leaves_${i}`, ...both(0, 1, at + 240, 620, OPEN)));
      QUARTERS.forEach((_, q) => targets.push(target(`petal_${i}_${q}`, ...both(0, 1, at + 450 + q * 160, 680, OPEN), animator('rotation', -34, 0, at + 450 + q * 160, 620, SETTLE))));
      targets.push(target(`heart_${i}`, ...both(0, 1, at + 1200, 460, OPEN)));
    });
  } else {
    ORDER.forEach((i, turn) => {
      const at = turn * 60;
      targets.push(target(`heart_${i}`, ...both(1, 0, at, 120, SETTLE)));
      QUARTERS.forEach((_, q) => targets.push(target(`petal_${i}_${3 - q}`, ...both(1, 0, at + q * 30, 170, SETTLE))));
      targets.push(target(`leaves_${i}`, ...both(1, 0, at + 90, 180, SETTLE)), target(`stem_${i}`, animator('scaleY', 1, 0, at + 130, 190, SETTLE)));
    });
    layer('grass', 380, 260);
    layer('soil', 520, 260);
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

/**
 * The ground behind the garden: the grid of the page and the flowers of its
 * cells along the four edges, laid the way src/garden/Field.tsx lays them.
 */
function field() {
  const [width, height, cell] = [412, 915, 412 / 13];
  const columns = Math.round(width / cell); const rows = Math.ceil(height / cell); const deep = 3; const taken = new Set(); const depths = Array.from({ length: deep }, () => []);
  let state = columns * 97 + rows; const chance = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
  const place = (column, row, depth) => {
    if (taken.has(`${column} ${row}`) || chance() > 0.62 * (1 - depth / deep) ** 1.6) return;
    taken.add(`${column} ${row}`); depths[depth].push([column * cell, row * cell]);
  };
  for (const edge of ['below', 'right', 'above', 'left']) for (let depth = 0; depth < deep; depth++) {
    if (edge === 'below' || edge === 'above') for (let column = 0; column < columns; column++) place(column, edge === 'below' ? rows - 1 - depth : depth, depth);
    else for (let row = 0; row < rows; row++) place(edge === 'right' ? columns - 1 - depth : depth, row, depth);
  }
  const k = cell / 60; const n = (value) => String(Math.round(value * 100) / 100);
  // A petal reaches from the corner of its cell to the middle (src/components/Flower.tsx).
  const petal = (x, y, quarter) => {
    const at = (px, py) => { const [dx, dy] = [px - 30, py - 30]; const [rx, ry] = [[dx, dy], [-dy, dx], [-dx, -dy], [dy, -dx]][quarter]; return `${n(x + (30 + rx) * k)} ${n(y + (30 + ry) * k)}`; };
    const arc = `A${n(24.8 * k)} ${n(24.8 * k)} 0 0 1`;
    return `M${at(3, 3)}${arc} ${at(26.8, 26.8)}${arc} ${at(3, 3)}Z`;
  };
  const shape = (color, alpha, d) => `    <path android:fillColor="@color/${COLORS[color]}" android:fillAlpha="${n(alpha)}" android:pathData="${d}" />`;
  let lines = ''; for (let x = cell; x < width - 1; x += cell) lines += `M${n(x)} 0V${height}`; for (let y = cell; y < height; y += cell) lines += `M0 ${n(y)}H${width}`;
  return [
    `<vector${NS} android:width="${width}dp" android:height="${height}dp" android:viewportWidth="${width}" android:viewportHeight="${height}">`,
    `    <path android:strokeColor="@color/${COLORS.grass}" android:strokeAlpha="0.07" android:strokeWidth="1" android:pathData="${lines}" />`,
    ...depths.flatMap((cells, depth) => (cells.length === 0 ? [] : [
      shape('grass', 0.05 * (1 - 0.65 * (depth / deep)), cells.map(([x, y]) => `M${n(x)} ${n(y)}h${n(cell)}v${n(cell)}h${n(-cell)}Z`).join('')),
      shape('grass', 0.2 * (1 - 0.65 * (depth / deep)), cells.map(([x, y]) => [0, 1, 2, 3].map((quarter) => petal(x, y, quarter)).join('')).join('')),
      shape('heart', 0.5 * (1 - 0.65 * (depth / deep)), cells.map(([x, y]) => `M${n(x + 26.6 * k)} ${n(y + 26.6 * k)}h${n(6.8 * k)}v${n(6.8 * k)}h${n(-6.8 * k)}Z`).join('')),
    ])),
    '</vector>',
  ].join('\n') + '\n';
}

const files = {
  'wordmark.xml': wordmark(),
  'field.xml': field(),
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
