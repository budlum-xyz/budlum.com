/**
 * Between choosing a picture of oneself and keeping it: the whole of it, as
 * large as the tab, and one of the ground's cubes over it. What is in the cube
 * is the picture. It is carried about by hand, and drawn larger or smaller at
 * its corners, with a wheel, or with two fingers.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as Pressed } from 'react';
import { CUBE, PETALS } from '../own/ground.ts';
import { Waits } from './bits';
import { Press, useHere } from './Tab';
import { useWords } from './words';

/** The square, in parts of the picture's shorter side: where its middle is, and how wide it is. */
export type Square = { x: number; y: number; side: number };
/** The least it can be, and the most a picture of somebody needs. */
const LEAST = 0.12; const MOST = 1024;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
/** Never larger than the picture, and never outside of it. `w` and `h` are the picture's sides, the shorter one is one. */
export function held({ x, y, side }: Square, w: number, h: number): Square { const s = clamp(side, LEAST, 1); return { side: s, x: clamp(x, s / 2, w - s / 2), y: clamp(y, s / 2, h - s / 2) }; }
/** A corner goes to a place, and the one across from it stays. */
export function cornered(now: Square, [cx, cy]: readonly [number, number], x: number, y: number, w: number, h: number): Square { const [ax, ay] = [now.x - (cx * now.side) / 2, now.y - (cy * now.side) / 2]; const side = clamp(Math.max((x - ax) * cx, (y - ay) * cy), LEAST, Math.min(cx > 0 ? w - ax : ax, cy > 0 ? h - ay : ay, 1)); return { side, x: ax + (cx * side) / 2, y: ay + (cy * side) / 2 }; }
/** What lies in the square, as a picture of its own. */
async function cut(image: HTMLImageElement, { x, y, side }: Square): Promise<Blob | null> { const one = Math.min(image.naturalWidth, image.naturalHeight); const from = side * one; const size = Math.max(1, Math.round(Math.min(MOST, from))); const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size; const brush = canvas.getContext('2d'); if (!brush) return null; brush.imageSmoothingQuality = 'high'; brush.drawImage(image, x * one - from / 2, y * one - from / 2, from, from, 0, 0, size, size); return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.95)); }

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
export function Crop({ url, onDone, onStop }: { url: string; onDone: (picture: Blob) => void; onStop: () => void }) {
  const { t } = useWords(); const { plan, box } = useHere(); const image = useRef<HTMLImageElement>(null); const place = useRef<HTMLDivElement>(null); const [sides, setSides] = useState<readonly [number, number] | null>(null); const [square, setSquare] = useState<Square>({ x: 0.5, y: 0.5, side: 0.82 }); const [busy, setBusy] = useState(false); const fingers = useRef(new Map<number, { x: number; y: number }>());
  const [w, h] = sides ?? [1, 1]; const room = box.wide * plan.cell - 2 * (plan.phone ? 14 : plan.cell); const one = Math.min(room / w, ((plan.phone ? plan.rows - 12 : plan.tall - 7) * plan.row) / h); const change = (next: (now: Square) => Square) => setSquare((now) => held(next(now), w, h));
  const loaded = () => { const now = image.current; if (!now?.naturalWidth) return; const short = Math.min(now.naturalWidth, now.naturalHeight); const next = [now.naturalWidth / short, now.naturalHeight / short] as const; setSides(next); setSquare({ x: next[0] / 2, y: next[1] / 2, side: 0.82 }); };
  const grab = (event: Pressed<HTMLElement>, corner?: (typeof CORNERS)[number]) => {
    if (event.button !== 0 || !place.current) return; event.preventDefault(); event.stopPropagation(); const { pointerId } = event; const all = fingers.current; all.set(pointerId, { x: event.clientX, y: event.clientY }); const own = place.current.getBoundingClientRect(); const from = square; const [x0, y0] = [event.clientX, event.clientY]; const grip = event.currentTarget; grip.setPointerCapture(pointerId);
    const apart = () => { const [a, b] = [...all.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; }; const began = apart(); const size = square.side; document.documentElement.dataset.holds = 'press';
    const move = (now: PointerEvent) => { if (now.pointerId !== pointerId) return; all.set(pointerId, { x: now.clientX, y: now.clientY }); if (all.size > 1) { const far = apart(); if (began > 20) change((had) => ({ ...had, side: size * (far / began) })); return; } if (corner) setSquare(cornered(from, corner, (now.clientX - own.left) / one, (now.clientY - own.top) / one, w, h)); else change(() => ({ ...from, x: from.x + (now.clientX - x0) / one, y: from.y + (now.clientY - y0) / one })); };
    const over = (now: PointerEvent) => { if (now.pointerId !== pointerId) return; all.delete(pointerId); if (!all.size) delete document.documentElement.dataset.holds; grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', over); grip.removeEventListener('pointercancel', over); }; grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', over); grip.addEventListener('pointercancel', over);
  };
  const latest = useRef(change); latest.current = change; useEffect(() => { const here = place.current; if (!here) return; const wheel = (event: WheelEvent) => { event.preventDefault(); event.stopPropagation(); latest.current((now) => ({ ...now, side: now.side * Math.exp(clamp(event.deltaY, -120, 120) * 0.0014) })); }; here.addEventListener('wheel', wheel, { passive: false }); return () => { here.removeEventListener('wheel', wheel); delete document.documentElement.dataset.holds; }; }, []);
  const take = async () => { if (!image.current || !sides || busy) return; setBusy(true); const picture = await cut(image.current, square); setBusy(false); if (picture) onDone(picture); };
  const lies = { left: (square.x - square.side / 2) * one, top: (square.y - square.side / 2) * one, width: square.side * one, height: square.side * one } as CSSProperties;
  return <div className="crop"><div ref={place} className="crop-place" style={{ width: w * one, height: h * one }}><img ref={image} src={url} alt="" draggable={false} onLoad={loaded} />
    {sides ? <div className="crop-square" style={lies} role="slider" tabIndex={0} aria-label={t('me.crop')} aria-valuemin={Math.round(LEAST * 100)} aria-valuemax={100} aria-valuenow={Math.round(square.side * 100)} onPointerDown={(event) => grab(event)} onKeyDown={(event) => { const by = 0.03; const way = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[event.key]; const grows = event.key === '+' || event.key === '=' ? 1.06 : event.key === '-' ? 1 / 1.06 : 0; if (way) { event.preventDefault(); change((now) => ({ ...now, x: now.x + way[0], y: now.y + way[1] })); } else if (grows) { event.preventDefault(); change((now) => ({ ...now, side: now.side * grows })); } else if (event.key === 'Enter') { event.preventDefault(); void take(); } }}>
      <svg viewBox={`0 0 ${CUBE} ${CUBE}`} aria-hidden="true"><path d={PETALS} /></svg>{CORNERS.map((corner) => <i key={corner.join()} className="crop-corner" style={{ left: corner[0] < 0 ? 0 : '100%', top: corner[1] < 0 ? 0 : '100%', cursor: corner[0] === corner[1] ? 'nwse-resize' : 'nesw-resize' }} data-press="" onPointerDown={(event) => grab(event, corner)} />)}</div> : <Waits />}</div>
    <p className="ends"><Press sign="cross" label={t('cancel')} size={22} onClick={onStop} /><button type="button" className="button" disabled={!sides || busy} onClick={() => void take()}>{busy ? <Waits /> : t('me.cropDone')}</button></p></div>;
}
