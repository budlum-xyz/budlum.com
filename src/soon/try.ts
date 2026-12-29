import type { Cell, Province } from './land.ts';
import { clamp, noted, smooth } from './math.ts';
/** Only for looking at the ground while it is made. */
export const tries: Province[] = [{ x: 0, z: 170, reach: 130, peak: 40, pit: -40, cell(c, r, x, z, far, w, out: Cell) {
  const k = 1 - smooth(60, 128, far); const a = Math.atan2(x, z - 170); if (far > 44) { const u = (a / (Math.PI * 2) + 0.5 + w * 0.02) % 1; out.high = Math.round(k * (6 + 26 * u) / 2.4) * 2.4; } else { out.high = -20 + 8 * noted(c, r, 3) * (far > 20 ? 1 : 0); out.cover = far > 26 ? 1 : 2; if (far < 13) { out.high = -34; } }
  out.open = noted(c, r, 9) < 0.3 ? 1 : -1; if (far > 100 && far < 108) { out.flower = 1; out.kind = 0; }
} }, { x: 150, z: 60, reach: 60, peak: 20, pit: -10, cell(c, r, _x, _z, far, w, out: Cell) { const u = clamp(1 - far / 60); out.high = 14 * u * (0.5 + 0.5 * Math.sin(w * 1.2 - far * 0.09)); out.cover = noted(c, r, 4) < 0.12 ? 3 : 0; } }];
