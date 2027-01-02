/**
 * The signs on the page. A sign says by itself how things stand: at rest it is
 * its edges and one sees through it, pressed it is the same drawing as a soft
 * body with light on it and no line. Nothing is put around it. The colours are
 * those of look.css, so that a sign follows the ground and the ring.
 */
import { memo, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { BLOOM, SIGNS, type SignName } from './signs.ts';

const box = (size: number): CSSProperties => ({ width: size, height: size });

/** What a pressed sign is lit with. Once on a page; every sign refers to it. */
export function Light() {
  const c = Math.cos((62 * Math.PI) / 180) / 2; const s = Math.sin((62 * Math.PI) / 180) / 2; const way = { x1: 0.5 - c, y1: 0.5 - s, x2: 0.5 + c, y2: 0.5 + s };
  const soft = (id: string, light: [number, number, number], dark: [number, number, number]) => <filter id={id} filterUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="150" colorInterpolationFilters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation={light[2]} /><feOffset dx={light[0]} dy={light[1]} result="a" /><feComposite in="SourceAlpha" in2="a" operator="out" result="b" /><feFlood className="light-white" /><feComposite in2="b" operator="in" result="lit" />
    <feGaussianBlur in="SourceAlpha" stdDeviation={dark[2]} /><feOffset dx={dark[0]} dy={dark[1]} result="c" /><feComposite in="SourceAlpha" in2="c" operator="out" result="d" /><feFlood className="light-deep" /><feComposite in2="d" operator="in" result="dim" />
    <feGaussianBlur in="SourceAlpha" stdDeviation="4" /><feOffset dy="4" result="e" /><feFlood className="light-shade" /><feComposite in2="e" operator="in" result="under" />
    <feMerge><feMergeNode in="under" /><feMergeNode in="SourceGraphic" /><feMergeNode in="lit" /><feMergeNode in="dim" /></feMerge></filter>;
  return <svg className="light" width="0" height="0" aria-hidden="true"><defs>
    <linearGradient id="light-body" {...way}><stop offset="0" className="light-1" /><stop offset="0.5" className="light-2" /><stop offset="1" className="light-3" /></linearGradient>
    <linearGradient id="light-line" gradientUnits="userSpaceOnUse" x1={100 * way.x1} y1={100 * way.y1} x2={100 * way.x2} y2={100 * way.y2}><stop offset="0" className="light-2" /><stop offset="1" className="light-3" /></linearGradient>
    {soft('light-soft', [3, 3.4, 3.5], [-3, -4, 4])}{soft('light-fine', [1.6, 2, 2], [-1.8, -2.4, 2.5])}
    <filter id="light-drop" filterUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="150" colorInterpolationFilters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="4" /><feOffset dy="4" result="e" /><feFlood className="light-shade" /><feComposite in2="e" operator="in" result="under" /><feMerge><feMergeNode in="under" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
  </defs></svg>;
}

/** The line that goes through what is off: from above on the right down to the left. */
const SLASH: Partial<Record<SignName, string>> = { mic: 'M86 12L14 88', camera: 'M84 10L16 90', bell: 'M86 10L14 90' };

type Props = { name: SignName; size?: number; className?: string; /** A line through it. */ off?: boolean };
/** A sign at rest. */
export const Sign = memo(function Sign({ name, size = 22, className = '', off = false }: Props) {
  const { body = [], line = [], full, rest, wide = 4 } = SIGNS[name]; const slash = SLASH[name];
  return <svg className={`sign ${className}`} data-sign={name} viewBox="0 0 100 100" style={box(size)} aria-hidden="true">
    {body.map((d, i) => <path key={i} className={`sign-body${rest ? ' is-bare' : ''}`} d={d} strokeWidth={wide} />)}{rest && <path className="sign-full is-rest" d={rest} fillRule="evenodd" />}{line.map((d, i) => <path key={i} className="sign-line" d={d} strokeWidth={wide} />)}{full && <path className="sign-full" d={full} fillRule="evenodd" />}{slash && <path className={`sign-line sign-slash${off ? ' is-off' : ''}`} d={slash} strokeWidth={wide} pathLength={1} />}</svg>;
});
/** The same, pressed. */
export const Pressed = memo(function Pressed({ name, size = 22, className = '' }: Props) {
  const { body = [], line = [], full, wide = 4 } = SIGNS[name]; const inside = name === 'clock'; const lines = line.map((d, i) => <path key={i} d={d} className="lit-line" stroke={inside ? 'var(--press-1)' : 'url(#light-line)'} strokeWidth={inside ? 6 : wide * 1.9} filter={inside ? undefined : 'url(#light-drop)'} />);
  return <svg className={`sign ${className}`} data-pressed={name} viewBox="0 0 100 100" style={box(size)} aria-hidden="true">{!inside && lines}{body.map((d, i) => <path key={i} d={d} fill="url(#light-body)" filter="url(#light-soft)" />)}{full && <path d={full} fill="url(#light-body)" fillRule="evenodd" filter="url(#light-fine)" />}{inside && lines}</svg>;
});
/** A sign that goes from one to the other: `turns` for the sparkle, which is a cross once it is pressed. */
export const Duo = memo(function Duo({ name, on, size = 22, as = name, className = '' }: { name: SignName; on: boolean; size?: number; /** What it is when it is pressed. */ as?: SignName; className?: string }) {
  return <span className={`duo${on ? ' is-on' : ''}${as !== name ? ' is-turning' : ''} ${className}`} style={box(size)} data-duo={name}><Sign name={name} size={size} className="duo-rest" /><Pressed name={as} size={size} className="duo-on" /></span>;
});
/** The arrow with which one sends something, turned upwards: every point of it goes a quarter round the middle. */
const UP = (SIGNS.send.body ?? []).map((d) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) => `${y} ${Math.round((100 - Number(x)) * 100) / 100}`));
/** A sign that is full at rest as well: his flower over every page, and the arrow under it. Pressed, it is only its edge for a moment, and from there it fills again while it turns. The light stays where it is. `times` counts the presses. */
export const Filled = memo(function Filled({ name, times = 0 }: { name: 'flower' | 'up'; times?: number }) {
  const id = useId(); const all = name === 'up' ? UP : SIGNS.flower.body ?? [];
  // Whoever presses again meanwhile turns it round from where it is.
  const [edge, setEdge] = useState(false); const had = useRef(times); useEffect(() => { if (had.current === times) return; had.current = times; setEdge(true); const back = window.setTimeout(() => setEdge(false), 130); return () => window.clearTimeout(back); }, [times]);
  return <svg className={`filled is-${name}${edge ? ' is-edge' : ''}`} viewBox="0 0 100 100" aria-hidden="true"><defs><mask id={id} maskUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140">{all.map((d) => <path key={d} className="filled-edge" d={d} />)}</mask></defs><g filter="url(#light-soft)"><g className="filled-turns"><g mask={`url(#${id})`}>{all.map((d) => <path key={d} d={d} fill="url(#light-body)" />)}</g></g></g></svg>;
});
/** Three dots, for what can be done with something: they turn upright while it is there to be chosen. */
export const Dots = memo(function Dots({ on, size = 30 }: { on: boolean; size?: number }) {
  return <span className={`duo dots${on ? ' is-on' : ''}`} style={box(size)}><Sign name="more" size={size} className="duo-rest" /><Pressed name="stands" size={size} className="duo-on" /></span>;
});
/** The eye: its lower lid stays, the upper one opens. */
export const Eye = memo(function Eye({ open, size = 22 }: { open: boolean; size?: number }) {
  return <svg className={`sign eye${open ? ' is-open' : ''}`} viewBox="0 0 100 100" style={box(size)} aria-hidden="true"><path className="sign-full" d={SIGNS.shut.full} fillRule="evenodd" /><g className="eye-lid"><path className="sign-full" d={SIGNS.eye.full} fillRule="evenodd" /></g></svg>;
});
/** His flower of eight, flat: closed it is its lines, open it is full. It switches things on and off, and has nothing behind it. */
export const Bloom = memo(function Bloom({ on, size = 28, className = '' }: { on: boolean; size?: number; className?: string }) {
  return <svg className={`bloom${on ? ' is-on' : ''} ${className}`} viewBox="-3 -3 106 106" style={box(size)} aria-hidden="true"><g className="bloom-rest">{BLOOM.petals.map((d) => <path key={d} d={d} />)}</g><g className="bloom-open">{BLOOM.petals.map((d) => <path key={d} d={d} />)}<path className="bloom-heart" d={BLOOM.heart} /></g></svg>;
});
/** The sparkle that fills in four, from below: over the level it is its edges, and under it a soft body. */
export const Quarters = memo(function Quarters({ step, size = 20 }: { step: number; size?: number }) {
  return <span className="level" data-step={step} style={{ ...box(size), '--s': `${size}px` } as CSSProperties} aria-hidden="true"><span className="level-over"><Sign name="sparkle" size={size} /></span><span className="level-under"><Pressed name="sparkle" size={size} /></span></span>;
});
/** Bud thinks: his four petals, one after another. */
export const Thinks = memo(function Thinks({ size = 17, className = '' }: { size?: number; className?: string }) {
  return <svg className={`thinks ${className}`} viewBox="0 0 184 184" style={box(size)} aria-hidden="true">{[0, 1, 2, 3].map((i) => <g key={i} transform={`rotate(${i * 90} 92 92)`}><path className="thinks-petal" style={{ '--i': i } as CSSProperties} d="M92 92L92 88C96.42 88 100 84.42 100 80C100 35.82 135.82 0 180 0L184 0L184 4C184 48.18 148.18 84 104 84C99.58 84 96 87.58 96 92Z" /></g>)}</svg>;
});
