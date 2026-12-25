/**
 * The ground of the garden: his grid, and the flowers of its cells. A first
 * round of them opens around the page; after it one opens every five seconds,
 * and the cell under the pointer opens and closes slowly behind it. It is
 * painted while something opens, and stands still between.
 */
import { memo, useEffect, useRef } from 'react';
import { bloom, FLOWER, spots, type Box, type Spot } from '../own/ground';
import { calm, fit } from '../own/paint';
import type { Plan } from './tabs';

const EVERY = 5000; const OPENING = 1300;
/** The first round: this part of the flowers, and how long it takes until its last one begins. */
const ROUND = 0.62; const ROUND_TIME = 2200;
/** How long a cell the pointer has left stays open. */
const LINGER = 1100;

/** Where the buttons stand, and where the tabs do, no flower opens: they grow round them. */
function taken({ columns, rows, phone, one, left, right, wide, top }: Plan): Box[] {
  if (phone) return [[0, 0, 3, 2], [columns - 3, 0, columns, 2], [1, 2, columns - 1, rows - 4], [columns / 2 - 4, rows - 3, columns / 2 + 4, rows]];
  return [[0, 1, 4, 7], [0, Math.floor(rows / 2) - 4, 4, Math.floor(rows / 2) + 4], [left, one ? 1 : top - 2, right + wide, rows - 3]];
}
/** In which order they open, and how many of them make up the first round. */
function turns(edges: Spot[][]): { order: Spot[]; round: number } {
  const first = edges.map((edge) => edge.slice(0, Math.ceil(edge.length * ROUND))); const later = edges.map((edge, i) => edge.slice(first[i].length));
  const along = [(a: Spot, b: Spot) => a.column - b.column, (a: Spot, b: Spot) => b.row - a.row, (a: Spot, b: Spot) => b.column - a.column, (a: Spot, b: Spot) => a.row - b.row];
  const order = first.flatMap((edge, i) => edge.sort(along[i])); const round = order.length;
  for (let i = 0; later.some((edge) => edge[i]); i++) for (const edge of later) if (edge[i]) order.push(edge[i]);
  return { order, round };
}

function grow(canvas: HTMLCanvasElement, plan: Plan): () => void {
  const { width, height, cell, row, columns, rows } = plan; const brush = fit(canvas, width, height); const still = document.createElement('canvas'); const kept = fit(still, width, height); if (!brush || !kept) return () => undefined;
  const figure = new Path2D(FLOWER); const quiet = calm();
  // A computed variable may still be a formula: a canvas is given what it comes to.
  const solve = (name: string) => { canvas.style.color = `var(${name})`; const value = getComputedStyle(canvas).color; canvas.style.color = ''; return value; };
  const own = { petal: solve('--petal'), heart: solve('--heart') }; const lit = { petal: solve('--lit'), heart: solve('--deep') }; const line = solve('--grid');
  const { order, round } = turns(spots(columns, rows, taken(plan))); let open = quiet ? order.length : 0; let frame = 0; let timer = 0; const under = new Map<string, { column: number; row: number; from: number; left: number | null }>();
  const strength = (spot: Spot) => 0.28 + 0.72 * spot.near; const put = (on: CanvasRenderingContext2D, column: number, line_: number, at: number, colours: typeof own, strong: number) => bloom(on, figure, column * cell, line_ * row, cell, row, at, colours, strong);
  kept.strokeStyle = line; kept.lineWidth = 1; kept.beginPath();
  for (let i = 1; i < columns; i++) { const x = Math.round(i * cell) + 0.5; kept.moveTo(x, 0); kept.lineTo(x, height); }
  for (let i = 1; i < rows; i++) { const y = Math.round(i * row) + 0.5; kept.moveTo(0, y); kept.lineTo(width, y); }
  kept.stroke(); for (let i = 0; i < open; i++) put(kept, order[i].column, order[i].row, 1, own, strength(order[i]));
  const show = () => { brush.clearRect(0, 0, width, height); brush.drawImage(still, 0, 0, width, height); }; show(); canvas.dataset.ready = '';

  // What is left of the first round, one after another; after it the next one alone.
  let from = 0; let last = 0; let began = 0; const apart = ROUND_TIME / Math.max(1, round);
  const step = (now: number) => {
    frame = 0; show();
    if (open < last) {
      const at = (i: number) => (now - began - (i - from) * apart) / OPENING;
      while (open < last && at(open) >= 1) { const spot = order[open]; put(kept, spot.column, spot.row, 1, own, strength(spot)); open += 1; }
      for (let i = open; i < last && at(i) > 0; i++) put(brush, order[i].column, order[i].row, at(i), own, strength(order[i]));
      if (open >= last) timer = window.setTimeout(next, EVERY - OPENING);
    }
    for (const [name, one] of under) {
      const out = one.left === null ? 0 : (now - one.left) / LINGER; if (out >= 1) { under.delete(name); continue; }
      put(brush, one.column, one.row, Math.min((now - one.from) / 420, 1 - Math.max(0, out)), lit, 0.9);
    }
    if (open < last || under.size) frame = requestAnimationFrame(step);
  };
  const go = () => { if (!frame) frame = requestAnimationFrame(step); };
  const next = () => {
    if (open >= order.length || document.visibilityState === 'hidden') { timer = window.setTimeout(next, EVERY); return; }
    from = open; last = from < round ? round : from + 1; began = performance.now(); go();
  };
  if (!quiet) timer = window.setTimeout(next, 350);
  // Only the bare ground answers the pointer, and only one that hovers.
  let at = '';
  const move = (event: PointerEvent) => {
    const bare = event.pointerType === 'mouse' && event.target instanceof Element && event.target.closest('[data-bare]') === event.target; const column = Math.floor(event.clientX / cell); const line_ = Math.floor(event.clientY / row); const name = bare ? `${column} ${line_}` : '';
    if (name === at) return; const now = performance.now(); const before = under.get(at); if (before) before.left = now; at = name;
    if (name) under.set(name, { column, row: line_, from: under.get(name)?.from ?? now, left: null }); go();
  };
  if (!quiet) window.addEventListener('pointermove', move, { passive: true });
  return () => { cancelAnimationFrame(frame); window.clearTimeout(timer); window.removeEventListener('pointermove', move); };
}

export const Field = memo(function Field({ look, plan }: { /** Painted anew when it changes. */ look: string; plan: Plan }) {
  const place = useRef<HTMLCanvasElement>(null);
  useEffect(() => (place.current ? grow(place.current, plan) : undefined), [look, plan]);
  return <canvas ref={place} className="field" data-figma="ground" aria-hidden="true" />;
});
