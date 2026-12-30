/**
 * Everything goes from phone to phone as codes, twenty-four of them in one
 * picture. What is said here is seen as it becomes that: codes in three inks,
 * laid on one another by the machine; and whatever has gone that way can be
 * looked at as the film it was.
 */
import { useEffect, useRef, useState } from 'react';
import { Thinks } from '../own/Sign.tsx';
import { clamp, mix } from '../own/shapes.ts';
import { calm } from '../own/paint.ts';
import { curve, type Curve } from '../own/time.ts';
import { film, type Symbol } from './local';
import { apart, gathered, merge, OF_INK, show, TOGETHER, type Scene } from './scene';
import { count, useWords } from './words';

/** How long they need until they are one picture, in seconds. */
export const JOINED = 1.7;
/** Cyan, magenta and yellow: what the machine tells them apart by, each in eight strengths. */
const INK = [[31, 182, 201], [216, 79, 155], [226, 194, 29]] as const; const strength = (k: number) => 0.2 + (k % OF_INK) * 0.075; const PLATE = '#fbfcfa';
/** They stand in six columns of four, two columns to an ink. */
const COLUMNS = 6; const ROWS = 4;

/** One of them as a small picture, a module to a pixel. */
function sheet(scene: Scene, which: number, [r, g, b]: readonly number[], alpha: number): HTMLCanvasElement {
  const made = document.createElement('canvas'); made.width = scene.side; made.height = scene.side; const brush = made.getContext('2d'); if (!brush) return made; const picture = brush.createImageData(scene.side, scene.side); apart(scene, which).forEach((dark, i) => { if (!dark) return; picture.data.set([r, g, b, Math.round(alpha * 255)], i * 4); }); brush.putImageData(picture, 0, 0); return made;
}
export type Sheets = { plain: HTMLCanvasElement[]; inked: HTMLCanvasElement[]; whole: HTMLCanvasElement };
/** Some words as twenty-four codes, in black and in their inks, and as the one picture. */
export function sheetsOf(words: string): Sheets {
  const scene = gathered(new TextEncoder().encode(words)); const whole = document.createElement('canvas'); show(whole, scene, 2); const all = Array.from({ length: TOGETHER }, (_, k) => k);
  return { whole, plain: all.map((k) => sheet(scene, k, [6, 7, 5], 1)), inked: all.map((k) => sheet(scene, k, INK[Math.floor(k / OF_INK)], strength(k))) };
}
const go = (t: number, from: number, long: number, a: number, b: number, e: Curve) => mix(a, b, curve(e, clamp((t - from) / long)));
/**
 * They come one after another, take their inks, and lie down on each other:
 * the eight of an ink first, and then the three inks. Painted round `x`, `y`,
 * in a place `wide` across; what they become is `large`.
 */
export function gather(brush: CanvasRenderingContext2D, { plain, inked, whole }: Sheets, t: number, x: number, y: number, wide: number, large: number) {
  brush.imageSmoothingEnabled = false; if (t >= JOINED) { brush.drawImage(whole, x - large / 2, y - large / 2, large, large); return; }
  const gap = wide * 0.022; const small = (wide - (COLUMNS - 1) * gap) / COLUMNS; brush.globalCompositeOperation = 'multiply';
  for (let k = 0; k < TOGETHER; k++) {
    const ink = Math.floor(k / OF_INK); const n = k % OF_INK; const column = ink * 2 + (n % 2); const row = Math.floor(n / 2); const at = (column + row * 1.4) * 0.036; const come = go(t, at, 0.36, 0.3, 1, 'b'); const seen = go(t, at, 0.08, 0, 1, 'l'); const tint = go(t, 0.56 + ink * 0.07, 0.22, 0, 1, 'l');
    const near = go(t, 0.74 + ink * 0.07, 0.36, 0, 1, 'io'); const last = go(t, 1.24, 0.36, 0, 1, 'io'); const own = (ink - 1) * 2 * (small + gap); const from = (column - (COLUMNS - 1) / 2) * (small + gap); const cx = mix(mix(from, own, near), 0, last); const cy = mix((row - (ROWS - 1) / 2) * (small + gap), 0, near);
    const side = small * come * mix(1, 1.42, near) * mix(1, (large * plain[k].width) / (whole.width * small * 1.42), last); const [px, py] = [x + cx - side / 2, y + cy - side / 2];
    const rest = 1 - go(t, 1.4, 0.24, 0, 1, 'l'); if (tint < 1) { brush.globalAlpha = seen * (1 - tint); brush.drawImage(plain[k], px, py, side, side); } if (tint > 0 && rest > 0) { brush.globalAlpha = seen * tint * rest; brush.drawImage(inked[k], px, py, side, side); }
  }
  brush.globalCompositeOperation = 'source-over'; const there = go(t, 1.38, 0.22, 0, 1, 'l'); if (there > 0) { const size = large * go(t, 1.38, 0.3, 0.94, 1, 'o'); brush.globalAlpha = there; brush.drawImage(whole, x - size / 2, y - size / 2, size, size); } brush.globalAlpha = 1;
}
/** A word becomes twenty-four codes, those three, and the three one picture. */
export function Gather({ words, size = 104, label, wait = 0, onJoined }: { words: string; size?: number; label: string; /** How long it is still seen as what it is, in seconds. */ wait?: number; onJoined?: () => void }) {
  const place = useRef<HTMLCanvasElement>(null); const done = useRef(onJoined); done.current = onJoined;
  useEffect(() => {
    const canvas = place.current; const brush = canvas?.getContext('2d'); if (!canvas || !brush) return; const ratio = Math.min(3, window.devicePixelRatio || 1); canvas.width = Math.round(size * ratio); canvas.height = canvas.width; const sheets = sheetsOf(words); let frame = 0; let told = false; const began = performance.now(); const quiet = calm();
    const draw = () => {
      const t = quiet ? 9 : (performance.now() - began) / 1000 - wait; brush.setTransform(ratio, 0, 0, ratio, 0, 0); brush.clearRect(0, 0, size, size); brush.globalAlpha = go(t, 0, 0.2, 0, 1, 'l'); brush.fillStyle = PLATE; brush.beginPath(); brush.roundRect(0, 0, size, size, size * 0.04); brush.fill(); brush.globalAlpha = 1; gather(brush, sheets, t, size / 2, size / 2, size * 0.94, size);
      if (t >= JOINED && !told) { told = true; done.current?.(); } if (t < JOINED) frame = requestAnimationFrame(draw);
    };
    draw(); return () => cancelAnimationFrame(frame);
  }, [words, size, wait]);
  return <canvas ref={place} className="codes" style={{ width: size, height: size }} role="img" aria-label={label} />;
}

type Of = { object: string } | { session: string; message: string };
/** So long each picture stands. As much of a long film stays here: what was seen of it goes, and comes again when it begins anew. */
const STANDS = 260; const AHEAD = 72; const KEEPS = 960;
/** The film something travelled as: twenty-four codes in every picture, again from the beginning when it ends, and how many of them there are. */
export function Codes({ of, size = 104, onTouch }: { of: Of; size?: number; onTouch?: () => void }) {
  const { t, language } = useWords(); const place = useRef<HTMLCanvasElement>(null); const [found, setFound] = useState<'waits' | 'plays' | 'away'>('waits'); const [many, setMany] = useState(0); const name = JSON.stringify(of);
  useEffect(() => {
    // What is here begins with the symbol `first` of the film, and `at` is which of it comes next.
    let over = false; let timer = 0; let known: Symbol[] = []; let first = 0; let at = 0; let total = 0; let asks = false; const which = JSON.parse(name) as Of; setFound('waits'); setMany(0);
    const more = async () => { const from = first + known.length; if (asks || over || (total && from >= total)) return; asks = true; try { const next = await film(which, from); if (over || from !== first + known.length) return; total = next.total; known.push(...next.symbols); } finally { asks = false; } };
    const play = () => {
      if (over) return; /* A picture stands until all of the next one is here. */ if (known.length >= at + TOGETHER || (known.length > at && first + known.length >= total)) { const picture = merge(known.slice(at, at + TOGETHER)); if (picture && place.current) show(place.current, picture, 2); at += TOGETHER; }
      if (total && first + at >= total) { if (first) known = []; first = 0; at = 0; } else if (at > KEEPS) { known = known.slice(at); first += at; at = 0; }
      if (known.length - at < AHEAD) void more().catch(() => undefined); if (total > TOGETHER) timer = window.setTimeout(play, STANDS);
    };
    more().then(() => { if (!over && known.length) { setFound('plays'); setMany(total); play(); } }, () => { if (!over) setFound('away'); }); return () => { over = true; window.clearTimeout(timer); };
  }, [name]);
  const Box = onTouch ? 'button' : 'span'; return <span className="codes-seen"><Box className={`codes-film is-${found}`} style={{ width: size }} {...(onTouch ? { type: 'button', 'aria-label': t('film.hide'), title: t('film.hide'), onClick: onTouch } : {})}><canvas ref={place} className="codes" role="img" aria-label={t('film.label')} />{found === 'waits' && <Thinks size={24} />}{found === 'away' && <span className="quiet">{t('media.away')}</span>}</Box>{many > 0 && <small>{t('film.count', { count: many, many: count(many, language) })}</small>}</span>;
}
/** A picture that is painted elsewhere: what a call sends right now. */
export function Live({ canvas, size, label }: { canvas: HTMLCanvasElement; size: number; label: string }) { const place = useRef<HTMLSpanElement>(null); useEffect(() => { const box = place.current; if (!box) return; canvas.className = 'codes'; canvas.style.width = `${size}px`; canvas.style.height = `${size}px`; box.append(canvas); return () => canvas.remove(); }, [canvas, size]); return <span ref={place} className="live-codes" role="img" aria-label={label} />; }
