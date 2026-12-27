/**
 * One's own flower. Where nothing else is it stands on a cube of the ground,
 * looks after the pointer and plays with it. When a second tab needs its place
 * it falls to the ground under the first, further with each that is longer,
 * and jumps up again as they close. On a phone, where one tab has the page, it
 * falls out of it. Where there is no ground left it closes and is gone.
 * It is painted on a small canvas that goes with it, so that a large page
 * costs no more than a small one.
 */
import { useEffect, useRef, useState } from 'react';
import { useLook } from '../look/look.ts';
import { flowerColours } from '../own/colour.ts';
import { draw, shine } from '../own/flower.ts';
import { grain } from '../own/grain.ts';
import { stage } from '../own/Ground.tsx';
import { Flowers, type Pointer, type Stand } from '../own/living.ts';
import { readHoles } from '../own/ground.ts';
import { calm, fit, follow, seconds } from '../own/paint.ts';
import { flowerOf } from './People';
import { spotOf, underOf, type Spot } from './spot.ts';
import type { Kind, Plan } from './tabs';

/** The paper it is painted on, and where its foot is on it. */
const PAPER = { width: 240, height: 250, x: 120, y: 224 }; const REST = 40;
/** How long the tabs have to find their height before it moves, and how long until it moves again, in milliseconds. */
const SOON = 60; const LATER = 260;
const same = (a: Spot, b: Spot) => (a === null || b === null ? a === b : a[0] === b[0] && a[1] === b[1]);
/** Where it can stand now, read from the cubes the tabs have taken. */
function useSpot(plan: Plan, tabs: readonly { kind: Kind }[]): Spot {
  const beside = spotOf(plan, tabs); const [under, setUnder] = useState<Spot | undefined>(undefined); const stood = useRef<Spot>(null); const falls = beside === undefined; const key = tabs.map((tab) => tab.kind).join();
  useEffect(() => {
    if (!falls) { setUnder(undefined); return; } const nest = document.querySelector('.nest'); if (!nest) return; let timer = 0;
    const look = () => { const holes = [...nest.querySelectorAll<HTMLElement>(".tab:not([data-slot='off'])[data-slot]")].filter((one) => one.dataset.hole && one.closest<HTMLElement>('.place')?.dataset.leaves === undefined).sort((a, b) => (a.dataset.slot ?? '').localeCompare(b.dataset.slot ?? '')).flatMap((one) => readHoles(one.dataset.hole ?? '')); if (!holes.length) return; setUnder((had) => { const next = underOf(plan, holes, had); return had !== undefined && same(had, next) ? had : next; }); };
    timer = window.setTimeout(look, SOON); const watched = new MutationObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(look, LATER); }); watched.observe(nest, { subtree: true, attributes: true, attributeFilter: ['data-hole', 'data-slot'] }); return () => { window.clearTimeout(timer); watched.disconnect(); };
  }, [falls, key, plan]);
  // Until that is known it stays where it was: it falls from there, and does not come up anew.
  const spot = beside === undefined ? (under === undefined ? stood.current : under) : beside; useEffect(() => { stood.current = spot; }); return spot;
}
export function Own({ address, plan, tabs }: { address: string; plan: Plan; tabs: readonly { kind: Kind }[] }) {
  const place = useRef<HTMLCanvasElement>(null); const { ground, ink, hue } = useLook(); const spot = useSpot(plan, tabs); const low = spot !== null && tabs.length > 0 && spotOf(plan, tabs) === undefined; const key = spot ? spot.join(' ') : ''; const now = useRef({ address, plan, spot, low, flowers: null as Flowers | null, at: null as Spot }); Object.assign(now.current, { address, plan, spot, low }); const go = useRef<(moved?: boolean) => void>(() => undefined);
  useEffect(() => {
    const canvas = place.current; if (!canvas) return; const state = now.current; state.flowers ??= new Flowers(false); const flowers = state.flowers; const quiet = calm(); const colours = flowerColours(canvas.parentElement ?? undefined); let noise: CanvasPattern | null = null; let frame = 0; let pointer: Pointer | null = null; let touched = seconds(); let drawn = 0;
    const lay = (moved: boolean) => {
      const { spot: at, plan: { cell, row, phone } } = state; const t = seconds(); if (!at) { state.at = null; flowers.set([], [], t, { grown: quiet }); stage.stand(-1, -1); return; }
      const s = phone ? 0.38 : 0.4; const x = (at[0] + 0.5) * cell; const y = (at[1] + 0.5) * row; const stand: Stand = { x, y, s, stem: 195, bend: phone ? -12 : 12, rx: state.low ? 26 : 8, ry: phone && !state.low ? -22 : x > (state.plan.width * 2) / 3 ? -28 : phone ? 12 : 26 }; const had = flowers.size > 0; const from = state.at; const high = from && at[0] === from[0] ? (at[1] > from[1] && at[1] - from[1] < 9 ? 1 : 1.5) * row : undefined; state.at = at; flowers.set([{ ...flowerOf({ address: state.address }), here: true }], [stand], t, { grown: quiet || (had && !moved), high }); window.setTimeout(() => { if (state.spot === at) { if (at[1] < state.plan.rows) stage.stand(at[0], at[1]); else stage.stand(-1, -1); } }, quiet ? 0 : had && moved ? 480 : 60);
    };
    const paint = (t: number) => {
      const brush = fit(canvas, PAPER.width, PAPER.height); if (!brush) return; noise ??= grain(brush); brush.clearRect(0, 0, PAPER.width, PAPER.height); const [one] = flowers.poses(t, quiet); if (!one) return; canvas.style.transform = `translate3d(${one.x - PAPER.x}px, ${one.y - one.pose.lift * one.s - PAPER.y}px, 0)`;
      brush.translate(PAPER.x, PAPER.y); shine(brush, one.pose, one.s, colours.shine); draw(brush, one.pose, one.s, colours, noise);
    };
    const step = () => { frame = 0; if (document.visibilityState === 'hidden') return; const t = seconds(); flowers.step(t, { pointer: quiet ? null : pointer }); const busy = flowers.busy(t); if (busy || t - drawn > 0.032) { drawn = t; paint(t); } if (flowers.size && !quiet && (busy || t - touched < REST)) frame = requestAnimationFrame(step); };
    const wake = () => { if (quiet) { flowers.step(seconds()); paint(seconds() + 9); } else if (!frame) frame = requestAnimationFrame(step); }; go.current = (moved = true) => { touched = seconds(); lay(moved); wake(); };
    const move = (event: { clientX: number; clientY: number }) => { touched = seconds(); if (!flowers.size) return; const t = seconds(); const dt = pointer ? Math.max(0.008, t - pointer.at) : 1; const fast = pointer ? Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) / dt : 0; pointer = { x: event.clientX, y: event.clientY, speed: pointer ? pointer.speed * 0.6 + fast * 0.4 : 0, at: t }; wake(); };
    const press = (event: PointerEvent) => { if (quiet || (event.target instanceof Element && event.target.closest('.tab, button, a'))) return; const t = seconds(); const id = flowers.hit(event.clientX, event.clientY, t); const rig = id ? flowers.find(id) : undefined; if (!rig || rig.until > t) return; touched = t; const land = rig.hop(t, 0, 0, { high: 40 }); rig.laugh(land + 0.4); wake(); };
    const shown = () => { touched = seconds(); wake(); }; const followed = follow(move); window.addEventListener('pointerdown', press, { passive: true }); document.addEventListener('visibilitychange', shown); go.current(false);
    return () => { cancelAnimationFrame(frame); followed(); window.removeEventListener('pointerdown', press); document.removeEventListener('visibilitychange', shown); go.current = () => undefined; };
  }, [ground, ink, hue]);
  useEffect(() => { go.current(true); }, [key, address]); useEffect(() => { go.current(false); }, [plan]);
  return <canvas ref={place} className={`own${spot ? '' : ' is-gone'}`} style={{ width: PAPER.width, height: PAPER.height }} aria-hidden="true" />;
}
