/**
 * The ground of a page. It is painted once, cube by cube, and after that only
 * where something happens: where a place opens, where the pointer goes, where
 * somebody presses. What stands on the page says which cubes it needs with
 * `data-hole`: in cubes, or nothing at all, and then they are counted here.
 */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { cells, type Cells } from './cells.ts';
import { colourOf } from './colour.ts';
import { Cubes, CUBE, PETALS, readHoles, steps, type Hole } from './ground.ts';
import { calm, seconds } from './paint.ts';

type Stage = { rest: (cubes: readonly (readonly [column: number, row: number, part: number])[]) => void; open: (column: number, row: number, part?: number, wait?: number) => void; wave: (column: number, row: number) => void; stand: (column: number, row: number) => void; size: () => Cells | null };
/** The ground that is there now, for what moves over it. */
export const stage: Stage = { rest: () => undefined, open: () => undefined, wave: () => undefined, stand: () => undefined, size: () => null };

/** Which cubes are open: on a wide page, and on a phone. */
const SEED = { wide: 7, phone: 21 };
type Props = { /** As long as the page, and not only as what is seen of it. */ long?: boolean; /** Cubes that are missing only for their pattern. */ bare?: (size: Cells) => readonly Hole[]; /** Whether more of them are missing at the corners of a large place. */ stepped?: boolean };

export function Ground({ long = false, bare, stepped = true }: Props) {
  const place = useRef<HTMLDivElement>(null); const { ground, ink, hue } = useLook(); const latest = useRef({ bare, stepped }); latest.current = { bare, stepped };
  useEffect(() => {
    const box = place.current; const canvas = box?.querySelector('canvas'); const brush = canvas?.getContext('2d'); if (!box || !canvas || !brush) return;
    const root = document.documentElement; const cubes = new Cubes(SEED.wide); const quiet = calm(); const petals = new Path2D(PETALS); let size: Cells | null = null; let ratio = 1; let frame = 0; let before = 0; let key = ''; let colours = { line: '', open: '' }; const tiles = new Map<string, HTMLCanvasElement>();
    const x = (column: number) => Math.round(column * (size?.cell ?? 0) * ratio); const y = (row: number) => Math.round(row * (size?.row ?? 0) * ratio);
    /** The petals of a cube as lines, inside their own edge. */
    const tile = (w: number, h: number) => {
      const name = `${w} ${h}`; const had = tiles.get(name); if (had) return had; const made = document.createElement('canvas'); made.width = w; made.height = h; const pen = made.getContext('2d'); if (!pen) return made;
      pen.scale(w / CUBE, h / CUBE); pen.clip(petals); pen.strokeStyle = colours.line; pen.lineWidth = (1.5 * ratio * CUBE) / w; pen.stroke(petals); tiles.set(name, made); return made;
    };
    const cube = (i: number, t: number) => {
      if (!size) return; const c = i % cubes.columns; const r = Math.floor(i / cubes.columns); if (r >= cubes.rows) return; const [left, top, right, bottom] = [x(c), y(r), x(c + 1), y(r + 1)]; const [w, h] = [right - left, bottom - top]; brush.clearRect(left, top, w, h); if (!cubes.there(i, t)) return;
      // A line lies half on this side and half on the other; where one pixel is all there is, it lies above and on the left.
      const half = Math.max(1, Math.round(ratio / 2)); const fine = ratio >= 1.5; brush.fillStyle = colours.line; brush.fillRect(left, top, w, half); brush.fillRect(left, top + half, half, h - half);
      if (fine || c === cubes.columns - 1 || !cubes.there(i + 1, t)) brush.fillRect(right - half, top + half, half, h - half); if (fine || !cubes.there(i + cubes.columns, t)) brush.fillRect(left + half, bottom - half, w - (fine ? 2 : 1) * half, half);
      brush.drawImage(tile(w, h), left, top); const lit = cubes.light(i, t); const rest = cubes.open(i, t); if (!lit && !rest) return; brush.fillStyle = colours.open;
      if (rest) { brush.save(); brush.globalAlpha = lit ? Math.max(rest, 0) : rest; brush.translate(left, top); brush.scale(w / CUBE, h / CUBE); brush.fill(petals); brush.restore(); }
      if (lit && lit.alpha > rest) { brush.save(); brush.globalAlpha = lit.alpha - rest * lit.alpha; brush.translate(left + w / 2, top + h / 2); brush.scale((w / CUBE) * lit.size, (h / CUBE) * lit.size); brush.translate(-CUBE / 2, -CUBE / 2); brush.fill(petals); brush.restore(); }
    };
    const draw = () => { frame = 0; const t = seconds(); const more = cubes.step(t, before); before = t; for (const i of cubes.dirty) cube(i, t); cubes.dirty.clear(); if (more) frame = requestAnimationFrame(draw); }; const go = () => { if (!frame) { before = seconds() - 0.001; frame = requestAnimationFrame(draw); } };
    const dress = () => { colours = { line: colourOf('grid', box), open: colourOf('opened', box) }; tiles.clear(); cubes.all(); go(); };
    /** Which cubes are taken, read from what stands on the page. */
    const read = () => {
      if (!size) return; const found: Hole[] = []; const own = box.getBoundingClientRect(); const now = size;
      // What takes the whole page for itself has the ground for itself as well.
      const alone = document.querySelector<HTMLElement>('dialog[open][data-stage]'); for (const one of alone ? [alone, ...alone.querySelectorAll<HTMLElement>('[data-hole]')] : document.querySelectorAll<HTMLElement>('[data-hole]')) {
        const said = one.dataset.hole; if (said) { found.push(...readHoles(said)); continue; } const at = one.getBoundingClientRect(); if (!at.width || !at.height) continue; const near = (v: number) => Math.round(v * 20) / 20;
        const [a, b, c, d] = [(at.left - own.left) / now.cell, (at.top - own.top) / now.row, (at.right - own.left) / now.cell, (at.bottom - own.top) / now.row].map(near); found.push([Math.floor(a), Math.floor(b), Math.ceil(c) - Math.floor(a), Math.ceil(d) - Math.floor(b)]);
      }
      const more = latest.current.bare?.(now) ?? []; const all = [...found, ...more, ...(latest.current.stepped ? steps(found, cubes.columns, cubes.rows) : [])]; const next = JSON.stringify(all); if (next === key) return; key = next; cubes.holes(all, seconds(), quiet); go();
    };
    const sized = () => {
      const wide = root.clientWidth; const seen = cells(wide, long ? window.innerHeight : box.clientHeight || window.innerHeight); const high = long ? Math.max(box.clientHeight, window.innerHeight) : seen.height; const rows = long ? Math.max(seen.rows, Math.ceil(high / seen.row - 0.02)) : seen.rows; const dense = Math.min(window.devicePixelRatio || 1, high > 2400 ? 1.5 : 2);
      if (size && size.width === seen.width && size.row === seen.row && cubes.rows === rows && ratio === dense) return; size = { ...seen, rows }; ratio = dense; root.style.setProperty('--c', `${seen.cell}px`); root.style.setProperty('--r', `${seen.row}px`); root.style.setProperty('--columns', String(seen.columns)); root.style.setProperty('--rows', String(seen.rows));
      canvas.width = Math.round(wide * ratio); canvas.height = Math.round(rows * seen.row * ratio); canvas.style.height = `${rows * seen.row}px`; tiles.clear(); cubes.size(seen.columns, rows, seen.phone ? SEED.phone : SEED.wide); key = ''; read(); cubes.all(); go();
    };
    let asked = 0; const ask = () => { if (!asked) asked = requestAnimationFrame(() => { asked = 0; if (long) sized(); read(); }); };
    const at = (event: { clientX: number; clientY: number }) => { const own = box.getBoundingClientRect(); return size ? [(event.clientX - own.left) / size.cell, (event.clientY - own.top) / size.row] as const : null; };
    /** The mouse, and a finger as long as it does not move the page. */
    const move = (event: PointerEvent) => { const p = at(event); if (p) { cubes.touch(p[0], p[1], seconds()); go(); } };
    const out = (event: PointerEvent | Event) => { if ('relatedTarget' in event && event.relatedTarget) return; cubes.leave(seconds()); go(); };
    const lift = (event: PointerEvent) => { if (event.pointerType === 'touch') out(event); };
    const press = (event: PointerEvent) => { if (event.target instanceof Element && event.target.closest('[data-hole], a, button, input, textarea, [role="slider"]')) return; const p = at(event); if (p) { cubes.wave(p[0], p[1], seconds()); go(); } };
    sized(); dress(); box.classList.add('is-there');
    const watched = new MutationObserver((all) => { if (all.some((one) => !(one.target instanceof Element && one.target.closest('.ground')))) ask(); }); watched.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-hole', 'hidden', 'open'] });
    // Where nothing may move, a thing still has its old size in the frame in which it changes, and the new one only when that is over.
    const settled = (event: TransitionEvent) => { if (event.target instanceof Element && event.target.hasAttribute('data-hole')) ask(); }; document.addEventListener('transitionend', settled);
    const wide = new ResizeObserver(() => { sized(); ask(); }); wide.observe(box); window.addEventListener('resize', sized); void document.fonts?.ready.then(ask);
    if (!quiet) { window.addEventListener('pointermove', move, { passive: true }); window.addEventListener('pointerdown', press, { passive: true }); for (const name of ['pointerup', 'pointercancel'] as const) window.addEventListener(name, lift, { passive: true }); document.addEventListener('pointerout', out); window.addEventListener('blur', out); }
    stage.rest = (list) => { cubes.rest(list); go(); }; stage.open = (column, row, part = 1, wait = 0) => { if (!quiet) { cubes.bloom(Math.floor(column), Math.floor(row), seconds() + wait, part, 0, true); go(); } }; stage.wave = (column, row) => { if (!quiet) { cubes.wave(column, row, seconds()); go(); } }; stage.stand = (column, row) => { cubes.stand(column, row, quiet ? -9 : seconds()); cubes.all(); go(); }; stage.size = () => size;
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(asked); watched.disconnect(); wide.disconnect(); document.removeEventListener('transitionend', settled); window.removeEventListener('resize', sized); window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', press); for (const name of ['pointerup', 'pointercancel'] as const) window.removeEventListener(name, lift); document.removeEventListener('pointerout', out); window.removeEventListener('blur', out); stage.rest = () => undefined; stage.open = () => undefined; stage.wave = () => undefined; stage.stand = () => undefined; stage.size = () => null; };
    // The colours are read again when any of the three changes.
  }, [long, ground, ink, hue]);
  return <div ref={place} className={`ground${long ? ' is-long' : ''}`} aria-hidden="true" data-testid="background-grid"><canvas /></div>;
}
