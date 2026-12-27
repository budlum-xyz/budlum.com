/**
 * From phone to phone: two holes in the ground that look like phones, with
 * somebody in each. One says something, it goes over to the other in his
 * cubes, one behind the other and round the corners of the ground, and the
 * other answers. As long as the cubes go over nobody there stands still.
 */
import { useEffect, useMemo, useRef } from 'react';
import { calm, seconds } from '../own/paint';
import { stage } from '../own/Ground';
import { CUBE, PETALS } from '../own/ground';
import type { Rig, Somebody } from '../own/living';
import { Meadow } from '../own/Meadow';
import { clamp } from '../own/shapes';
import { curve } from '../own/time';

const ONE: Somebody = { id: 'one', kind: { n: 8, tint: 'white' }, here: true }; const OTHER: Somebody = { id: 'other', kind: { n: 8, tint: 'purple' }, here: true };
/** How long a cube needs from one place to the next, and how many go together. */
const STEP = 0.085; const THERE = 7; const BACK = 5;
type Way = readonly (readonly [column: number, row: number])[];
/** Over the ground from one column to another: along a row, down a little, along, and up again. */
function way(from: number, to: number, row: number, turn: 1 | -1): Way {
  const out: [number, number][] = []; const right = to > from; const long = Math.abs(to - from) + 1; let r = row; for (let i = 0; i < long; i++) { const c = right ? from + i : from - i; const next = long < 12 ? (i >= 2 && i < long - 2 ? row + turn : row) : i >= long * 0.18 && i < long * 0.42 ? row + turn : i >= long * 0.62 && i < long * 0.84 ? row - turn : row; if (next !== r) { const by = Math.sign(next - r); while (r !== next) { out.push([right ? c - 1 : c + 1, r + by]); r += by; } } out.push([c, r]); } return out.filter((one, i) => !i || one[0] !== out[i - 1][0] || one[1] !== out[i - 1][1]);
}
type Send = { at: number; way: Way; count: number };

export function Phones({ label }: { label: string }) {
  const place = useRef<HTMLDivElement>(null); const rigs = useRef<{ a?: Rig; b?: Rig }>({});
  const [one, other] = useMemo(() => [(find: (id: string) => Rig | undefined) => { rigs.current.a = find('one'); }, (find: (id: string) => Rig | undefined) => { rigs.current.b = find('other'); }], []);
  useEffect(() => {
    const box = place.current; if (!box) return;
    if (calm()) {
      // Where nothing may move the way between them stays open, most of all in the middle.
      const lay = () => { const size = stage.size(); const [left, right] = [...box.querySelectorAll<HTMLElement>('.phone')].map((phone) => phone.getBoundingClientRect()); if (!size || !left || !right) return; const own = box.closest('.page')?.getBoundingClientRect() ?? box.getBoundingClientRect(); const [from, to] = [Math.round((left.right - own.left) / size.cell), Math.round((right.left - own.left) / size.cell) - 1]; const row = Math.round((left.top + left.height * 0.52 - own.top) / size.row); stage.rest(Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => [from + i, row, Math.max(0.25, 1 - (Math.abs(i - (to - from) / 2) / ((to - from) / 2 + 0.1)) * 0.8)])); };
      const later = () => requestAnimationFrame(() => requestAnimationFrame(lay)); later(); window.addEventListener('resize', later); return () => { window.removeEventListener('resize', later); stage.rest([]); };
    }
    const cubes = [...box.querySelectorAll<SVGElement>('.sent')]; let frame = 0; let seen = false; let next = seconds() + 1.6; let sends: Send[] = []; let lit = new Set<string>();
    /** One talk of theirs, `t` from its beginning. */
    const talk = (t: number) => {
      const size = stage.size(); const { a, b } = rigs.current; const [left, right] = [...box.querySelectorAll<HTMLElement>('.phone')].map((phone) => phone.getBoundingClientRect()); if (!size || !a || !b || !left || !right) return false; const own = box.getBoundingClientRect(); const column = (x: number) => Math.round((x - own.left) / size.cell); const row = Math.round((left.top + left.height * 0.52 - own.top) / size.row); const from = column(left.right); const to = column(right.left) - 1; if (to - from < 2) return false;
      const go = way(from, to, row, 1); const back = way(to, from, row + 1, -1); const e1 = 0.7 + STEP * (go.length + 1); const e2 = e1 + 1.7 + STEP * (back.length + 1); sends = [{ at: t + 0.7, way: go, count: THERE }, { at: t + e1 + 1.7, way: back, count: BACK }]; lit = new Set();
      a.look(t, 0.3, 8, 26, 's'); a.talk(t + 0.2, t + 1.4, 3); b.look(t + 0.8, 0.3, 14, -34, 's'); b.leaf(t + e1, 0.18, 14, -14, 'o'); b.leaf(t + e1 + 0.2, 0.3, 0, 0, 's'); b.nod(t + e1 + 0.5, 2, 13); b.talk(t + e1 + 1.3, t + e1 + 2.3, 9); a.look(t + e1 + 1.5, 0.3, 2, 34, 's'); a.leaf(t + e2, 0.18, 14, -14, 'o'); a.leaf(t + e2 + 0.2, 0.3, 0, 0, 's'); a.laugh(t + e2 + 0.5); a.look(t + e2 + 0.4, 0.3, 8, 26, 's'); b.look(t + e2 + 0.6, 0.3, 8, -26, 's'); next = t + e2 + 5.5; return true;
    };
    const paint = () => {
      frame = 0; if (!seen || document.visibilityState === 'hidden') return; const t = seconds(); const size = stage.size(); if (t > next && !talk(t)) next = t + 0.5; let n = 0;
      if (size) for (const { at, way: path, count } of sends) for (let i = 0; i < count; i++) {
        const cube = cubes[n]; n += 1; if (!cube) continue; const u = (t - at - i * STEP) / STEP; if (u < 0 || u > path.length + 1.6) { cube.style.visibility = 'hidden'; continue; }
        const k = Math.min(path.length - 1, Math.floor(u)); const part = k < path.length - 1 ? curve('s', clamp(u - k)) : 0; const [c, r] = path[k]; const [d, s] = path[Math.min(path.length - 1, k + 1)]; const large = Math.min(0.3 + 0.7 * curve('b', clamp((u * STEP) / 0.14)), 1 - 0.8 * curve('i', clamp(((u - path.length) * STEP) / 0.14)));
        cube.style.visibility = 'visible'; cube.style.opacity = String(Math.min(clamp((u * STEP) / 0.06), 1 - clamp(((u - path.length) * STEP - 0.06) / 0.08))); cube.style.transform = `translate(${(c + (d - c) * part) * size.cell}px, ${(r + (s - r) * part) * size.row}px) scale(${large})`;
        // Where the last of them has gone the cubes of the ground stay open for a moment.
        if (i === count - 1 && u >= 1) { const key = `${at} ${k}`; if (!lit.has(key)) { lit.add(key); stage.open(c, r); } }
      }
      frame = requestAnimationFrame(paint);
    };
    const go = () => { if (!frame && seen) frame = requestAnimationFrame(paint); }; const watched = new IntersectionObserver((looks) => { seen = looks[looks.length - 1].isIntersecting; go(); }); watched.observe(box); document.addEventListener('visibilitychange', go);
    return () => { cancelAnimationFrame(frame); watched.disconnect(); document.removeEventListener('visibilitychange', go); };
  }, []);
  const stands = (ry: number) => (width: number, height: number) => ({ stands: [{ x: width / 2, y: height, s: Math.min(width / 415, height / 410), stem: 190, bend: ry / 2, rx: 8, ry }] }); const here = useMemo(() => [stands(30), stands(-30)], []);
  return <div ref={place} className="phones" role="img" aria-label={label}>{([[ONE, one], [OTHER, other]] as const).map(([who, act], i) => <div key={who.id} className={`phone${i ? ' is-other' : ''}`}><i data-hole="" /><i data-hole="" /><i data-hole="" /><Meadow people={[who]} shadow={false} grows act={act} scene={here[i]} rest={Infinity} /></div>)}
    {Array.from({ length: THERE + BACK }, (_, i) => <svg key={i} className="sent cube is-full" viewBox={`0 0 ${CUBE} ${CUBE}`}><rect width={CUBE} height={CUBE} /><path d={PETALS} /></svg>)}</div>;
}
