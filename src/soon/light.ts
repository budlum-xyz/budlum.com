/**
 * What everything on the floor shares: how the light falls, what the air does
 * with it, and how a landing goes through it. The floor itself stays flat: it
 * is the flowers that are thrown up, one ring after another.
 */
import type { Program } from './gl.ts';
import type { RGBA } from './look.ts';
import type { V3 } from './math.ts';
import { CELL } from './plan.ts';

export type Light = { /** Where somebody is, how far it is light round them, and how much is seen without that. */ at: readonly [number, number]; round: number; far: number; /** Where the large sparkle stands. */ moon: V3; /** The air at the horizon, under the sparkle, and on the side it does not reach. */ air: RGBA; under: RGBA; away: RGBA; reach: number; /** How much of the sparkle lies on the floor. */ glitter: number };
export const LIGHT = `uniform vec4 poolAt; uniform vec4 airAt, airUnder; uniform vec3 airAway, moon;
vec3 horizon(vec2 way) { float k = dot(normalize(way), normalize(moon.xz)); vec3 c = mix(airAway, airAt.rgb, smoothstep(-.9, .35, k)); k = max(k, 0.); return mix(c, airUnder.rgb, .2 * k * k * k + .8 * pow(k, 14.)); }
float seenAt(vec2 at) { vec2 d = at - poolAt.xy; return mix(poolAt.w, 1., exp(-dot(d, d) / (poolAt.z * poolAt.z))); }
vec3 aired(vec3 c, vec3 way) { float d = length(way); return mix(c, horizon(way.xz), 1. - exp(-pow(d / airAt.a, 1.7))); }`;
export function shine(gl: WebGL2RenderingContext, p: Program, { at, round, far, moon, air, under, away, reach, glitter }: Light) { gl.uniform4f(p.at('poolAt'), at[0], at[1], round, far); gl.uniform4f(p.at('airAt'), air[0], air[1], air[2], reach); gl.uniform4f(p.at('airUnder'), under[0], under[1], under[2], glitter); gl.uniform3f(p.at('airAway'), away[0], away[1], away[2]); gl.uniform3f(p.at('moon'), moon[0], moon[1], moon[2]); }

const WAVES = 4;
/** How fast a wave goes, as on the site, and how long somebody is up. */
const PACE = CELL / 0.055; const LONG = 0.62;
export const MOVES = `uniform vec4 waves[${WAVES}]; uniform float now;
float heave(vec2 p) { float h = 0.; for (int i = 0; i < ${WAVES}; i++) { float d = distance(p, waves[i].xy); float u = (now - waves[i].z - d / ${PACE.toFixed(1)}) / ${LONG.toFixed(2)}; float far = 26. + 82. * waves[i].w; if (u > 0. && u < 1. && d < far) h += waves[i].w * 9. * (1. - d / far) * sin(3.1416 * pow(u, .72)) * (1. - .25 * u); } return h; }`;

/** Where somebody came down, and what is still on its way from there. */
export class Stir {
  private readonly waves = new Float32Array(WAVES * 4).fill(-99); private next = 0; now = 0;
  wave(x: number, z: number, t: number, hard: number) { this.waves.set([x, z, t, hard], this.next * 4); this.next = (this.next + 1) % WAVES; }
  step(t: number) { this.now = t; }
  /** Everything stands as it is planted. */
  clear() { this.waves.fill(-99); }
  tell(gl: WebGL2RenderingContext, p: Program) { gl.uniform4fv(p.at('waves'), this.waves); gl.uniform1f(p.at('now'), this.now); }
  /** The same sums as in the shader. */
  heave(x: number, z: number): number { let h = 0; const { waves: a } = this; for (let i = 0; i < WAVES * 4; i += 4) { if (a[i + 3] <= 0) continue; const d = Math.hypot(x - a[i], z - a[i + 1]); const u = (this.now - a[i + 2] - d / PACE) / LONG; const far = 26 + 82 * a[i + 3]; if (u > 0 && u < 1 && d < far) h += a[i + 3] * 9 * (1 - d / far) * Math.sin(Math.PI * u ** 0.72) * (1 - 0.25 * u); } return h; }
}
