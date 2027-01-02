/**
 * Flowers on the page: everybody of a group on his land, two who speak with
 * each other, or one alone. They are painted while something happens, and
 * rest when nobody looks.
 */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { flowerColours } from './colour.ts';
import { draw, shine } from './flower.ts';
import { grain } from './grain.ts';
import { LAID, layers, MOST, paintLand, type Land } from './land.ts';
import { Flowers, onLand, type Pointer, type Rig, type Somebody, type Stand } from './living.ts';
import { calm, fit, follow, seconds } from './paint.ts';

/** Where the land lies on the canvas and how wide it is, and where everybody stands on the canvas. */
export type Scene = { land?: { x: number; y: number; wide: number }; stands: readonly Stand[] };
type Props = {
  people: readonly Somebody[]; /** Where things are, for a canvas of this size. */ scene?: (width: number, height: number, count: number) => Scene; className?: string; label?: string;
  /** How many of the small flowers of the land are open. */ small?: number; /** Whether it comes up when it is first seen. */ grows?: boolean; /** Whether they cast a shadow: on the land they do. */ shadow?: boolean;
  /** How loud each of them speaks right now, asked again and again. */ voices?: () => number[]; /** Whose flower was touched. */ onPick?: (id: string) => void; /** Whether they play with the pointer. */ plays?: boolean;
  /** One of them calls. */ rings?: boolean; /** What they do besides, told once they are there. */ act?: (find: (id: string) => Rig | undefined, t: number) => void; /** Told again when this changes. */ cue?: string | number;
  /** With nobody at the page for so many seconds they stand still. */ rest?: number; /** They make room for each other without a hop, also when the canvas itself changes its size. */ glides?: boolean;
};
/** The land in the middle of a canvas that has room above it for the highest flower. */
export const HEAD = 0.27;
const whole = (width: number, height: number, count: number): Scene => { const wide = Math.min(width, height / (HEAD + 860 / 1080)); const x = (width - wide) / 2; const y = wide * HEAD; return { land: { x, y, wide }, stands: onLand(count, wide).map((one) => ({ ...one, x: one.x + x, y: one.y + y })) }; };

export function Meadow({ people, scene = whole, className = '', label, small = 11, grows = false, shadow = true, voices, onPick, plays = true, rings = false, act, cue, rest = 40, glides = false }: Props) {
  const place = useRef<HTMLCanvasElement>(null); const { ground, ink, hue } = useLook(); const now = useRef({ people, scene, small, voices, onPick, plays, rings, act, rest, glides, flowers: null as Flowers | null, began: 0, opened: [] as number[], land: {} as Land }); const wake = useRef<(changed?: boolean) => void>(() => undefined); /** Puts the colours on that the page has now. */ const dress = useRef<() => void>(() => undefined); Object.assign(now.current, { people, scene, small, voices, onPick, plays, rings, act, rest, glides });
  useEffect(() => {
    const canvas = place.current; if (!canvas) return; const state = now.current; const quiet = calm(); let frame = 0; let width = 0; let height = 0; let seen = false; let here = true; let last = 0; let drawn = 0; let touched = seconds(); let pointer: Pointer | null = null; let layout: Scene = { stands: [] }; let laid = false; let rang = 0; let left = false; let colours = flowerColours(canvas.parentElement ?? undefined); let noise: CanvasPattern | null = null;
    const paint = (t: number) => {
      const brush = fit(canvas, width, height); const flowers = state.flowers; if (!brush || !flowers) return; noise ??= grain(brush); brush.clearRect(0, 0, width, height); const { land } = layout; const count = Math.min(MOST, state.small);
      if (land) { while (state.opened.length < count) state.opened.push(t - state.began > LAID + 1.4 ? t + (state.opened.length % 5) * 0.12 : -9); state.opened.length = count; paintLand(brush, state.land, land.x, land.y, land.wide, t - state.began, count, state.opened.map((at) => t - at)); }
      const all = flowers.poses(t, quiet); for (const one of all) { brush.save(); brush.translate(one.x, one.y - one.pose.lift * one.s); shine(brush, one.pose, one.s, colours.shine); brush.restore(); }
      for (const one of all) { brush.save(); brush.translate(one.x, one.y - one.pose.lift * one.s); draw(brush, one.pose, one.s, colours, noise, one.s < 0.2); brush.restore(); }
    };
    const step = () => {
      frame = 0; if (!width || !seen || !here) return; const t = seconds(); const flowers = state.flowers; if (!flowers) return; const { land } = layout; const comes = land !== undefined && (t - state.began < LAID + 1.6 || state.opened.some((at) => t - at < 0.6));
      if (state.rings && t > rang) { rang = t + 1.15; for (const one of state.people) flowers.find(one.id)?.ring(t + 0.05); } flowers.step(t, { pointer: quiet ? null : pointer, voices: state.voices?.(), plays: state.plays });
      const busy = comes || flowers.busy(t) || state.voices !== undefined || state.rings; if (busy || t - drawn > 0.032) { drawn = t; paint(t); } last = t; if (!quiet && (busy || t - touched < state.rest)) frame = requestAnimationFrame(step);
    };
    const go = () => { if (frame || !width || !seen || !here) return; if (quiet) { const t = seconds(); state.flowers?.step(t + 9); state.began = t - 99; paint(t + 9); } else frame = requestAnimationFrame(step); };
    /** Everybody goes where they belong. */
    const lay = (moved = false) => {
      if (!width) return; laid = true; const t = seconds(); layout = state.scene(width, height, state.people.length); const comes = !state.flowers;
      if (!state.flowers) { state.flowers = new Flowers(shadow); state.began = grows && !quiet ? t : t - 99; state.flowers.set(state.people, layout.stands, t, { grown: !grows || quiet, first: layout.land ? LAID + 0.08 : 0.1 }); } else state.flowers.set(state.people, layout.stands, t, { grown: quiet || (moved && !state.glides), glide: state.glides }); if (comes && state.act && !quiet) state.act((id) => state.flowers?.find(id), t);
    };
    wake.current = (changed = false) => { touched = seconds(); if (changed) lay(); go(); }; dress.current = () => { colours = flowerColours(canvas.parentElement ?? undefined); go(); };
    // Each size is laid out once, as soon as it is seen. Whoever stood there before, in another size, stands there at once.
    const anew = () => { if (seen && !laid) lay(state.flowers !== null); go(); };
    const sized = new ResizeObserver(([entry]) => { const { width: w, height: h } = entry.contentRect; if (!w || !h || (w === width && h === height)) return; if (state.glides && state.flowers && width) state.flowers.moves(seconds(), w / width, h - height); width = w; height = h; laid = false; anew(); }); sized.observe(canvas);
    // Several looks may be told of at once: the last one is how it is.
    const watched = new IntersectionObserver((looks) => { seen = looks[looks.length - 1].isIntersecting; anew(); }, { rootMargin: '40px' }); watched.observe(canvas);
    void layers(grows && !quiet).then((land) => { if (left) return; state.land = land; if (grows && !quiet && state.flowers && seconds() - state.began < 0.8 && layout.land) { state.began = seconds(); state.flowers = null; lay(); } go(); if (quiet) paint(seconds() + 9); }).catch(() => undefined);
    const at = (event: { clientX: number; clientY: number }) => { const box = canvas.getBoundingClientRect(); return { x: ((event.clientX - box.left) * width) / (box.width || 1), y: ((event.clientY - box.top) * height) / (box.height || 1) }; };
    const move = (event: { clientX: number; clientY: number }) => { touched = seconds(); const p = at(event); const t = seconds(); const dt = pointer ? Math.max(0.008, t - pointer.at) : 1; const fast = pointer ? Math.hypot(p.x - pointer.x, p.y - pointer.y) / dt : 0; pointer = { ...p, speed: pointer ? pointer.speed * 0.6 + fast * 0.4 : 0, at: t }; canvas.classList.toggle('is-over', Boolean(state.onPick && state.flowers?.hit(p.x, p.y, t))); go(); };
    const press = (event: MouseEvent) => { const p = at(event); const t = seconds(); const id = state.flowers?.hit(p.x, p.y, t); if (!id) return; if (!quiet) { const rig = state.flowers?.find(id); if (rig && rig.until < t) { if (rig.amount > 0.5) rig.laugh(t); else rig.leaf(t, 0.2, 8, -8, 's').leaf(t + 0.2, 0.3, 0, 0, 's'); } touched = t; go(); } if (state.onPick) { event.stopPropagation(); state.onPick(id); } };
    const shown = () => { here = document.visibilityState !== 'hidden'; touched = seconds(); go(); }; const alive = () => { touched = seconds(); go(); };
    const followed = follow(move); window.addEventListener('pointerdown', alive, { passive: true }); window.addEventListener('scroll', alive, { passive: true, capture: true }); document.addEventListener('visibilitychange', shown); canvas.addEventListener('click', press); void last;
    return () => { left = true; cancelAnimationFrame(frame); sized.disconnect(); watched.disconnect(); followed(); window.removeEventListener('pointerdown', alive); window.removeEventListener('scroll', alive, { capture: true }); document.removeEventListener('visibilitychange', shown); canvas.removeEventListener('click', press); wake.current = () => undefined; dress.current = () => undefined; };
  }, [grows, shadow]);
  // In other colours everybody goes on with what they do.
  const worn = useRef(''); useEffect(() => { const look = `${ground} ${ink} ${hue}`; if (worn.current && worn.current !== look) dress.current(); worn.current = look; }, [ground, ink, hue]);
  const who = people.map((one) => `${one.id} ${one.here} ${one.kind.n}${one.kind.tint}`).join();
  useEffect(() => { wake.current(true); }, [who, scene]); useEffect(() => { wake.current(); }, [small, voices !== undefined, rings]);
  // Told once more when its cue changes; the first time is when they come.
  const told = useRef(cue); useEffect(() => { if (told.current === cue) return; told.current = cue; const { flowers, act: again } = now.current; if (flowers && again && !calm()) again((id) => flowers.find(id), seconds()); wake.current(); }, [cue]);
  return <canvas ref={place} className={`meadow ${className}`} data-people={people.length} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
