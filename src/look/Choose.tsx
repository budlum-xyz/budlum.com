/**
 * The colours are chosen where his pages choose them: three cubes beside each
 * other, and under them the ring. A press on the first turns the ground, on
 * the second the writing; the third is what neither of them is, and opens the
 * ring, on which his flower goes round.
 */
import { useRef, useState, type CSSProperties } from 'react';
import { useGoing } from '../own/going.ts';
import { Bloom } from '../own/Sign.tsx';
import { snap, STEP, turnGround, turnInk, type Look } from './look.ts';

/** The ring as he painted it: the green stands above on the right, and the others follow it clockwise. Where each colour is on it, in degrees from above. */
const ON_RING: readonly (readonly [hue: number, degrees: number])[] = [[96, 45], [168, 110], [204, 165], [272, 235], [350, 305], [405, 360], [456, 405]];
const between = (from: 0 | 1, value: number) => { const to = from ? 0 : 1; let v = value; const low = ON_RING[0][from]; while (v < low) v += 360; while (v >= low + 360) v -= 360; const i = Math.max(1, ON_RING.findIndex((one) => one[from] > v)); const [a, b] = [ON_RING[i - 1], ON_RING[i]]; return a[to] + ((v - a[from]) / (b[from] - a[from])) * (b[to] - a[to]); };
export const degreesOf = (hue: number) => between(0, hue);
export const hueAt = (degrees: number) => snap(between(1, degrees));

export function Ring({ hue, label, goes = false, onHue }: { hue: number; label: string; /** It is on its way out. */ goes?: boolean; onHue: (hue: number) => void }) {
  const place = useRef<HTMLDivElement>(null); /** Which pointer has it. A release that is heard nowhere, over a menu of the browser, is seen by its buttons. */ const held = useRef<number | null>(null); const over = (event: { pointerId: number }) => { if (held.current === event.pointerId) held.current = null; };
  const take = (event: { clientX: number; clientY: number }) => { const box = place.current?.getBoundingClientRect(); if (!box) return; const next = hueAt((Math.atan2(event.clientX - box.left - box.width / 2, box.top + box.height / 2 - event.clientY) * 180) / Math.PI); if (next !== hue) onHue(next); };
  return <div ref={place} className={`ring${goes ? ' is-going' : ''}`} inert={goes} data-figma="ring" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={360 - STEP} aria-valuenow={hue}
    onPointerDown={(event) => { if (event.button !== 0) return; held.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); take(event); }} onPointerMove={(event) => { if (held.current !== event.pointerId) return; if (event.buttons & 1) take(event); else over(event); }} onPointerUp={over} onPointerCancel={over} onLostPointerCapture={over}
    onKeyDown={(event) => { const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? STEP : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -STEP : 0; if (step) { event.preventDefault(); onHue(snap(hue + step)); } }}>
    <span className="ring-colours" /><span className="ring-way" style={{ '--turn': `${degreesOf(hue)}deg` } as CSSProperties}><Bloom on={false} /></span></div>;
}
export type Names = { ground: string; ink: string; ring: string; hue: string };
/** The three cubes alone. They stand on the grid, so they are as large as its cubes. */
export function CubesOf({ look, onLook, names, shown, onShown }: { look: Look; onLook: (look: Partial<Look>) => void; names: Names; shown: boolean; onShown: (shown: boolean) => void }) {
  return <span className="choose-cubes" data-figma="cubes">
    <button type="button" className="choose-cube" data-of="ground" aria-label={names.ground} title={names.ground} onClick={() => onLook(turnGround(look))} /><button type="button" className="choose-cube" data-of="ink" aria-label={names.ink} title={names.ink} onClick={() => onLook(turnInk(look))} />
    <button type="button" className="choose-cube" data-of="hue" aria-label={names.ring} title={names.ring} aria-expanded={shown} onClick={() => onShown(!shown)} /></span>;
}
export function Choose({ look, onLook, names, open = false }: { look: Look; onLook: (look: Partial<Look>) => void; names: Names; /** Whether the ring is there before anybody asks for it. */ open?: boolean }) {
  const [shown, setShown] = useState(open); const going = useGoing(shown, 240);
  return <div className={`choose${shown ? ' is-open' : ''}`}><CubesOf look={look} onLook={onLook} names={names} shown={shown} onShown={setShown} />{going && <Ring goes={going === 'goes'} hue={look.hue} label={names.hue} onHue={(hue) => onLook({ hue })} />}</div>;
}
