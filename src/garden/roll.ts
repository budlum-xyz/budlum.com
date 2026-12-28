/**
 * The page itself, where it is longer than what is seen of it: with two tabs
 * under each other it may be. It moves by whole cubes, with the ground and with
 * everything that stands on it, and the buttons stay. What can be read on in a
 * tab under the pointer is read first.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { stage } from '../own/Ground.tsx';
import { calm } from '../own/paint.ts';
import type { Plan } from './tabs.ts';

/** How much of what is left it goes on in a sixtieth of a second. */
const PACE = 0.2;
/** Whether something between the pointer and the page can still be moved that way by itself. */
function reads(target: EventTarget | null, within: HTMLElement, by: number): boolean {
  for (let one = target instanceof Element ? target : null; one && one !== within; one = one.parentElement) { if (one.scrollHeight - one.clientHeight < 2 || !/auto|scroll/.test(getComputedStyle(one).overflowY)) continue; if (by > 0 ? one.scrollTop + one.clientHeight < one.scrollHeight - 1 : one.scrollTop > 0) return true; } return false;
}
export type Roll = { /** Where the page is at this moment, in rows and parts of one, and whether it moves. */ at: () => number; moves: () => boolean; /** So many rows further. */ by: (rows: number) => void; /** These rows of the page are to be seen. */ show: (from: number, to: number) => void };
export function useRoll(nest: RefObject<HTMLDivElement | null>, limit: number, plan: Plan, onMove: (on: boolean) => void): Roll {
  const now = useRef({ limit, plan, onMove, /** Where the page is, and to which row it goes. */ at: 0, to: 0, /** How high a row was when that was measured. */ row: plan.row, frame: 0, on: false, last: 0, sum: 0 }); Object.assign(now.current, { limit, plan, onMove });
  const roll = useMemo(() => {
    const lay = () => { const place = nest.current; const { at } = now.current; if (place) place.style.transform = at ? `translate3d(0, ${-at}px, 0)` : ''; };
    const over = () => { const state = now.current; state.on = false; stage.settle(); state.onMove(false); };
    const step = (t: number) => { const state = now.current; const goal = state.to * state.plan.row; const left = goal - state.at; const part = 1 - (1 - PACE) ** Math.min(4, (t - (state.last || t - 16)) / 16.7); state.last = t; const by = Math.abs(left) < 0.6 ? left : left * part; state.at += by; stage.slide(by, true); lay(); if (Math.abs(goal - state.at) < 0.01) { state.at = goal; state.frame = 0; over(); } else state.frame = requestAnimationFrame(step); };
    const go = (row: number) => {
      const state = now.current; state.to = Math.max(0, Math.min(state.limit, Math.round(row))); const goal = state.to * state.plan.row; if (goal === state.at) return;
      if (calm()) { stage.slide(goal - state.at, true); state.at = goal; lay(); stage.settle(); return; } if (!state.on) { state.on = true; state.last = 0; state.onMove(true); } if (!state.frame) state.frame = requestAnimationFrame(step);
    };
    /** Nobody looks at it any more. */
    const end = () => { const state = now.current; cancelAnimationFrame(state.frame); state.frame = 0; if (state.on) over(); };
    return { go, lay, end, at: () => now.current.at / now.current.plan.row, moves: () => now.current.on, by: (rows: number) => go(now.current.to + rows), show: (from: number, to: number) => { const { to: at, plan: { rows } } = now.current; if (from < at + 2) go(from - 2); else if (to > at + rows - 1) go(to - rows + 1); } };
  }, [nest]);
  // Shorter than it was, it comes back as far as there is something; and a cube of another size leaves it on its row.
  useEffect(() => { if (now.current.to > limit) roll.go(limit); }, [limit, roll]); useLayoutEffect(() => { const state = now.current; state.at = state.on ? (state.at / state.row) * plan.row : state.to * plan.row; state.row = plan.row; roll.lay(); }, [plan.row, roll]);
  useEffect(() => {
    const place = nest.current?.closest<HTMLElement>('.inside'); if (!place) return; const state = now.current; const still = () => !state.limit && !state.to;
    const wheel = (event: WheelEvent) => { if (event.ctrlKey || still() || Math.abs(event.deltaX) > Math.abs(event.deltaY) || reads(event.target, place, event.deltaY)) return; event.preventDefault(); const { row } = state.plan; if (Math.sign(event.deltaY) !== Math.sign(state.sum)) state.sum = 0; state.sum += event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? row * 12 : 1); const rows = Math.trunc(state.sum / row); if (rows) { state.sum -= rows * row; roll.by(rows); } };
    let finger: { y: number; to: number; free: boolean | null; target: EventTarget | null } | null = null; const touch = (event: TouchEvent) => { finger = event.touches.length === 1 && !still() ? { y: event.touches[0].clientY, to: state.to, free: null, target: event.target } : null; };
    const drag = (event: TouchEvent) => { if (!finger) return; const by = finger.y - event.touches[0].clientY; if (finger.free === null && Math.abs(by) > 8) finger.free = !reads(finger.target, place, by) && !document.documentElement.dataset.holds; if (finger.free) roll.go(finger.to + by / state.plan.row); };
    const key = (event: KeyboardEvent) => { const by = event.key === 'PageDown' ? 1 : event.key === 'PageUp' ? -1 : 0; if (!by || still() || event.defaultPrevented || (event.target instanceof Element && event.target.closest('input, textarea')) || reads(event.target, place, by)) return; event.preventDefault(); roll.by(by * (state.plan.rows - 5)); };
    place.addEventListener('wheel', wheel, { passive: false }); place.addEventListener('touchstart', touch, { passive: true }); place.addEventListener('touchmove', drag, { passive: true }); document.addEventListener('keydown', key);
    return () => { place.removeEventListener('wheel', wheel); place.removeEventListener('touchstart', touch); place.removeEventListener('touchmove', drag); document.removeEventListener('keydown', key); roll.end(); };
  }, [nest, roll]);
  return roll;
}
