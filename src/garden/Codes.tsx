/**
 * Everything goes from phone to phone as codes, nine of them in one picture.
 * What is said here is seen as it becomes that: nine codes, each with a
 * colour of its own, laid on one another by the machine; and whatever has
 * gone that way can be looked at as the film it was.
 */
import { useEffect, useRef, useState } from 'react';
import { Thinks } from '../own/Sign.tsx';
import { clamp, mix } from '../own/shapes.ts';
import { calm } from '../own/paint.ts';
import { curve, type Curve } from '../own/time.ts';
import { film, type Symbol } from './local';
import { apart, merge, ninefold, show, TOGETHER, type Scene } from './scene';
import { useWords } from './words';

/** How long the nine need until they are one picture, in seconds. */
export const JOINED = 1.5;
/** Cyan, magenta and yellow, each in three strengths: what the machine tells the nine apart by. */
const INK = [[31, 182, 201], [216, 79, 155], [226, 194, 29]] as const; const STRENGTH = [0.34, 0.5, 0.75] as const; const PLATE = '#fbfcfa';

/** One of the nine as a small picture, a module to a pixel. */
function sheet(scene: Scene, which: number, [r, g, b]: readonly number[], alpha: number): HTMLCanvasElement {
  const made = document.createElement('canvas'); made.width = scene.side; made.height = scene.side; const brush = made.getContext('2d'); if (!brush) return made; const picture = brush.createImageData(scene.side, scene.side); apart(scene, which).forEach((dark, i) => { if (!dark) return; picture.data.set([r, g, b, Math.round(alpha * 255)], i * 4); }); brush.putImageData(picture, 0, 0); return made;
}
/** A word becomes nine codes, the nine become three, and the three one picture. */
export function Nine({ words, size = 104, label, wait = 0, onJoined }: { words: string; size?: number; label: string; /** How long it is still seen as what it is, in seconds. */ wait?: number; onJoined?: () => void }) {
  const place = useRef<HTMLCanvasElement>(null); const done = useRef(onJoined); done.current = onJoined;
  useEffect(() => {
    const canvas = place.current; const brush = canvas?.getContext('2d'); if (!canvas || !brush) return; const ratio = Math.min(3, window.devicePixelRatio || 1); canvas.width = Math.round(size * ratio); canvas.height = canvas.width; const scene = ninefold(new TextEncoder().encode(words)); const whole = document.createElement('canvas'); show(whole, scene, 2);
    const plain = Array.from({ length: TOGETHER }, (_, k) => sheet(scene, k, [6, 7, 5], 1)); const inked = Array.from({ length: TOGETHER }, (_, k) => sheet(scene, k, INK[Math.floor(k / 3)], STRENGTH[k % 3])); const go = (t: number, from: number, long: number, a: number, b: number, e: Curve) => mix(a, b, curve(e, clamp((t - from) / long)));
    let frame = 0; let told = false; const began = performance.now(); const quiet = calm();
    const draw = () => {
      const t = quiet ? 9 : (performance.now() - began) / 1000 - wait; brush.setTransform(ratio, 0, 0, ratio, 0, 0); brush.clearRect(0, 0, size, size); brush.imageSmoothingEnabled = false; const all = size * 0.94; const gap = size * 0.028; const small = (all - 2 * gap) / 3; const middle = size / 2; brush.globalAlpha = go(t, 0, 0.2, 0, 1, 'l'); brush.fillStyle = PLATE; brush.beginPath(); brush.roundRect(0, 0, size, size, size * 0.04); brush.fill(); brush.globalAlpha = 1;
      if (t < JOINED) {
        brush.globalCompositeOperation = 'multiply';
        for (let k = 0; k < TOGETHER; k++) {
          const i = k % 3; const row = Math.floor(k / 3); const at = ((row * 3 + i) % 9) * 0.03; const come = go(t, at, 0.34, 0.3, 1, 'b'); const seen = go(t, at, 0.08, 0, 1, 'l'); const tint = go(t, 0.46 + row * 0.08, 0.22, 0, 1, 'l'); const across = go(t, 0.62 + row * 0.08, 0.34, 1, 0, 'io'); const down = go(t, 1.06, 0.34, 1, 0, 'io'); const grown = go(t, 1.06, 0.38, 1, all / small, 'io'); const side = small * come * grown; const x = middle + (i - 1) * (small + gap) * across - side / 2; const y = middle + (row - 1) * (small + gap) * down - side / 2;
          if (tint < 1) { brush.globalAlpha = seen * (1 - tint); brush.drawImage(plain[k], x, y, side, side); } if (tint > 0) { brush.globalAlpha = seen * tint; brush.drawImage(inked[k], x, y, side, side); }
        }
        brush.globalCompositeOperation = 'source-over'; brush.globalAlpha = 1;
      } else brush.drawImage(whole, 0, 0, size, size);
      if (t >= JOINED && !told) { told = true; done.current?.(); } if (t < JOINED) frame = requestAnimationFrame(draw);
    };
    draw(); return () => cancelAnimationFrame(frame);
  }, [words, size, wait]);
  return <canvas ref={place} className="codes" style={{ width: size, height: size }} role="img" aria-label={label} />;
}

type Of = { object: string } | { session: string; message: string };
/** So long each picture stands. */
const STANDS = 260; const AHEAD = 27;
/** The film something travelled as: nine codes in every picture, again from the beginning when it ends. */
export function Codes({ of, size = 104, onTouch }: { of: Of; size?: number; onTouch?: () => void }) {
  const { t } = useWords(); const place = useRef<HTMLCanvasElement>(null); const [found, setFound] = useState<'waits' | 'plays' | 'away'>('waits'); const name = JSON.stringify(of);
  useEffect(() => {
    let over = false; let timer = 0; const known: Symbol[] = []; let total = 0; let asks = false; const which = JSON.parse(name) as Of; const more = async () => { if (asks || over || (total && known.length >= total)) return; asks = true; try { const next = await film(which, known.length); if (over) return; total = next.total; known.push(...next.symbols); } finally { asks = false; } };
    let at = 0; const play = () => { if (over) return; const picture = merge(known.slice(at, at + TOGETHER)); if (picture && place.current) show(place.current, picture, 2); at += TOGETHER; if (at >= known.length) { if (total && known.length >= total) at = 0; else at = Math.max(0, at - TOGETHER); } if (known.length - at < AHEAD) void more().catch(() => undefined); if (total > TOGETHER) timer = window.setTimeout(play, STANDS); };
    more().then(() => { if (!over && known.length) { setFound('plays'); play(); } }, () => { if (!over) setFound('away'); }); return () => { over = true; window.clearTimeout(timer); };
  }, [name]);
  const Box = onTouch ? 'button' : 'span'; return <Box className={`codes-film is-${found}`} style={{ width: size, height: size }} {...(onTouch ? { type: 'button', 'aria-label': t('film.hide'), title: t('film.hide'), onClick: onTouch } : {})}><canvas ref={place} className="codes" style={{ width: size, height: size }} role="img" aria-label={t('film.label')} />{found === 'waits' && <Thinks size={24} />}{found === 'away' && <span className="quiet">{t('media.away')}</span>}</Box>;
}
/** A picture that is painted elsewhere: what a call sends right now. */
export function Live({ canvas, size, label }: { canvas: HTMLCanvasElement; size: number; label: string }) { const place = useRef<HTMLSpanElement>(null); useEffect(() => { const box = place.current; if (!box) return; canvas.className = 'codes'; canvas.style.width = `${size}px`; canvas.style.height = `${size}px`; box.append(canvas); return () => canvas.remove(); }, [canvas, size]); return <span ref={place} className="live-codes" role="img" aria-label={label} />; }
