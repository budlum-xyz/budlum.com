/**
 * The garden on the page: his three layers, and a flower for everybody in it.
 * The land is painted once and kept; the flowers are painted over it while
 * something happens, and rest when nobody looks.
 */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { paints } from './colour.ts';
import { land } from './land.ts';
import { LAID, laid, Living, type Person } from './living.ts';
import { meadow, PAPER } from './meadow.ts';
import { calm, fit, paint } from './paint.ts';
import type { Shape } from './shapes.ts';

type Props = {
  people: readonly Person[]; label?: string; className?: string; /** Whether it comes up when it is first seen: the layers, then the flowers. */ grows?: boolean;
  /** How loud each speaks right now, asked again and again: a call. */ voices?: () => number[]; /** Whose flower was touched. */ onPick?: (id: string) => void; /** Whether the flowers turn to the pointer. */ looks?: boolean;
};
/** With nobody at the page for this long the flowers stand still. */
const REST = 45_000;

export function Meadow({ people, label, className = '', grows = false, voices, onPick, looks = false }: Props) {
  const place = useRef<HTMLCanvasElement>(null); const { ground, hue } = useLook(); const now = useRef({ people, voices, onPick, living: null as Living | null, began: 0 }); const wake = useRef<() => void>(() => undefined);
  now.current.people = people; now.current.voices = voices; now.current.onPick = onPick;
  useEffect(() => {
    const canvas = place.current; if (!canvas) return; const state = now.current; const colours = paints(hue, ground); const quiet = calm(); const still = document.createElement('canvas');
    let frame = 0; let width = 0; let seen = true; let drawn = 0; let touched = performance.now(); let look: { x: number; y: number } | null = null; let kept = false; let key = '';
    const scale = () => width / PAPER.width; const view = (brush: CanvasRenderingContext2D) => { const k = scale(); brush.scale(k, k); brush.translate(-PAPER.x, -PAPER.y); };
    const tall = () => (width * PAPER.height) / PAPER.width;
    const earth = (time: number) => { const brush = fit(still, width, tall()); if (!brush) return; brush.clearRect(0, 0, width, tall()); view(brush); const whole = time >= LAID; paint(brush, land(whole ? {} : laid(time)), colours, whole); kept = whole; };
    if (!state.living) { const time = performance.now(); state.living = new Living(); state.began = grows && !quiet ? time : time - 1e6; state.living.set(state.people, time, !grows || quiet, LAID - 260); }
    const draw = (time: number) => {
      const brush = fit(canvas, width, tall()); const living = state.living; if (!brush || !living) return; const age = time - state.began; if (!kept) earth(age);
      brush.clearRect(0, 0, width, tall()); brush.drawImage(still, 0, 0, width, tall()); view(brush);
      const beings = living.beings(quiet ? 1e7 : time, { voices: state.voices?.(), look: quiet ? null : look, talks: !quiet }); const shapes: Shape[] = []; for (const one of meadow(beings, { stone: 0, soil: 0, grass: 0 })) shapes.push(one); paint(brush, shapes, colours);
    };
    const step = (time: number) => {
      frame = 0; if (!width || !seen || document.visibilityState === 'hidden') return; const living = state.living; const busy = !kept || (living?.busy(time) ?? false) || state.voices !== undefined;
      // Something that comes or goes is shown in every picture; what only sways, in every second one.
      if (busy || time - drawn > 30) { drawn = time; draw(time); }
      if (!quiet && (busy || time - touched < REST)) frame = requestAnimationFrame(step);
    };
    const go = () => { if (!frame && width && seen) { if (quiet) { earth(1e6); draw(performance.now()); } else frame = requestAnimationFrame(step); } }; wake.current = () => { key = state.people.map((one) => `${one.id}${one.here}`).join(); touched = performance.now(); go(); };
    const sized = new ResizeObserver(([entry]) => { const next = entry.contentRect.width; if (!next || next === width) return; width = next; kept = false; go(); }); sized.observe(canvas);
    const watched = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) go(); }, { rootMargin: '60px' }); watched.observe(canvas);
    const at = (event: { clientX: number; clientY: number }) => { const box = canvas.getBoundingClientRect(); const k = scale(); return { x: (event.clientX - box.left) / k + PAPER.x, y: (event.clientY - box.top) / k + PAPER.y }; };
    const alive = () => { touched = performance.now(); go(); };
    const move = (event: PointerEvent) => { alive(); if (!looks || event.pointerType === 'touch') return; const p = at(event); look = Math.hypot(p.x - 1018, p.y - 500) < 2600 ? p : null; };
    const over = (event: PointerEvent) => { const p = at(event); canvas.classList.toggle('is-over', Boolean(state.onPick && state.living?.hit(p.x, p.y, performance.now()))); };
    const press = (event: MouseEvent) => { const p = at(event); const id = state.living?.hit(p.x, p.y, performance.now()); if (id && state.onPick) { event.stopPropagation(); state.onPick(id); } };
    window.addEventListener('pointermove', move, { passive: true }); window.addEventListener('scroll', alive, { passive: true, capture: true }); document.addEventListener('visibilitychange', alive); canvas.addEventListener('pointermove', over); canvas.addEventListener('click', press);
    go(); void key;
    return () => { cancelAnimationFrame(frame); sized.disconnect(); watched.disconnect(); window.removeEventListener('pointermove', move); window.removeEventListener('scroll', alive, { capture: true }); document.removeEventListener('visibilitychange', alive); canvas.removeEventListener('pointermove', over); canvas.removeEventListener('click', press); wake.current = () => undefined; };
  }, [ground, hue, looks, grows]);
  // Who came, went, or began to speak.
  const who = people.map((one) => `${one.id} ${one.here}`).join(); const talking = voices !== undefined;
  useEffect(() => { now.current.living?.set(now.current.people, performance.now(), calm()); wake.current(); }, [who, talking]);
  return <canvas ref={place} className={`meadow-canvas ${className}`} style={{ aspectRatio: `${PAPER.width} / ${PAPER.height}` }} data-figma="garden" data-people={people.length} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
