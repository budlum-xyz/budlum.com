/**
 * What everything on the floor shares: how the light falls, what the air does
 * with it, and how a landing goes through it: the cubes are lifted a little, one
 * ring after another, and with them whoever stands on them.
 */
import type { Program } from './gl.ts';
import type { RGBA } from './look.ts';
import type { V3 } from './math.ts';
import { CELL } from './plan.ts';

export type Light = { /** Where somebody is, how far it is light round them, and how much is seen without that. */ at: readonly [number, number]; round: number; far: number; /** Where the large sparkle stands. */ moon: V3; /** The air at the horizon, under the sparkle, and on the side it does not reach. */ air: RGBA; under: RGBA; away: RGBA; reach: number; /** How much of the sparkle lies on the floor. */ glitter: number; /** Lights that places give: where each is and how far it reaches, and its colour and how strong it is, four numbers and four. */ lamps?: readonly [Float32Array, Float32Array]; /** Where the star looks now: along which line, and how much. */ gaze?: readonly [number, number] };
/** So many of those count at a time. */ export const LAMPS = 6;
export const LIGHT = `uniform vec4 poolAt; uniform vec4 airAt, airUnder; uniform vec3 airAway, moon;
vec3 horizon(vec2 way) { float k = dot(normalize(way), normalize(moon.xz)); vec3 c = mix(airAway, airAt.rgb, smoothstep(-.9, .35, k)); k = max(k, 0.); return mix(c, airUnder.rgb, .2 * k * k * k + .8 * pow(k, 14.)); }
float seenAt(vec2 at) { vec2 d = at - poolAt.xy; return mix(poolAt.w, 1., exp(-dot(d, d) / (poolAt.z * poolAt.z))); }
vec3 aired(vec3 c, vec3 way) { float d = length(way); return mix(c, horizon(way.xz), 1. - exp(-pow(d / airAt.a, 1.7))); }
uniform vec4 lampAt[${LAMPS}], lampOf[${LAMPS}]; uniform vec2 gaze;
vec3 lamped(vec3 c, vec3 p, vec3 n) { vec3 sum = vec3(0.); for (int i = 0; i < ${LAMPS}; i++) { if (lampOf[i].a < .004) continue; vec3 d = lampAt[i].xyz - p; float far = length(d); float k = max(0., 1. - far / lampAt[i].w); sum += lampOf[i].rgb * lampOf[i].a * k * k * (.42 + .58 * max(dot(n, d / (far + .01)), 0.)); } float g = (p.x - gaze.x) / 150.; sum += airUnder.rgb * (.5 * gaze.y * exp(-g * g)) * (.55 + .45 * max(n.y, 0.)); return 1. - (1. - c) * exp(-sum * (.10 + 1.15 * c)); }`;
const NONE = new Float32Array(LAMPS * 4);
export function shine(gl: WebGL2RenderingContext, p: Program, { at, round, far, moon, air, under, away, reach, glitter, lamps, gaze }: Light) { gl.uniform4f(p.at('poolAt'), at[0], at[1], round, far); gl.uniform4f(p.at('airAt'), air[0], air[1], air[2], reach); gl.uniform4f(p.at('airUnder'), under[0], under[1], under[2], glitter); gl.uniform3f(p.at('airAway'), away[0], away[1], away[2]); gl.uniform3f(p.at('moon'), moon[0], moon[1], moon[2]); gl.uniform4fv(p.at('lampAt'), lamps?.[0] ?? NONE); gl.uniform4fv(p.at('lampOf'), lamps?.[1] ?? NONE); gl.uniform2f(p.at('gaze'), gaze?.[0] ?? 0, gaze?.[1] ?? 0); }

const WAVES = 4; /** So much higher or lower the floor may be that a wave still goes through it. */ const LEVEL = CELL * 3.5;
/** How fast a wave goes, as on the site, and how long somebody is up. */
const PACE = CELL / 0.055; const LONG = 0.62; const HIGH = 2.6;
/** Where somebody came down, and what is still on its way from there. */
export class Stir {
  private readonly waves = new Float32Array(WAVES * 4).fill(-99); /** How high the floor was where each began. */ private readonly highs = new Float32Array(WAVES); private next = 0; now = 0;
  wave(x: number, z: number, t: number, hard: number, y = 0) { this.highs[this.next] = y; this.waves.set([x, z, t, hard], this.next * 4); this.next = (this.next + 1) % WAVES; }
  step(t: number) { this.now = t; }
  /** Everything stands as it is planted. */
  clear() { this.waves.fill(-99); }
  /** Whether anything of it is under way within `room` of a place. */
  moves(x: number, z: number, room: number): boolean { const { waves: a } = this; for (let i = 0; i < WAVES * 4; i += 4) { if (a[i + 3] <= 0) continue; const late = this.now - a[i + 2]; const far = 26 + 82 * a[i + 3]; const d = Math.hypot(x - a[i], z - a[i + 1]); if (late >= 0 && d < far + room && d - room < late * PACE && d + room > (late - LONG) * PACE) return true; } return false; }
  /** How far it lifts whoever stands at a place, if that is about as high as where it began. */
  heave(x: number, z: number, y?: number): number { let h = 0; const { waves: a } = this; for (let i = 0; i < WAVES * 4; i += 4) { if (a[i + 3] <= 0 || (y !== undefined && Math.abs(y - this.highs[i / 4]) > LEVEL)) continue; const d = Math.hypot(x - a[i], z - a[i + 1]); const u = (this.now - a[i + 2] - d / PACE) / LONG; const far = 26 + 82 * a[i + 3]; if (u > 0 && u < 1 && d < far) h += a[i + 3] * HIGH * (1 - d / far) * Math.sin(Math.PI * u ** 0.72) * (1 - 0.25 * u); } return h; }
}
