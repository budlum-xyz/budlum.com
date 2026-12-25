/**
 * The drawings on the page. What is small and stands still is an SVG whose
 * colours are the variables of look.css, so it follows the ground and the hue
 * by itself; what is large and moves (Island.tsx) is painted.
 */
import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { sign, type Sign as SignName } from './icons.ts';
import { path, sparkle } from './shape.ts';
import type { Face } from './solid.ts';
import { sketch, solid, type Thing } from './things.ts';

const r = (v: number) => Math.round(v * 100) / 100;
/** Faces, each a path. `view` is the paper they are drawn on. */
export const Faces = memo(function Faces({ faces, id }: { faces: readonly Face[]; id: string }) {
  const defs: ReactNode[] = []; const shapes = faces.map((face, i) => {
    let fill = 'none';
    if (face.fill && 'tone' in face.fill) fill = `var(--${face.fill.tone})`;
    else if (face.fill) { const { from, to, stops } = face.fill; const name = `${id}-${i}`; fill = `url(#${name})`; defs.push(<linearGradient key={i} id={name} gradientUnits="userSpaceOnUse" x1={r(from[0])} y1={r(from[1])} x2={r(to[0])} y2={r(to[1])}>{stops.map((stop, k) => <stop key={k} offset={Math.round(stop.at * 1000) / 1000} style={{ stopColor: `var(--${stop.tone})` }} />)}</linearGradient>); }
    return <path key={i} d={face.d} style={{ fill, stroke: face.line ? `var(--${face.line.tone})` : undefined }} strokeWidth={face.line ? r(face.line.width) : undefined} opacity={face.glow !== undefined && face.glow < 1 ? face.glow : undefined} />;
  });
  return <>{defs.length > 0 && <defs>{defs}</defs>}{shapes}</>;
});
/** An id that is one's own and fits into url(#…). */
export const useName = () => `d${useId().replace(/[^a-z0-9]/gi, '')}`;

/** A sign: the line of it, thinner what is inside, and the tint it is filled with. */
export const Sign = memo(function Sign({ name, size = 24, className = '' }: { name: SignName; size?: number; className?: string }) {
  const { line, inside, body } = sign(name);
  return <svg className={`sign ${className}`} width={size} height={size} viewBox="-24 -24 48 48" aria-hidden="true">{body && <path className="sign-body" d={body} />}{inside && <path className="sign-inside" d={inside} />}<path className="sign-line" d={line} /></svg>;
});

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** From nothing to all of it and back, `ms` long, the way the design file has it: quick at first, and settling. */
export function useTurn(on: boolean, ms = 260): number {
  const [at, setAt] = useState(on ? 1 : 0); const now = useRef(at);
  useEffect(() => {
    const to = on ? 1 : 0; const from = now.current; if (from === to) return;
    if (calm()) { now.current = to; setAt(to); return; }
    const began = performance.now(); let frame = 0; const long = (on ? ms : ms * 0.7) * Math.abs(to - from);
    const step = (time: number) => { const u = Math.min(1, Math.max(0, (time - began) / long)); now.current = from + (to - from) * (1 - (1 - u) ** 3); setAt(now.current); if (u < 1) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step); return () => cancelAnimationFrame(frame);
  }, [on, ms]);
  return at;
}

const HELD: Partial<Record<Thing, readonly Face[]>> = {};
const whole = (thing: Thing) => (HELD[thing] ??= solid(thing, 1));
/**
 * One of the five things. Off, one sees its lines and through it; on, it is
 * the thing itself, and between the two it turns round.
 */
export function Object3({ thing, on, size, className = '' }: { thing: Thing; on: boolean; size: number; className?: string }) {
  const turn = useTurn(on); const id = useName(); const flat = useMemo(() => sketch(thing), [thing]);
  const faces = turn <= 0 ? null : turn >= 1 ? whole(thing) : solid(thing, turn); const seen = Math.min(1, turn * 3.2);
  return <svg className={`thing ${className}`} width={size} height={size} viewBox="-24 -24 48 48" aria-hidden="true">
    {seen < 1 && <g className="thing-flat" opacity={r(1 - seen)}><path className="thing-body" d={flat.body} /><path className="thing-inside" d={flat.inside} /><path className="thing-line" d={flat.line} /></g>}
    {faces && <g opacity={seen < 1 ? r(seen) : undefined}><Faces faces={faces} id={id} /></g>}
  </svg>;
}
/** A thing as it is when it is on: beside the name of what came out of it. */
export const Solid = memo(function Solid({ thing, size, className = '' }: { thing: Thing; size: number; className?: string }) {
  const id = useName(); return <svg className={`thing ${className}`} width={size} height={size} viewBox="-24 -24 48 48" aria-hidden="true"><Faces faces={whole(thing)} id={id} /></svg>;
});

/** The full sparkle that adds something, on a paper of sixty-four. */
export const SPARKLE = path(sparkle(28.1, 1));
