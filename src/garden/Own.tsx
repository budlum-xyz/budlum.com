/**
 * One's own flower. Where nothing else is it stands on a cube of the ground,
 * looks after the pointer and plays with it, and when a tab needs its place it
 * jumps to where there is room, or closes and is gone before the tab is there.
 * It is painted on a small canvas that goes with it, so that a large page
 * costs no more than a small one.
 */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { flowerColours } from '../own/colour.ts';
import { draw, shine } from '../own/flower.ts';
import { grain } from '../own/grain.ts';
import { stage } from '../own/Ground.tsx';
import { Flowers, type Pointer, type Stand } from '../own/living.ts';
import { calm, fit, seconds } from '../own/paint.ts';
import { flowerOf } from './People';
import type { Kind, Plan } from './tabs';

/** The paper it is painted on, and where its foot is on it. */
const PAPER = { width: 240, height: 250, x: 120, y: 224 }; const REST = 40;
/** Beside each tab it stands at a height of its own, in rows of thirty-six. */
const BESIDE: Partial<Record<Kind, number>> = { wallet: 18, search: 15, mix: 16, me: 18, edit: 16, chats: 15, group: 16, chat: 17 };
/** A cube there is room on, or nowhere: it leaves the page to what is on it. */
export function spotOf(plan: Plan, tabs: readonly { kind: Kind }[]): readonly [column: number, row: number] | null {
  if (plan.phone) return tabs.length ? null : [8, 20]; if (!tabs.length) return [Math.floor(plan.columns / 2) + 1, Math.floor(plan.rows / 2) + 1];
  return plan.one || tabs.length > 1 || tabs[0].kind === 'begin' ? null : [Math.floor((plan.right + 4) / 2) + 4, Math.round((plan.rows * (BESIDE[tabs[0].kind] ?? 16)) / 36)];
}
export function Own({ address, plan, tabs }: { address: string; plan: Plan; tabs: readonly { kind: Kind }[] }) {
  const place = useRef<HTMLCanvasElement>(null); const { ground, ink, hue } = useLook(); const spot = spotOf(plan, tabs); const key = spot ? spot.join(' ') : ''; const now = useRef({ address, plan, spot, flowers: null as Flowers | null }); Object.assign(now.current, { address, plan, spot }); const go = useRef<(moved?: boolean) => void>(() => undefined);
  useEffect(() => {
    const canvas = place.current; if (!canvas) return; const state = now.current; state.flowers ??= new Flowers(false); const flowers = state.flowers; const quiet = calm(); const colours = flowerColours(canvas.parentElement ?? undefined); let noise: CanvasPattern | null = null; let frame = 0; let pointer: Pointer | null = null; let touched = seconds(); let drawn = 0;
    const lay = (moved: boolean) => {
      const { spot: at, plan: { cell, row, phone } } = state; const t = seconds(); if (!at) { flowers.set([], [], t, { grown: quiet }); stage.stand(-1, -1); return; }
      const s = phone ? 0.38 : 0.4; const x = (at[0] + 0.5) * cell; const y = (at[1] + 0.5) * row; const stand: Stand = { x, y, s, stem: 195, bend: phone ? -12 : 12, rx: 8, ry: phone ? -22 : x > (state.plan.width * 2) / 3 ? -28 : 26 }; const had = flowers.size > 0; flowers.set([{ ...flowerOf({ address: state.address }), here: true }], [stand], t, { grown: quiet || (had && !moved) }); window.setTimeout(() => { if (state.spot === at) stage.stand(at[0], at[1]); }, quiet ? 0 : had && moved ? 480 : 60);
    };
    const paint = (t: number) => {
      const brush = fit(canvas, PAPER.width, PAPER.height); if (!brush) return; noise ??= grain(brush); brush.clearRect(0, 0, PAPER.width, PAPER.height); const [one] = flowers.poses(t, quiet); if (!one) return; canvas.style.transform = `translate3d(${one.x - PAPER.x}px, ${one.y - one.pose.lift * one.s - PAPER.y}px, 0)`;
      brush.translate(PAPER.x, PAPER.y); shine(brush, one.pose, one.s, colours.shine); draw(brush, one.pose, one.s, colours, noise);
    };
    const step = () => { frame = 0; if (document.visibilityState === 'hidden') return; const t = seconds(); flowers.step(t, { pointer: quiet ? null : pointer }); const busy = flowers.busy(t); if (busy || t - drawn > 0.032) { drawn = t; paint(t); } if (flowers.size && !quiet && (busy || t - touched < REST)) frame = requestAnimationFrame(step); };
    const wake = () => { if (quiet) { flowers.step(seconds()); paint(seconds() + 9); } else if (!frame) frame = requestAnimationFrame(step); }; go.current = (moved = true) => { touched = seconds(); lay(moved); wake(); };
    const move = (event: PointerEvent) => { touched = seconds(); if (event.pointerType === 'touch' || !flowers.size) return; const t = seconds(); const dt = pointer ? Math.max(0.008, t - pointer.at) : 1; const fast = pointer ? Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) / dt : 0; pointer = { x: event.clientX, y: event.clientY, speed: pointer ? pointer.speed * 0.6 + fast * 0.4 : 0, at: t }; wake(); };
    const press = (event: PointerEvent) => { if (quiet || (event.target instanceof Element && event.target.closest('.tab, button, a'))) return; const t = seconds(); const id = flowers.hit(event.clientX, event.clientY, t); const rig = id ? flowers.find(id) : undefined; if (!rig || rig.until > t) return; touched = t; const land = rig.hop(t, 0, 0, { high: 40 }); rig.laugh(land + 0.4); wake(); };
    const shown = () => { touched = seconds(); wake(); }; window.addEventListener('pointermove', move, { passive: true }); window.addEventListener('pointerdown', press, { passive: true }); document.addEventListener('visibilitychange', shown); go.current(false);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', press); document.removeEventListener('visibilitychange', shown); go.current = () => undefined; };
  }, [ground, ink, hue]);
  useEffect(() => { go.current(true); }, [key, address]); useEffect(() => { go.current(false); }, [plan]);
  return <canvas ref={place} className={`own${spot ? '' : ' is-gone'}`} style={{ width: PAPER.width, height: PAPER.height }} aria-hidden="true" />;
}
