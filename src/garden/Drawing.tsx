/**
 * The layered garden of the Budlum Figma file, alive: a base, the soil on it,
 * the grass on that, and flowers. A flower comes up from its own foot: the
 * stem, the leaves, then its petals one after another from the lowest round
 * to the left, whichever side of the garden it stands on. On the entry page
 * one opens every five seconds, as the note beside the drawing asks. Inside a
 * garden every member has a flower, open while their phone is here and a bud
 * while it is not.
 */
import { useEffect, useId, useState, type CSSProperties } from 'react';
import drawing from './drawing.json';

/** A flower that is open, a bud, or a place where none has come up yet. */
export type Bloom = { open: boolean; bud?: boolean; label?: string };
type Slot = { x: number; y: number; s: number };

const [rootX, rootY] = drawing.flower.root;
/** The middle of the petals, and the quarters around it: below, right, above, left. */
const HEART = [69.5, 69] as const;
const QUARTERS = [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]
  .map(([ax, ay, bx, by]) => `${HEART.join(',')} ${HEART[0] + ax * 90},${HEART[1] + ay * 90} ${HEART[0] + bx * 90},${HEART[1] + by * 90}`);
/** Where the drawing's own four flowers stand. */
const FOUR: Slot[] = drawing.flowers.map(([x, y]) => ({ x: x + rootX, y: y + rootY, s: 1 }));
const [BACK, LEFT, RIGHT, FRONT] = FOUR;
const NINE: [number, number][] = [[262, 292], [364, 206], [262, 130], [160, 206], [262, 222], [320, 250], [312, 166], [212, 166], [204, 250]];
const SIXTEEN: [number, number][] = [[262, 324], [404, 206], [262, 118], [120, 206], [262, 200], [262, 262], [344, 196], [180, 196], [302, 280], [374, 226], [302, 158], [222, 158], [222, 280], [308, 232], [216, 232], [150, 226]];

/** A place for each of `count` flowers; more than sixteen are not drawn. */
function slots(count: number): Slot[] {
  if (count <= 1) return [{ x: 262, y: 268, s: 1.12 }];
  if (count === 2) return [LEFT, RIGHT];
  if (count === 3) return [FRONT, RIGHT, LEFT];
  if (count === 4) return [FRONT, RIGHT, BACK, LEFT];
  return count <= 9 ? NINE.slice(0, count).map(([x, y]) => ({ x, y, s: 0.68 })) : SIXTEEN.slice(0, count).map(([x, y]) => ({ x, y, s: 0.5 }));
}

function Flower({ slot, bloom, order, id }: { slot: Slot; bloom: Bloom; order: number; id: string }) {
  return <g transform={`translate(${slot.x} ${slot.y}) scale(${slot.s}) translate(${-rootX} ${-rootY})`}>
    <g className={`d-flower${bloom.open ? ' is-open' : bloom.bud ? ' is-bud' : ''}`} style={{ '--order': order } as CSSProperties}>
      {bloom.label && <title>{bloom.label}</title>}
      <path className="d-stem" d={drawing.flower.stem} />
      <path className="d-leaves" d={drawing.flower.leaves} />
      <g className="d-petals">{QUARTERS.map((_, quarter) => <g key={quarter} clipPath={`url(#${id}-${quarter})`}><path style={{ '--petal': quarter } as CSSProperties} d={drawing.flower.petals} /></g>)}</g>
      <path className="d-heart" d={drawing.flower.heart} />
    </g>
  </g>;
}

type Props = { flowers?: Bloom[]; soil?: boolean; grass?: boolean; layer?: 'base' | 'soil' | 'grass' | 'flowers'; label?: string; className?: string };

/** The whole garden, or one `layer` of it. */
export function Drawing({ flowers = [], soil = true, grass = true, layer, label, className = '' }: Props) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const places = slots(flowers.length);
  const drawn = places.map((slot, i) => ({ slot, bloom: flowers[i], order: i })).filter((one) => one.bloom).sort((a, b) => a.slot.y - b.slot.y);
  const has = (name: Props['layer']) => !layer || layer === name;
  return <svg className={`drawing ${className}`} viewBox="0 0 524 450" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {has('base') && <g className="d-base"><path className="d-base-slab" d={drawing.base.slab} /><path className="d-base-line" d={drawing.base.line} /></g>}
    {has('soil') && <g className={`d-soil${soil ? '' : ' is-away'}`}><path className="d-soil-slab" d={drawing.soil.slab} /><path className="d-soil-line" d={drawing.soil.line} /></g>}
    {has('grass') && <g className={`d-grass${grass ? '' : ' is-away'}`}><path className="d-grass-slab" d={drawing.grass.slab} /><path className="d-grass-line" d={drawing.grass.line} /></g>}
    {has('flowers') && drawn.length > 0 && <>
      <defs>{QUARTERS.map((points, quarter) => <clipPath key={quarter} id={`${id}-${quarter}`}><polygon points={points} /></clipPath>)}</defs>
      <g className={grass ? '' : 'is-away'}>{drawn.map(({ slot, bloom, order }) => <Flower key={order} slot={slot} bloom={bloom} order={order} id={id} />)}</g>
    </>}
  </svg>;
}

/** How long the drawing waits between two flowers. */
export const BETWEEN_FLOWERS = 5000;

/** Four flowers, opening one every five seconds once `on`. */
export function useBlooming(on: boolean): Bloom[] {
  const [open, setOpen] = useState(0);
  useEffect(() => {
    if (!on) { setOpen(0); return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setOpen(4); return; }
    setOpen(0);
    let count = 0; let next = 0;
    const one = () => { count += 1; setOpen(count); if (count < 4) next = window.setTimeout(one, BETWEEN_FLOWERS); };
    next = window.setTimeout(one, 600);
    return () => window.clearTimeout(next);
  }, [on]);
  return [0, 1, 2, 3].map((i) => ({ open: i < open }));
}
