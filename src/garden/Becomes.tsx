/**
 * What the machine does, on the page before a garden: a message becomes
 * twenty-four codes, they lie down on each other as one picture, and that goes
 * over the ground to the other side, a cube at a time. There it is taken apart
 * again, and is the message. It is the film of the design file, with the
 * codes the message really becomes.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { stage } from '../own/Ground';
import { calm, fit, seconds } from '../own/paint';
import { clamp } from '../own/shapes';
import { curve, type Curve } from '../own/time';
import { gather, JOINED, sheetsOf } from './Codes';
import { useWords } from './words';

/** When each thing begins, in seconds from the beginning of a round. */
const CODES = 1.15; const LEAVES = CODES + JOINED + 0.55; const CUBE = 0.075; const COMES = 0.62; const STANDS = 0.6; const BACK = 1.35; const READ = 3.2;
/** A place in the ground is not a box: some more cubes are missing at its corners. */
const CORNERS = [[-1, 3, 1, 3], [-2, 4, 1, 1], [3, 13, 4, 1], [16, -1, 2, 1], [18, 9, 1, 2], [25, 2, 1, 2], [44, 5, 1, 4], [45, 6, 1, 2], [38, 13, 5, 1], [27, -1, 3, 1]] as const;
const go = (t: number, from: number, long: number, e: Curve) => curve(e, clamp((t - from) / long));

export function Becomes() {
  const { t } = useWords(); const place = useRef<HTMLDivElement>(null); const paper = useRef<HTMLCanvasElement>(null); const words = t('becomes.word');
  useEffect(() => {
    const box = place.current; const canvas = paper.current; if (!box || !canvas) return; const holes = [...box.querySelectorAll<HTMLElement>('.becomes-place')]; const says = [...box.querySelectorAll<HTMLElement>('.bubble')]; const quiet = calm(); const sheets = sheetsOf(words); let frame = 0; let seen = false; let began = 0; let passed = -1;
    const paint = () => {
      frame = 0; if (!seen || document.visibilityState === 'hidden') return; const own = box.getBoundingClientRect(); const brush = fit(canvas, own.width, own.height); const [from, to] = holes.map((one) => one.getBoundingClientRect()); if (!brush || !from || !to) return; brush.clearRect(0, 0, own.width, own.height);
      const wide = Math.min(from.width * 0.84, from.height * 1.22); const large = Math.min(from.width, from.height) * 0.62; const at = (one: DOMRect) => [one.left - own.left + one.width / 2, one.top - own.top + one.height / 2] as const; const [ax, ay] = at(from); const [bx, by] = at(to); const plate = (x: number, y: number, size: number, alpha: number) => { brush.save(); brush.globalAlpha = alpha; brush.imageSmoothingEnabled = false; brush.drawImage(sheets.whole, x - size / 2, y - size / 2, size, size); brush.restore(); };
      if (quiet) { gather(brush, sheets, 0.74, ax, ay, wide, large); plate(bx, by, large, 1); says.forEach((one) => { one.style.opacity = '0'; }); return; }
      const now = seconds(); if (!began) began = now; const u = now - began; const size = stage.size(); const across = to.left > from.right - 1; const long = size ? Math.max(1, Math.round(across ? (to.left - from.right) / size.cell : (to.top - from.bottom) / size.row)) : 1; const comes = LEAVES + 0.2 + long * CUBE; const apart = comes + COMES + STANDS; const read = apart + BACK; const over = read + READ;
      if (says[0]) { const out = go(u, CODES - 0.2, 0.22, 'i'); says[0].style.opacity = String(go(u, 0.1, 0.18, 'l') * (1 - out)); says[0].style.transform = `translateY(${(1 - go(u, 0.1, 0.36, 'o')) * 8}px) scale(${1 - out * 0.25})`; }
      if (says[1]) { says[1].style.opacity = String(go(u, read - 0.18, 0.16, 'l') * (1 - go(u, over - 0.35, 0.3, 'l'))); says[1].style.transform = `scale(${0.7 + 0.3 * go(u, read - 0.18, 0.4, 'b')})`; }
      if (u >= CODES && u < LEAVES) gather(brush, sheets, u - CODES, ax, ay, wide, large); else if (u >= LEAVES && u < LEAVES + 0.28) { const less = go(u, LEAVES, 0.28, 'i'); plate(ax, ay, large * (1 - 0.72 * less), 1 - go(u, LEAVES + 0.2, 0.08, 'l')); }
      // The cubes between the two open one behind the other, as it goes over them.
      if (size && u >= LEAVES + 0.2) { const page = box.closest('.page')?.getBoundingClientRect() ?? own; const n = Math.min(long - 1, Math.floor((u - LEAVES - 0.2) / CUBE)); while (passed < n) { passed += 1; for (const side of [-1, 0]) { if (across) stage.open((from.right - page.left) / size.cell + passed + 0.5, (ay + own.top - page.top) / size.row + side + 0.5); else stage.open((ax + own.left - page.left) / size.cell + side + 0.5, (from.bottom - page.top) / size.row + passed + 0.5); } } }
      if (u >= comes && u < apart) plate(bx, by, large * (0.28 + 0.72 * go(u, comes, 0.46, 'b')), go(u, comes, 0.08, 'l')); else if (u >= apart && u < read) gather(brush, sheets, JOINED - ((u - apart) / BACK) * JOINED - 0.001, bx, by, wide, large);
      if (u > over) { began = now; passed = -1; } frame = requestAnimationFrame(paint);
    };
    const wake = () => { if (!frame && seen) frame = requestAnimationFrame(paint); }; const watched = new IntersectionObserver((looks) => { const now = looks[looks.length - 1].isIntersecting; if (now && !seen) { began = 0; passed = -1; } seen = now; wake(); }, { threshold: 0.12 }); watched.observe(box); const sized = new ResizeObserver(wake); sized.observe(box); document.addEventListener('visibilitychange', wake);
    return () => { cancelAnimationFrame(frame); watched.disconnect(); sized.disconnect(); document.removeEventListener('visibilitychange', wake); };
  }, [words]);
  return <section ref={place} className="becomes" aria-label={t('becomes.says')}>{CORNERS.map((one) => <i key={one.join()} data-hole="" style={{ '--x': one[0], '--y': one[1], '--w': one[2], '--h': one[3] } as CSSProperties} />)}<div className="becomes-place" data-hole=""><span className="bubble is-own" aria-hidden="true">{words}</span></div><div className="becomes-place is-other" data-hole=""><span className="bubble" aria-hidden="true">{words}</span></div><canvas ref={paper} role="img" aria-label={t('becomes.label')} /><p data-hole="">{t('becomes.says')}</p></section>;
}
