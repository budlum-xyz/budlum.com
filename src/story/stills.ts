/**
 * The world and the heart as pictures: for a page on which nothing may move,
 * and for one that has no card to paint them. They are the same cubes at the
 * same places as in the story, each drawn once with the brush of the page.
 */
import { cells, type Cells } from '../own/cells.ts';
import { coloursOf, flowerColours } from '../own/colour.ts';
import { bent, draw, head, petalsOf, shine } from '../own/flower.ts';
import { grain } from '../own/grain.ts';
import { CUBE, PETALS, writeHoles } from '../own/ground.ts';
import { Flowers } from '../own/living.ts';
import { fit } from '../own/paint.ts';
import { upright } from '../own/place.ts';
import { BLOOM } from '../own/signs.ts';
import { face, spotOf, WALLETS } from './face.ts';
import { heartHoles, heartOf } from './heart3.ts';
import { ring } from './ring.ts';
import { gather, globe, POSE } from './world.ts';

/** As far away as the eye is in the story, in heights of the page. */
const EYE = 3.4; const NAMES = ['ground', 'grid-lit', 'full', 'full-line', 'face-shine', 'heart-sun', 'bloom-line'] as const;
/** The same colour with nothing of it there: a light goes into that, and not into black. */
const gone = (colour: string) => { const [r, g, b] = (colour.match(/-?[\d.]+/g) ?? []).map(Number); return colour.startsWith('color(') ? `color(srgb ${r} ${g} ${b} / 0)` : `rgb(${r} ${g} ${b} / 0)`; };
const size = (place: HTMLElement): Cells => { const { clientWidth, clientHeight } = document.documentElement; const style = getComputedStyle(place); const [c, r, columns] = ['--c', '--r', '--columns'].map((name) => Number.parseFloat(style.getPropertyValue(name))); const seen = cells(clientWidth, clientHeight); return { ...seen, cell: c || seen.cell, row: r || seen.row, columns: columns || seen.columns, rows: seen.phone ? 39 : 36 }; };

/** Where the page is held upright the name goes round the world. Its letters are painted there, and the text stays for whoever reads it otherwise. */
function paintName(canvas: HTMLCanvasElement, brush: CanvasRenderingContext2D, radius: number): void {
  const place = canvas.closest<HTMLElement>('.world'); if (!place) return; const all = size(canvas); const round = all.phone || upright(all); place.toggleAttribute('data-round', round); if (!round) return; const [ink] = coloursOf(['ink'], canvas); brush.fillStyle = ink; brush.textAlign = 'center'; brush.textBaseline = 'alphabetic';
  for (const one of place.querySelectorAll<HTMLElement>('[data-said]')) { const style = getComputedStyle(one); const text = [...(one.textContent ?? '')]; brush.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`; const letters = text.map((letter, i) => ({ left: brush.measureText(text.slice(0, i).join('')).width, wide: brush.measureText(letter).width })); ring(letters, Number.parseFloat(style.fontSize), radius, one.dataset.said === 'xyz').forEach(({ x, y, turn }, i) => { brush.save(); brush.translate(x, y); brush.rotate(turn); brush.fillText(text[i], 0, 0); brush.restore(); }); }
}

/** The world with its face, awake, on a canvas whose middle is the middle of it. */
function paintWorld(canvas: HTMLCanvasElement): void {
  const { columns, rows, cell } = size(canvas); const one = globe(columns, rows); const { radius, near, stones } = one; const wide = (radius * 2 + 9) * cell; canvas.style.width = canvas.style.height = `${wide}px`; const brush = fit(canvas, wide, wide); if (!brush) return; const [ground, line, full, edge, lit, sun, bloom] = coloursOf(NAMES, canvas); brush.clearRect(0, 0, wide, wide); brush.translate(wide / 2, wide / 2);
  const eye = EYE * rows; const far = eye + radius - near; const seen = ((eye * radius) / Math.sqrt(far * far - radius * radius)) * cell; const glow = brush.createRadialGradient(0, 0, seen * 0.9, 0, 0, seen * 1.3); glow.addColorStop(0, sun); glow.addColorStop(1, gone(sun)); brush.globalAlpha = 0.5; brush.fillStyle = glow; brush.beginPath(); brush.arc(0, 0, seen * 1.3, 0, Math.PI * 2); brush.fill(); brush.globalAlpha = 1; brush.fillStyle = ground; brush.beginPath(); brush.arc(0, 0, seen, 0, Math.PI * 2); brush.fill();
  const light = brush.createRadialGradient(0, 0, 0, 0, 0, seen * 0.95); light.addColorStop(0, lit); light.addColorStop(1, gone(lit)); brush.fillStyle = light; brush.fill();
  const poses = [1, -1].map((up) => { const out = new Float32Array(stones.length * POSE); gather(one, 1, 0, up as 1 | -1, out); return out; }); const petals = new Path2D(PETALS); const starts: number[] = []; one.rings.reduce((at, n) => { starts.push(at); return at + n; }, 0);
  /** The place of a cube on the picture: the brush is turned into it, and `k` says how far it looks to us. */
  const at = (half: 0 | 1, i: number, paint: (k: number) => void) => { const p = poses[half]; const o = i * POSE; const [x, y, z, rx, ry, rz, ux, uy, uz] = p.subarray(o, o + POSE); const w = eye / (eye - z); const nz = rx * uy - ry * ux; const nx = ry * uz - rz * uy; const ny = rz * ux - rx * uz; const d = Math.hypot(x, y, eye - z); const k = (-nx * x - ny * y + nz * (eye - z)) / d; if (k < 0.03) return; brush.save(); brush.transform((rx * w + ((rz * x) / eye) * w) * cell, -(ry * w + ((rz * y) / eye) * w) * cell, -(ux * w + ((uz * x) / eye) * w) * cell, (uy * w + ((uz * y) / eye) * w) * cell, x * w * cell, -y * w * cell); paint(k); brush.restore(); };
  brush.strokeStyle = line; for (const half of [0, 1] as const) stones.forEach((_, i) => at(half, i, (k) => { const o = i * POSE; const face_ = Math.max(0, 1 - Math.hypot(poses[half][o], poses[half][o + 1] * 1.2) / (radius * 1.05)); brush.globalAlpha = (0.3 + 0.62 * face_) * (0.35 + k * 0.65); brush.lineWidth = 1.1 / cell / Math.max(0.35, k); brush.strokeRect(-0.5, -0.5, 1, 1); brush.scale(1 / CUBE, 1 / CUBE); brush.translate(-CUBE / 2, -CUBE / 2); brush.lineWidth = (0.9 * CUBE) / cell / Math.max(0.35, k); brush.stroke(petals); })); brush.globalAlpha = 1;
  const people = [...face(9, 1, -1).map(({ at: spot, flower }) => ({ spot, flower })), ...WALLETS.map(([round, high, flower]) => ({ spot: spotOf(one, round, high), flower }))];
  for (const { spot: [x, y], flower } of people) { const ring = y < 0 ? -1 - y : y; const n = one.rings[ring]; at(y < 0 ? 1 : 0, starts[ring] + ((((x + n / 2) % n) + n) % n), () => { brush.shadowColor = full; brush.shadowBlur = cell * 0.7; brush.fillStyle = full; brush.fillRect(-0.5, -0.5, 1, 1); brush.shadowBlur = 0; brush.strokeStyle = edge; brush.lineWidth = 1 / cell; brush.strokeRect(-0.5, -0.5, 1, 1); brush.save(); brush.scale(1 / CUBE, 1 / CUBE); brush.translate(-CUBE / 2, -CUBE / 2); brush.lineWidth = CUBE / cell; brush.stroke(petals); brush.restore(); if (flower) { brush.scale(0.0135, 0.0135); brush.translate(-50, -50); brush.strokeStyle = bloom; brush.lineWidth = 2.7; brush.lineJoin = 'round'; for (const d of BLOOM.petals) { const path = new Path2D(d); brush.fill(path); brush.stroke(path); } } }); }
  paintName(canvas, brush, seen);
}

/** The heart with all its flowers open, and the one that goes along standing beside it. */
function paintHeart(canvas: HTMLCanvasElement): void {
  const all = size(canvas); const { columns, cell, row, phone } = all; const parts = heartOf({ ...all, rows: phone ? 31 : 27 }); const high = (phone ? 31 : 27) * row; const wide = columns * cell; canvas.style.width = `${wide}px`; canvas.style.height = `${high}px`; const top = Math.round((canvas.getBoundingClientRect().top - (canvas.closest('.stage')?.getBoundingClientRect().top ?? 0)) / row); canvas.dataset.hole = writeHoles(heartHoles({ ...all, rows: phone ? 31 : 27 }).map(([c, r, w, h]) => [c, r + top, w, h])); const brush = fit(canvas, wide, high); if (!brush) return; brush.clearRect(0, 0, wide, high); const [, , full, edge] = coloursOf(NAMES, canvas); const colours = flowerColours(canvas); const petals = petalsOf(8); const leaf = new Path2D(PETALS);
  for (const { c, r, dx, dy } of parts) { const [x, y] = [(c + dx / 2) * cell, (r + dy / 2) * row]; brush.fillStyle = full; brush.fillRect(x, y, cell + 0.5, row + 0.5); brush.strokeStyle = edge; brush.lineWidth = 1; brush.strokeRect(x + 0.5, y + 0.5, cell - 1, row - 1); brush.save(); brush.translate(x, y); brush.scale(cell / CUBE, row / CUBE); brush.lineWidth = CUBE / cell; brush.stroke(leaf); brush.restore(); }
  for (const { c, r, dx, dy, flower } of parts) { if (!flower) continue; brush.save(); brush.translate((c + 0.5 + dx / 2) * cell, (r + 0.5 + dy / 2) * row); head(brush, { kind: { n: 8, tint: 'white' }, petals, bends: petals.map(({ lift }) => bent(lift, 1.1)), rx: 0, ry: 0, heart: 1 }, (cell * 1.34) / 2 / 134, colours, null, true); brush.restore(); }
  const flowers = new Flowers(false); const place = phone ? [columns / 2 - 4.5, 29.6] : [columns / 2 - 14.5, 22.6]; flowers.set([{ id: 'own', kind: { n: 8, tint: 'white' }, here: true }], [{ x: place[0] * cell, y: place[1] * row, s: 0.0116 * cell, stem: 195, bend: 12, rx: 8, ry: 26 }], 0, { grown: true }); const noise = grain(brush); for (const { pose, x, y, s } of flowers.poses(9, true)) { brush.save(); brush.translate(x, y); shine(brush, pose, s, colours.shine); draw(brush, pose, s, colours, noise); brush.restore(); }
}

/** Both, painted again whenever the page has another size or other colours. */
export function stills(world: HTMLCanvasElement, heart: HTMLCanvasElement): { dress: () => void; stop: () => void } {
  const paint = () => { paintWorld(world); paintHeart(heart); }; paint(); let asked = 0; const again = () => { cancelAnimationFrame(asked); asked = requestAnimationFrame(() => requestAnimationFrame(paint)); }; window.addEventListener('resize', again); void document.fonts.ready.then(again); return { dress: paint, stop: () => { cancelAnimationFrame(asked); window.removeEventListener('resize', again); } };
}
