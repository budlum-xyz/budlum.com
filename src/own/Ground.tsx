/**
 * The ground of a page. It is painted once, cube by cube, and after that only
 * where something happens: where a place opens, where the pointer goes, where
 * somebody presses. What stands on the page says which cubes it needs with
 * `data-hole`: in cubes, or nothing at all, and then they are counted here.
 */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { cells, type Cells } from './cells.ts';
import { coloursOf } from './colour.ts';
import { Cubes, CUBE, PETALS, readHoles, steps, STRENGTH, type Hole } from './ground.ts';
import { calm, seconds } from './paint.ts';

type Stage = { rest: (cubes: readonly (readonly [column: number, row: number, part: number])[]) => void; open: (column: number, row: number, part?: number, wait?: number) => void; wave: (column: number, row: number) => void; stand: (column: number, row: number) => void; size: () => Cells | null; /** A flower came down here: the cubes round it feel it. */ land: (column: number, row: number) => void; /** Whether a cube is there, and not a place for something. */ free: (column: number, row: number) => boolean;
  /** The whole ground goes along by so many pixels, until it settles: then every cube lies in its row again. With `page` everything that stands on it goes along: the page itself is moved, and what is in `.nest` is on another row then. */ slide: (by: number, page?: boolean) => void; settle: () => void; /** How many rows the page was moved. */ rolled: () => number };
/** The ground that is there now, for what moves over it. */
export const stage: Stage = { rest: () => undefined, open: () => undefined, wave: () => undefined, stand: () => undefined, size: () => null, land: () => undefined, free: () => false, slide: () => undefined, settle: () => undefined, rolled: () => 0 };
/** Whoever stands on the ground is told when it begins to move, and when it lies still. */
export const slides = new Set<(on: boolean) => void>();
const tellSlide = (on: boolean) => slides.forEach((one) => one(on));

/** Which cubes are open: on a wide page, and on a phone. */
const SEED = { wide: 7, phone: 21 };
type Props = { /** As long as the page, and not only as what is seen of it. */ long?: boolean; /** Cubes that are missing only for their pattern. */ bare?: (size: Cells) => readonly Hole[]; /** Whether more of them are missing at the corners of a large place. */ stepped?: boolean; /** Over how many rows the open cubes are strewn, if that is not the whole ground. */ sown?: (size: Cells) => number; /** Something else paints it for now: here it only keeps its measure. */ asleep?: boolean };

export function Ground({ long = false, bare, stepped = true, sown, asleep = false }: Props) {
  const place = useRef<HTMLDivElement>(null); /** How far the page was moved, in rows and parts of one. */ const far = useRef(0); const { ground, ink, hue } = useLook(); const latest = useRef({ bare, stepped, sown, asleep }); latest.current = { bare, stepped, sown, asleep }; /** Another pattern, or awake again. */ const anew = useRef<() => void>(() => undefined); /** Puts the colours on that the page has now. */ const dress = useRef<() => void>(() => undefined);
  useEffect(() => {
    const box = place.current; const canvas = box?.querySelector('canvas'); const brush = canvas?.getContext('2d'); if (!box || !canvas || !brush) return;
    const root = document.documentElement; const cubes = new Cubes(SEED.wide); const quiet = calm(); const petals = new Path2D(PETALS); let size: Cells | null = null; let ratio = 1; let frame = 0; let before = 0; let key = ''; let colours = { line: '', open: '' }; const tiles = new Map<string, HTMLCanvasElement>(); const strips = new Map<string, HTMLCanvasElement>();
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
    /** A row of them, all there and none of them open. Where a line is one pixel the last row has one more under it. */
    const strip = (h: number, last: boolean) => {
      const fine = ratio >= 1.5; const name = `${h} ${last && !fine}`; const had = strips.get(name); if (had) return had; const made = document.createElement('canvas'); made.width = canvas.width; made.height = h; const pen = made.getContext('2d'); if (!pen) return made; const half = Math.max(1, Math.round(ratio / 2)); pen.fillStyle = colours.line;
      for (let c = 0; c < cubes.columns; c++) { const [left, w] = [x(c), x(c + 1) - x(c)]; pen.fillRect(left, 0, w, half); pen.fillRect(left, half, half, h - half); if (fine || c === cubes.columns - 1) pen.fillRect(left + w - half, half, half, h - half); if (fine || last) pen.fillRect(left + half, h - half, w - (fine ? 2 : 1) * half, half); pen.drawImage(tile(w, h), left, 0); }
      strips.set(name, made); return made;
    };
    /** All of it at once: one row after another, and then each cube that is not there, that is open, or that ends beside a place. */
    const floor = (t: number) => {
      const { columns, rows } = cubes; const fine = ratio >= 1.5; brush.clearRect(0, 0, canvas.width, canvas.height); for (let r = 0; r < rows; r++) brush.drawImage(strip(y(r + 1) - y(r), r === rows - 1), 0, y(r));
      for (let i = 0; i < columns * rows; i++) if (!cubes.there(i, t) || cubes.open(i, t) || cubes.light(i, t) || (!fine && ((i % columns < columns - 1 && !cubes.there(i + 1, t)) || (i + columns < columns * rows && !cubes.there(i + columns, t))))) cube(i, t);
    };
    /** The whole ground as one sheet, with no place in it: it is what moves. */
    let sheet: HTMLCanvasElement | null = null; let sheetOf = ''; let slid: number | null = null;
    const whole = () => {
      const name = `${canvas.width} ${canvas.height} ${colours.line} ${colours.open}`; if (sheet && sheetOf === name) return sheet; sheet ??= document.createElement('canvas'); sheetOf = name; sheet.width = canvas.width; sheet.height = canvas.height; const pen = sheet.getContext('2d'); if (!pen) return sheet;
      for (let r = 0; r < cubes.rows; r++) {
        const top = y(r); const h = y(r + 1) - top; pen.drawImage(strip(h, false), 0, top); for (let c = 0; c < cubes.columns; c++) { const level = cubes.level(r * cubes.columns + c, 0); if (level === undefined) continue; const left = x(c); const w = x(c + 1) - left; pen.save(); pen.fillStyle = colours.open; pen.globalAlpha = STRENGTH[level]; pen.translate(left, top); pen.scale(w / CUBE, h / CUBE); pen.fill(petals); pen.restore(); }
      }
      return sheet;
    };
    /** The page itself moves: by so many rows until now, and what stands on it with it. */
    let rolled = Math.round(far.current); let pages = false; let rolling: Hole[] = []; let standing: Hole[] = [];
    const drawRolled = () => {
      if (!size || slid === null) return; const { rows } = cubes; const high = canvas.height; const long = rows * size.row; const at = Math.round((((cubes.roll * size.row + slid) % long) + long) % long * ratio); const all = whole(); brush.clearRect(0, 0, canvas.width, high); brush.drawImage(all, 0, -at); if (at) brush.drawImage(all, 0, high - at); const thin = Math.max(1, Math.round(ratio / 2)); brush.fillStyle = colours.line;
      const take = ([c, r, w, h]: Hole, by: number) => { const [left, right, top, bottom] = [x(c), x(c + w), Math.round((r * (size?.row ?? 0) - by) * ratio), Math.round(((r + h) * (size?.row ?? 0) - by) * ratio)]; if (bottom < 0 || top > high) return; brush.clearRect(left, top, right - left, bottom - top); brush.fillRect(left, top - thin, right - left, thin); brush.fillRect(left, bottom, right - left, thin); };
      for (const one of rolling) take(one, rolled * size.row + slid); for (const one of standing) take(one, 0);
    };
    /** The sheet where it is now, twice, one under the other; and the places that stay where they are, taken out of it. */
    const drawSlid = (t: number) => {
      if (pages) { drawRolled(); return; }
      if (!size || slid === null) return; const { columns, rows } = cubes; const high = canvas.height; const at = Math.round((((cubes.roll * size.row + slid) % (rows * size.row)) + rows * size.row) % (rows * size.row) * ratio); const all = whole(); brush.clearRect(0, 0, canvas.width, high); brush.drawImage(all, 0, -at); if (at) brush.drawImage(all, 0, high - at);
      const thin = Math.max(1, Math.round(ratio / 2)); brush.fillStyle = colours.line;
      for (let c = 0; c < columns; c++) for (let r = 0; r < rows;) { if (cubes.there(r * columns + c, t)) { r += 1; continue; } let end = r; while (end + 1 < rows && !cubes.there((end + 1) * columns + c, t)) end += 1; const [left, top, right, bottom] = [x(c), y(r), x(c + 1), y(end + 1)]; brush.clearRect(left, top, right - left, bottom - top); if (r > 0) brush.fillRect(left, top - thin, right - left, thin); if (end + 1 < rows) brush.fillRect(left, bottom, right - left, thin); r = end + 1; }
    };
    const draw = () => { frame = 0; const t = seconds(); if (slid !== null) { cubes.step(t, before); before = t; cubes.dirty.clear(); drawSlid(t); if (t < slideEnds) frame = requestAnimationFrame(draw); return; } const more = cubes.step(t, before); before = t; if (cubes.dirty.size >= cubes.columns * cubes.rows) floor(t); else for (const i of cubes.dirty) cube(i, t); cubes.dirty.clear(); if (more) frame = requestAnimationFrame(draw); }; const go = () => { if (!frame && !latest.current.asleep) { before = seconds() - 0.001; frame = requestAnimationFrame(draw); } };
    let slideEnds = 0;
    dress.current = () => { const [line, open] = coloursOf(['grid', 'opened'], box); if (line === colours.line && open === colours.open) return; colours = { line, open }; tiles.clear(); strips.clear(); cubes.all(); go(); };
    /** Which cubes are taken, read from what stands on the page. */
    const read = () => {
      if (!size || latest.current.asleep) return; const found: Hole[] = []; const along: Hole[] = []; const own = box.getBoundingClientRect(); const now = size;
      // What takes the whole page for itself has the ground for itself as well.
      const alone = document.querySelector<HTMLElement>('dialog[open][data-stage]'); for (const one of alone ? [alone, ...alone.querySelectorAll<HTMLElement>('[data-hole]')] : document.querySelectorAll<HTMLElement>('[data-hole]')) {
        const said = one.dataset.hole; if (said) { (one.closest('.nest') ? along : found).push(...readHoles(said)); continue; } const at = one.getBoundingClientRect(); if (!at.width || !at.height) continue; const near = (v: number) => Math.round(v * 20) / 20;
        const [a, b, c, d] = [(at.left - own.left) / now.cell, (at.top - own.top) / now.row, (at.right - own.left) / now.cell, (at.bottom - own.top) / now.row].map(near); found.push([Math.floor(a), Math.floor(b), Math.ceil(c) - Math.floor(a), Math.ceil(d) - Math.floor(b)]);
      }
      // What goes along with the page says where it stands on it, however far that was moved.
      const more = latest.current.bare?.(now) ?? []; const on = (by: number) => ([c, r, w, h]: Hole): Hole => [c, r + by, w, h]; const corners = latest.current.stepped ? steps([...along, ...found.map(on(rolled))], cubes.columns, Math.max(cubes.rows, rolled + cubes.rows)) : []; rolling = [...along, ...corners]; standing = [...found, ...more];
      const all = [...standing, ...rolling.map(on(-rolled))]; const next = JSON.stringify(all); if (next === key) return; key = next; cubes.holes(all, seconds(), quiet || slid !== null); go();
    };
    let strewnOver = 0; let slept = false; const sized = () => {
      // A long page on a phone keeps its rows while it is as wide as it was: its bars come and go as one reads, and nothing on the page moves for that.
      const wide = root.clientWidth; const stays = long && size?.phone && size.width === wide && size.height * 2 > window.innerHeight; const seen = cells(wide, stays ? size?.height ?? 0 : long ? window.innerHeight : box.clientHeight || window.innerHeight); const high = long ? Math.max(box.clientHeight, seen.height) : seen.height; const rows = long ? Math.max(seen.rows, Math.ceil(high / seen.row - 0.02)) : seen.rows; const dense = Math.min(window.devicePixelRatio || 1, high > 2400 ? 1.5 : 2);
      /* In a window in which a cube is no point wide there is nothing to paint. */ if (Math.min(seen.cell, seen.row) * dense < 1) return;
      const strewn = latest.current.sown?.(seen) ?? rows; if (size && !slept && size.width === seen.width && size.row === seen.row && cubes.rows === rows && ratio === dense && strewn === strewnOver) return; strewnOver = strewn; size = { ...seen, rows }; root.style.setProperty('--c', `${seen.cell}px`); root.style.setProperty('--r', `${seen.row}px`); root.style.setProperty('--columns', String(seen.columns)); root.style.setProperty('--rows', String(seen.rows));
      // Asleep it stays as it was painted last.
      slept = Boolean(latest.current.asleep); if (slept) return; ratio = dense; if (slid !== null && pages) slid = (far.current - rolled) * size.row;
      canvas.width = Math.round(seen.columns * seen.cell * ratio); canvas.height = Math.round(rows * seen.row * ratio); canvas.style.height = `${rows * seen.row}px`; tiles.clear(); strips.clear(); cubes.size(seen.columns, rows, seen.phone ? SEED.phone : SEED.wide, strewn); key = ''; read(); cubes.all();
      // What was painted is gone with the old size. It is there again before anybody sees the page.
      if (!colours.line) { go(); return; } cancelAnimationFrame(frame); before = seconds() - 0.001; draw();
    };
    let asked = 0; let gone = false; const ask = () => { if (!asked && !gone) asked = requestAnimationFrame(() => { asked = 0; if (long) sized(); read(); }); };
    // Where nothing may move a size still changes, as the shortest of transitions: it is read again when that is over.
    const over = (event: TransitionEvent) => { if (event.target instanceof Element && event.target.hasAttribute('data-hole')) ask(); }; if (quiet) document.addEventListener('transitionend', over);
    const at = (event: { clientX: number; clientY: number }) => { const own = box.getBoundingClientRect(); return size ? [(event.clientX - own.left) / size.cell, (event.clientY - own.top) / size.row] as const : null; };
    /** The mouse, and a finger as long as it does not move the page. */
    const move = (event: PointerEvent) => { /* Let go of where nothing is heard of it: over another window, or in a menu of the browser. */ if (held && !(event.buttons & 1)) letGo(); if (held) { held.at = at(event) ?? held.at; return; } if (slid !== null || latest.current.asleep) return; const p = at(event); if (p) { cubes.touch(p[0], p[1], seconds()); go(); } };
    const out = (event: PointerEvent | Event) => { if ('relatedTarget' in event && event.relatedTarget) return; cubes.leave(seconds()); go(); }; const away = (event: Event) => { letGo(); out(event); };
    /** Held down, the place under the pointer breathes: rings go out from it one after another, and when it is let go one last large one. */
    let held: { at: readonly [number, number]; timer: number; n: number } | null = null; const HOLDS = 340; const BREATH = 170;
    const breathe = () => { if (!held) return; const { at: [px, py], n } = held; const t = seconds(); if (slid === null) { cubes.ring(px, py, t, (n % 4) + 0.6, 0.86 - (n % 4) * 0.16); if (n % 4 === 0) cubes.bloom(Math.floor(px), Math.floor(py), t, 1, 0.1, true); go(); } held.n += 1; held.timer = window.setTimeout(breathe, BREATH + (n % 4 === 3 ? BREATH : 0)); };
    const letGo = () => { if (!held) return; window.clearTimeout(held.timer); const { at: [px, py], n } = held; held = null; if (n > 1 && slid === null) { cubes.wave(px, py, seconds(), Math.min(11, 5 + n * 0.4)); go(); } };
    const lift = (event: PointerEvent) => { letGo(); if (event.pointerType === 'touch') out(event); };
    const press = (event: PointerEvent) => { if (latest.current.asleep) return; if (event.target instanceof Element && event.target.closest('[data-hole], a, button, input, textarea, [role="slider"]')) return; const p = at(event); if (p) { cubes.wave(p[0], p[1], seconds()); go(); letGo(); if (event.button === 0) held = { at: p, n: 0, timer: window.setTimeout(breathe, HOLDS) }; } };
    sized(); dress.current(); box.classList.add('is-there'); anew.current = () => { sized(); key = ''; read(); cubes.all(); go(); };
    const watched = new MutationObserver((all) => { if (all.some((one) => !(one.target instanceof Element && one.target.closest('.ground')))) ask(); }); watched.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-hole', 'hidden', 'open'] });
    const wide = new ResizeObserver(() => { sized(); ask(); }); wide.observe(box); window.addEventListener('resize', sized); void document.fonts?.ready.then(ask);
    if (!quiet) { window.addEventListener('pointermove', move, { passive: true }); window.addEventListener('pointerdown', press, { passive: true }); for (const name of ['pointerup', 'pointercancel'] as const) window.addEventListener(name, lift, { passive: true }); document.addEventListener('pointerout', out); window.addEventListener('blur', away); }
    stage.rest = (list) => { cubes.rest(list); go(); }; stage.open = (column, row, part = 1, wait = 0) => { if (!quiet) { cubes.bloom(Math.floor(column), Math.floor(row), seconds() + wait, part, 0, true); go(); } }; stage.wave = (column, row) => { if (!quiet) { cubes.wave(column, row, seconds()); go(); } }; stage.stand = (column, row) => { cubes.stand(column, row, quiet ? -9 : seconds()); cubes.all(); go(); }; stage.size = () => size;
    stage.land = (column, row) => { if (!quiet && slid === null) { cubes.wave(column, row, seconds(), 3.1, 0.62); go(); } }; stage.free = (column, row) => column >= 0 && row >= 0 && column < cubes.columns && row < cubes.rows && cubes.there(row * cubes.columns + column, seconds());
    stage.rolled = () => rolled; stage.slide = (by, page = false) => { if (slid !== null && pages !== page) stage.settle(); if (slid === null) { /* What was broken off between two rows goes on from there. */ slid = page && size ? (far.current - rolled) * size.row : 0; pages = page; letGo(); cubes.stand(-1, -1, seconds()); tellSlide(true); } slid += by; if (page && size) far.current += by / size.row; slideEnds = seconds() + 0.3; go(); };
    stage.settle = () => { if (slid === null || !size) return; const to = Math.round(far.current); const by = pages ? to - rolled : Math.round(slid / size.row); if (pages) { rolled = to; read(); } slid = null; cubes.moved(by); go(); tellSlide(false); };
    return () => { gone = true; dress.current = () => undefined; anew.current = () => undefined; letGo(); cancelAnimationFrame(frame); cancelAnimationFrame(asked); document.removeEventListener('transitionend', over); watched.disconnect(); wide.disconnect(); window.removeEventListener('resize', sized); window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', press); for (const name of ['pointerup', 'pointercancel'] as const) window.removeEventListener(name, lift); document.removeEventListener('pointerout', out); window.removeEventListener('blur', away); stage.rest = () => undefined; stage.open = () => undefined; stage.wave = () => undefined; stage.stand = () => undefined; stage.size = () => null; stage.land = () => undefined; stage.free = () => false; stage.slide = () => undefined; stage.settle = () => undefined; stage.rolled = () => 0; };
  }, [long]);
  // Other colours are painted, and that is all: what is open, what goes on and how far the page was moved stays as it is.
  useEffect(() => { dress.current(); }, [ground, ink, hue]);
  const first = useRef(true); useEffect(() => { if (first.current) { first.current = false; return; } anew.current(); }, [sown, asleep]);
  return <div ref={place} className={`ground${long ? ' is-long' : ''}`} aria-hidden="true" data-testid="background-grid"><canvas /></div>;
}
