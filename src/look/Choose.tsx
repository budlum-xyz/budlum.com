/**
 * The colours are chosen where his pages choose them: three cubes of the grid
 * beside each other, and next to them the ring. A press on the first turns
 * the ground, on the second the writing; the third has the colour, and opens
 * the ring on which it is taken: a flower goes round it.
 */
import { useRef, useState, type CSSProperties } from 'react';
import { ring } from '../own/tones';
import { CELL, FLOWER } from '../own/ground';
import { snap, STEP, turnGround, turnInk, type Look } from './look';

/** The ring as his pages have it: the green stands above on the right, and the others follow it clockwise. */
const FIRST = 51;
const COLOURS = `conic-gradient(from ${-FIRST}deg, ${Array.from({ length: 25 }, (_, i) => ring(i * 15)).join(', ')})`;
/** The flower that looks at the colour from inside the ring: the petals of the cube, and the same turned by an eighth. */
const HANDLE = <svg viewBox="-92 -92 184 184" aria-hidden="true">{[0, 45].map((turn) => <path key={turn} d={FLOWER} transform={`rotate(${turn}) translate(-${CELL / 2} -${CELL / 2})`} />)}</svg>;

export function Ring({ hue, label, onHue }: { hue: number; label: string; onHue: (hue: number) => void }) {
  const place = useRef<HTMLDivElement>(null); const held = useRef(false);
  const take = (event: { clientX: number; clientY: number }) => { const box = place.current?.getBoundingClientRect(); if (!box) return; const next = snap((Math.atan2(event.clientX - box.left - box.width / 2, box.top + box.height / 2 - event.clientY) * 180) / Math.PI + FIRST); if (next !== hue) onHue(next); };
  return <div ref={place} className="ring" data-figma="ring" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={360 - STEP} aria-valuenow={hue}
    onPointerDown={(event) => { held.current = true; event.currentTarget.setPointerCapture(event.pointerId); take(event); }} onPointerMove={(event) => { if (held.current) take(event); }} onPointerUp={() => { held.current = false; }} onPointerCancel={() => { held.current = false; }}
    onKeyDown={(event) => { const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? STEP : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -STEP : 0; if (step) { event.preventDefault(); onHue(snap(hue + step)); } }}>
    <span className="ring-colours" style={{ backgroundImage: COLOURS }} /><span className="ring-way" style={{ '--turn': `${hue - FIRST}deg` } as CSSProperties}>{HANDLE}</span></div>;
}
type Names = { ground: string; ink: string; ring: string; hue: string };
export function Choose({ look, onLook, names, open = false }: { look: Look; onLook: (look: Partial<Look>) => void; names: Names; /** Whether the ring is there before anybody asks for it. */ open?: boolean }) {
  const [shown, setShown] = useState(open); const cube = (kind: 'ground' | 'ink' | 'ring', of: string, on: () => void, more: object = {}) => <button type="button" className="choose-cube" data-figma="cube" aria-label={names[kind]} title={names[kind]} data-of={of} onClick={on} {...more}><svg viewBox={`0 0 ${CELL} ${CELL}`} aria-hidden="true"><path d={FLOWER} /></svg></button>;
  return <div className={`choose${shown ? ' is-open' : ''}`}><span className="choose-cubes">{cube('ground', look.ground, () => onLook(turnGround(look)))}{cube('ink', look.ink, () => onLook(turnInk(look)))}{cube('ring', 'colored', () => setShown(!shown), { 'aria-expanded': shown })}</span>
    {shown && <Ring hue={look.hue} label={names.hue} onHue={(hue) => onLook({ hue })} />}</div>;
}
