/** The grain of his canvas: a fine, even noise that lies on everything he painted. */
import { chance } from './shapes.ts';

const made = new Map<string, HTMLCanvasElement>();
export function grain(brush: CanvasRenderingContext2D, ink = '51, 56, 41', strength = 0.17, dot = 1): CanvasPattern | null {
  const key = `${ink} ${strength} ${dot}`; let sheet = made.get(key);
  if (!sheet) { const side = 128; sheet = document.createElement('canvas'); sheet.width = side; sheet.height = side; const pen = sheet.getContext('2d'); if (!pen) return null; const next = chance(29); pen.fillStyle = `rgba(${ink}, ${strength})`; for (let y = 0; y < side; y += dot) for (let x = 0; x < side; x += dot) if (next() < 0.5) { pen.globalAlpha = 0.35 + 0.65 * next(); pen.fillRect(x, y, dot, dot); } made.set(key, sheet); }
  const pattern = brush.createPattern(sheet, 'repeat'); pattern?.setTransform(new DOMMatrix().scale(1 / brush.getTransform().a || 1)); return pattern;
}
