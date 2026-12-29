/**
 * The stones of the first page give way to the mouse, no more than a stone
 * does, and lie down again. Until it comes over them the page has the whole
 * picture, as it always had; then the same picture is laid out in pieces, one
 * for every stone, over what is left without them. A stone is moved while it
 * has somewhere to go, and nothing is computed when all of them lie still.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useLook } from '../look/look';
import { asset } from '../metadata';
import { calm } from '../own/paint';

type Piece = readonly [x: number, y: number, wide: number, high: number, outline: string];
type Pieces = { stones: readonly Piece[]; size: readonly [number, number]; art: string; rest: string };
type Body = { x: number; y: number; turn: number; vx: number; vy: number; vt: number; tx: number; ty: number; tt: number };

const outline = ([, , wide, high, points]: Piece) => { const n = points.split(' ').map(Number); const out: string[] = []; for (let i = 0; i < n.length; i += 2) out.push(`${((n[i] / wide) * 100).toFixed(1)}% ${((n[i + 1] / high) * 100).toFixed(1)}%`); return `polygon(${out.join(',')})`; };
const lying = ([x, y, wide, high]: Piece, [W, H]: readonly [number, number]): CSSProperties => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(wide / W) * 100}%`, height: `${(high / H) * 100}%` });
/** The part of the picture where a stone lies. On a coloured ground it is the mask of that colour as well. */
const seen = (piece: Piece, { size: [W, H], art }: Pieces): CSSProperties => { const [x, y, wide, high] = piece; return { clipPath: outline(piece), '--art': `url("${art}")`, '--size': `${(W / wide) * 100}% ${(H / high) * 100}%`, '--at': `${(x / (W - wide)) * 100}% ${(y / (H - high)) * 100}%` } as CSSProperties; };
/** How far from the mouse a stone still feels it, in the picture's own measure, and how far it goes at most. */
const REACH = 86; const LEAST = 2.3; const MORE = 5.6;

export function Stones({ picture }: { picture: RefObject<HTMLElement | null> }) {
  const [pieces, setPieces] = useState<Pieces | null>(null); const place = useRef<HTMLDivElement>(null); /** The picture, once it is laid out in pieces. */ const laid = useRef<HTMLImageElement | null>(null);
  // Off the black his picture is another one, with the same stones at the same places.
  const name = useLook().ground === 'dark' ? 'art' : 'white';
  useEffect(() => {
    const scene = picture.current?.closest('.page'); if (!(scene instanceof HTMLElement) || calm()) return; let gone = false;
    const come = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return; scene.removeEventListener('pointermove', come);
      void (async () => {
        const { STONES, PICTURE } = await import('../lib/stones'); const whole = picture.current?.querySelector<HTMLImageElement>(`.hero-picture.is-${name}`); if (!whole) return;
        const lay = async () => { await whole.decode(); const art = whole.currentSrc; const rest = new Image(); rest.src = asset(`hero-${name}-rest-${art.includes('1536') ? 1536 : 3072}.webp`); await rest.decode(); if (!gone) setPieces({ stones: STONES, size: PICTURE, art, rest: rest.src }); };
        await lay(); if (gone) return; laid.current = whole;
        // On a page that has grown since, the browser takes a wider picture: the pieces are cut out of that one then.
        whole.onload = () => void lay().catch(() => undefined);
      })().catch(() => { /* The whole picture stays, and lies still. */ });
    };
    scene.addEventListener('pointermove', come, { passive: true }); return () => { gone = true; if (laid.current) laid.current.onload = null; laid.current = null; scene.removeEventListener('pointermove', come); setPieces(null); };
  }, [picture, name]);

  useEffect(() => {
    const all = place.current; if (!pieces || !all) return;
    const stones = [...all.children] as HTMLElement[]; const bodies: Body[] = stones.map(() => ({ x: 0, y: 0, turn: 0, vx: 0, vy: 0, vt: 0, tx: 0, ty: 0, tt: 0 })); let frame = 0; let last = 0; const go = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); } };
    const move = (event: PointerEvent) => {
      const box = all.getBoundingClientRect(); const [W, H] = pieces.size; const scale = box.width / W; const px = (event.clientX - box.left) / scale; const py = (event.clientY - box.top) / (box.height / H);
      pieces.stones.forEach(([x, y, wide, high], i) => { const dx = x + wide / 2 - px; const dy = y + high / 2 - py; const d = Math.hypot(dx, dy) || 1; const body = bodies[i]; const near = Math.max(0, 1 - Math.max(0, d - Math.min(wide, high) * 0.3) / REACH); const light = Math.max(0.35, Math.min(1, 56 / Math.sqrt(wide * high))); const far = near ? (LEAST + MORE * near) * light * scale : 0; body.tx = (dx / d) * far; body.ty = (dy / d) * far; body.tt = near ? (dx > 0 ? -1.1 : 1.1) * light * near : 0; }); go();
    };
    const rest = () => { for (const body of bodies) { body.tx = 0; body.ty = 0; body.tt = 0; } go(); };
    // Heavy things: they start at once, do not swing, and take their time to lie down again.
    const step = (now: number) => {
      const t = Math.min(0.032, (now - last) / 1000); last = now; let moves = false;
      bodies.forEach((body, i) => {
        const back = !body.tx && !body.ty; const pull = back ? 70 : 220; const hold = 2 * Math.sqrt(pull); body.vx += ((body.tx - body.x) * pull - body.vx * hold) * t; body.vy += ((body.ty - body.y) * pull - body.vy * hold) * t; body.vt += ((body.tt - body.turn) * pull - body.vt * hold) * t;
        body.x += body.vx * t; body.y += body.vy * t; body.turn += body.vt * t; const still = Math.abs(body.tx - body.x) + Math.abs(body.ty - body.y) + Math.abs(body.tt - body.turn) < 0.04 && Math.abs(body.vx) + Math.abs(body.vy) + Math.abs(body.vt) < 0.5;
        if (still) { body.x = body.tx; body.y = body.ty; body.turn = body.tt; body.vx = 0; body.vy = 0; body.vt = 0; } else moves = true;
        const to = !body.x && !body.y && !body.turn ? '' : `translate3d(${body.x.toFixed(2)}px, ${body.y.toFixed(2)}px, 0) rotate(${body.turn.toFixed(2)}deg)`; if (stones[i].style.transform !== to) stones[i].style.transform = to;
      });
      frame = moves ? requestAnimationFrame(step) : 0;
    };
    window.addEventListener('pointermove', move, { passive: true }); document.documentElement.addEventListener('pointerleave', rest);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', rest); };
  }, [pieces]);

  // They are laid out once: while the ring is turned only their colour changes.
  return useMemo(() => pieces && <><img className="stones-rest" src={pieces.rest} alt="" width="3072" height="2565" /><span className="hero-tint is-rest" style={{ '--rest': `url("${pieces.rest}")` } as CSSProperties} /><div ref={place} className="stones">{pieces.stones.map((piece) => <span key={`${piece[0]} ${piece[1]}`} className="stone" style={lying(piece, pieces.size)}><span style={seen(piece, pieces)} /></span>)}</div></>, [pieces]);
}
