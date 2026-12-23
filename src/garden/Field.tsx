/**
 * The ground behind the garden: the grid of the page "web" of the design
 * file, and the flower of its cells (the four petals in src/components/
 * Flower.tsx). A first round of flowers opens around the page: along its foot
 * to the right, up, back along its top and down on the left. After it, as the
 * note beside that grid asks, a flower is completed every five seconds in
 * what is green already, at each edge in turn. It is drawn while a flower
 * opens and stands still between two of them.
 */
import { useEffect, useRef } from 'react';
import { PETAL } from '../components/Flower';
import { gridGeometry } from '../lib/grid.mjs';
import { scale } from './columns';

const EVERY = 5000;
const OPENING = 1500;
/** The first round: this part of the flowers, and how long it takes until its last one begins. */
const ROUND = 0.36;
const ROUND_TIME = 2600;
/** The middle of a cell of sixty, and how far a petal reaches from it. */
const CELL = 60;
const EDGES = ['below', 'right', 'above', 'left'] as const;

type Spot = { x: number; y: number; size: number; near: number };

/** The same ground for the same size: no two visits differ, and none is kept. */
function chance(seed: number) {
  let state = seed;
  return () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
}

type Box = [left: number, top: number, right: number, bottom: number];

/** What stands at the edges of the garden, where no flower opens behind it: the icons, and the sparkle of the last column. */
function occupied(width: number, height: number): Box[] {
  if (width < 760) return [[0, 0, width, 54], [0, height - 66, width, height], [width - 84, height - 140, width, height]];
  // In the page's own pixels, which are larger on a large screen.
  const by = scale(width); const own = width / by; const tall = height / by;
  const gap = Math.min(18, Math.max(12, width * 0.0125)); const icons = Math.max(24, height * 0.064);
  const last = [1, 2, 3, 4].map((count): Box => { const column = Math.min(416, Math.max(300, width * 0.283), (own - 168 - (count - 1) * gap) / count); const right = (own + count * column + (count - 1) * gap) / 2; return [right - 64, tall - 84, right, tall]; });
  return [[16, icons, 68, icons + 112] as Box, [16, tall * 0.4, 68, tall * 0.4 + 174] as Box, ...last].map((box) => box.map((side) => side * by) as Box);
}

/** Where flowers stand along each edge: close together at it, and few further in. */
function spots(width: number, height: number, cell: number, left: number, top: number, before: Box[]): Spot[][] {
  const columns = Math.ceil((width - left) / cell); const rows = Math.ceil((height - top) / cell);
  const deep = Math.max(2, Math.min(5, Math.round(Math.min(columns, rows) / 5)));
  const taken = new Set<string>(); const next = chance(columns * 97 + rows);
  const place = (column: number, row: number, depth: number, some: Spot[]) => {
    const name = `${column} ${row}`;
    if (column < 0 || row < 0 || column >= columns || row >= rows || taken.has(name)) return;
    if (next() > 0.62 * (1 - depth / deep) ** 1.6) return;
    const x = left + column * cell; const y = top + row * cell;
    if (before.some((box) => x < box[2] && x + cell > box[0] && y < box[3] && y + cell > box[1])) return;
    taken.add(name); some.push({ x, y, size: cell, near: 1 - depth / deep });
  };
  const found = EDGES.map((edge) => {
    const some: Spot[] = [];
    for (let depth = 0; depth < deep; depth++) {
      if (edge === 'below' || edge === 'above') for (let column = 0; column < columns; column++) place(column, edge === 'below' ? rows - 1 - depth : depth, depth, some);
      else for (let row = 0; row < rows; row++) place(edge === 'right' ? columns - 1 - depth : depth, row, depth, some);
    }
    for (let i = some.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [some[i], some[j]] = [some[j], some[i]]; }
    return some;
  });
  return found;
}

/** In which order they open, and how many of them make up the first round. */
function turns(edges: Spot[][]): { order: Spot[]; round: number } {
  const first = edges.map((edge) => edge.slice(0, Math.ceil(edge.length * ROUND))); const later = edges.map((edge, i) => edge.slice(first[i].length));
  const along = [(a: Spot, b: Spot) => a.x - b.x, (a: Spot, b: Spot) => b.y - a.y, (a: Spot, b: Spot) => b.x - a.x, (a: Spot, b: Spot) => a.y - b.y];
  const order = first.flatMap((edge, i) => edge.sort(along[i])); const round = order.length;
  for (let i = 0; later.some((edge) => edge[i]); i++) for (const edge of later) if (edge[i]) order.push(edge[i]);
  return { order, round };
}

const eased = (t: number) => 1 - (1 - t) ** 3;
/** A petal goes a little further than it stays, as one does that springs open. */
const sprung = (t: number) => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;

function draw(brush: CanvasRenderingContext2D, spot: Spot, at: number, petal: Path2D, colours: Colours) {
  const scale = spot.size / CELL;
  brush.save(); brush.translate(spot.x, spot.y); brush.scale(scale, scale);
  brush.globalAlpha = 0.35 + 0.65 * spot.near;
  brush.fillStyle = colours.cell; brush.fillRect(0, 0, CELL, CELL);
  for (let quarter = 0; quarter < 4; quarter++) {
    const part = Math.min(1, Math.max(0, (at - quarter * 0.16) / 0.52));
    if (part <= 0) continue;
    brush.save(); brush.translate(CELL / 2, CELL / 2); brush.rotate((quarter * Math.PI) / 2 + (1 - eased(part)) * -0.7);
    const size = Math.max(0, sprung(part)); brush.scale(size, size); brush.translate(-CELL / 2, -CELL / 2);
    brush.fillStyle = colours.petal; brush.fill(petal); brush.restore();
  }
  const heart = Math.min(1, Math.max(0, (at - 0.72) / 0.28));
  if (heart > 0) { brush.fillStyle = colours.heart; const side = 6.8 * eased(heart); brush.fillRect((CELL - side) / 2, (CELL - side) / 2, side, side); }
  brush.restore();
}

type Colours = { cell: string; petal: string; heart: string; line: string };
function coloursOf(canvas: HTMLCanvasElement): Colours {
  const style = getComputedStyle(canvas); const read = (name: string) => style.getPropertyValue(name).trim() || 'transparent';
  return { cell: read('--field-cell'), petal: read('--field-petal'), heart: read('--field-heart'), line: read('--field-line') };
}

/** Below this width the site shows the middle of its grid (styles.css). */
const COMPACT = 600;

function grow(canvas: HTMLCanvasElement, cells: boolean): () => void {
  const brush = canvas.getContext('2d'); const still = document.createElement('canvas'); const kept = still.getContext('2d');
  if (!brush || !kept) return () => undefined;
  const petal = new Path2D(PETAL); const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let open = 0; let round = 0; let order: Spot[] = []; let colours = coloursOf(canvas); let frame = 0; let timer = 0; let width = 0; let height = 0;

  const show = () => { brush.setTransform(1, 0, 0, 1, 0, 0); brush.clearRect(0, 0, canvas.width, canvas.height); brush.drawImage(still, 0, 0); };
  const lay = () => {
    const box = canvas.getBoundingClientRect(); width = box.width; height = box.height;
    if (!width || !height) return;
    // On the site's own pages a flower fills two cells of the grid by two, as
    // the one in their corner does, and the lines are the grid's.
    const site = gridGeometry(width, width <= COMPACT); const cell = cells ? site.cellSize * (width <= COMPACT ? 4 : 2) : Math.max(30, Math.min(52, width / 30));
    const ratio = Math.min(2, window.devicePixelRatio || 1); const left = cells ? -((-site.offsetX) % cell) : 0; const top = cells ? 0 : (height % cell) - cell;
    for (const one of [canvas, still]) { one.width = Math.round(width * ratio); one.height = Math.round(height * ratio); }
    kept.setTransform(ratio, 0, 0, ratio, 0, 0); colours = coloursOf(canvas);
    if (!cells) {
      kept.strokeStyle = colours.line; kept.lineWidth = 1; kept.beginPath();
      for (let x = left + cell; x < width; x += cell) { kept.moveTo(Math.round(x) + 0.5, 0); kept.lineTo(Math.round(x) + 0.5, height); }
      for (let y = top + cell; y < height; y += cell) { kept.moveTo(0, Math.round(y) + 0.5); kept.lineTo(width, Math.round(y) + 0.5); }
      kept.stroke();
    }
    ({ order, round } = turns(spots(width, height, cell, left, top, cells ? [] : occupied(width, height))));
    order.forEach((spot, i) => draw(kept, spot, i < open || calm ? 1 : 0, petal, colours));
    show();
  };
  const bloom = () => {
    if (open >= order.length || document.visibilityState === 'hidden') { timer = window.setTimeout(bloom, EVERY); return; }
    // What is left of the first round, one after another; after it the next one alone.
    const from = open; const last = from < round ? round : from + 1; const apart = ROUND_TIME / Math.max(1, round); const began = performance.now();
    const step = (now: number) => {
      const at = (i: number) => (now - began - (i - from) * apart) / OPENING; const ratio = canvas.width / width;
      // Its cell is there already: only the petals are drawn over it.
      const petals = { ...colours, cell: 'transparent' };
      while (open < last && at(open) >= 1) { draw(kept, order[open], 1, petal, petals); open += 1; }
      show(); brush.setTransform(ratio, 0, 0, ratio, 0, 0);
      for (let i = open; i < last && at(i) > 0; i++) draw(brush, order[i], at(i), petal, petals);
      if (open < last) { frame = requestAnimationFrame(step); return; }
      timer = window.setTimeout(bloom, EVERY - OPENING);
    };
    frame = requestAnimationFrame(step);
  };
  lay();
  const sized = new ResizeObserver(() => { cancelAnimationFrame(frame); window.clearTimeout(timer); lay(); if (!calm) timer = window.setTimeout(bloom, 700); });
  sized.observe(canvas);
  return () => { sized.disconnect(); cancelAnimationFrame(frame); window.clearTimeout(timer); };
}

/** `look` names what the colours follow: the ground is laid again when it changes. `cells` lays it on the grid of the site's pages. */
export function Field({ look, cells = false }: { look: string; cells?: boolean }) {
  const place = useRef<HTMLCanvasElement>(null);
  useEffect(() => (place.current ? grow(place.current, cells) : undefined), [look, cells]);
  return <canvas ref={place} className="field" aria-hidden="true" />;
}
