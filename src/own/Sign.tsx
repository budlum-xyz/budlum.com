/** The signs on the page. Their colours are the variables of look.css, so they follow the ground, the writing and the ring by themselves. A size is a number of cells. */
import { memo, useId, type CSSProperties } from 'react';
import { GRAIN } from './grain.ts';
import { PLANES, type Pressed } from './pressed.ts';
import { SIGNS, type SignName } from './signs.ts';

/** An id that is one's own and fits into url(#…). */
export const useName = () => `o${useId().replace(/[^a-z0-9]/gi, '')}`;
const cells = (size: number) => ({ '--size': size }) as CSSProperties;

export const Sign = memo(function Sign({ name, size = 1.2, className = '' }: { name: SignName; size?: number; className?: string }) {
  const { body = [], line = [], full, outside, wide = 4 } = SIGNS[name];
  return <svg className={`sign ${className}`} data-sign={name} viewBox="0 0 100 100" style={cells(size)} aria-hidden="true">
    {body.map((d, i) => (outside ? <g key={i}><path className="sign-line" d={d} strokeWidth={wide * 2} /><path className="sign-body" d={d} /></g> : <path key={i} className="sign-body sign-line" d={d} strokeWidth={wide} />))}
    {line.map((d, i) => <path key={i} className="sign-line is-open" d={d} strokeWidth={wide} />)}
    {full && <path className="sign-full" d={full} fillRule="evenodd" />}</svg>;
});

/** One of the five large ones: its lines while it rests, and pressed the same drawing in flat planes with the grain of canvas. */
export const Key = memo(function Key({ name, on, size = 1.5, news = false }: { name: Pressed; on: boolean; size?: number; /** A ribbon in the book. */ news?: boolean }) {
  const id = useName(); const { body = [], line = [], outside, wide = 4 } = SIGNS[name as SignName];
  return <span className={`key${on ? ' is-on' : ''}`} style={cells(size)} data-key={name}>
    <Sign name={name as SignName} size={size} className="key-rest" />
    <svg className="sign key-on" viewBox="0 0 100 100" style={cells(size)} aria-hidden="true">
      <defs>{body.map((d, i) => <clipPath key={i} id={`${id}${i}`}><path d={d} /></clipPath>)}<pattern id={`${id}g`} width="42" height="42" patternUnits="userSpaceOnUse"><image href={GRAIN} width="42" height="42" /></pattern></defs>
      {body.map((d, i) => <g key={i}>{outside && <path className="key-line" d={d} strokeWidth={wide * 2} />}<g clipPath={`url(#${id}${i})`}>{PLANES[name].filter((plane) => plane.part === i).map((plane) => <path key={plane.d} d={plane.d} className={`plane is-${plane.tone}`} />)}<rect width="100" height="100" fill={`url(#${id}g)`} /></g>{!outside && <path className="key-line" d={d} strokeWidth={wide} />}</g>)}
      {line.map((d, i) => <path key={i} className="key-line" d={d} strokeWidth={wide} />)}</svg>
    {news && <svg className="ribbon" viewBox="0 0 16 34" aria-hidden="true"><path d={SIGNS.ribbon.full} /></svg>}</span>;
});
