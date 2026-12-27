/**
 * The garden itself, far off in the sky: his painting of the land, laid layer
 * on layer as the garden lays it, with its small flowers and the four who live
 * on it. It comes together when somebody first lands, breathes with the air,
 * and gives a little when somebody lands hard. Nobody ever reaches it.
 */
import { aim, Rig, type Kind, type Stand } from './blossom.ts';
import type { Flowerbed } from './flowers.ts';
import { form, picture, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { RGBA } from './look.ts';
import { chance, clamp, mix, type V3 } from './math.ts';
import { curve, type Curve } from './time.ts';

/** The paper his layers lie on, and where each of the small flowers is on it. */
const PAPER = [1080, 860] as const;
const SMALL: readonly (readonly [x: number, y: number, wide: number, high: number])[] = [[532, 70, 43, 30], [496, 134, 56, 48], [590, 149, 45, 32], [417, 157, 52, 40], [321, 167, 72, 60], [473, 203, 112, 74], [615, 209, 66, 47], [385, 214, 50, 40], [811, 229, 52, 40], [699, 233, 82, 61], [219, 238, 53, 40], [130, 243, 45, 36], [909, 243, 52, 44], [280, 249, 89, 62], [418, 262, 61, 52], [537, 282, 70, 54], [629, 286, 80, 62], [358, 322, 76, 51], [469, 352, 95, 76], [549, 432, 59, 54], [452, 445, 59, 48], [503, 514, 53, 45]];
/** The order they come in: all over the grass and not from one side to the other. */
const ORDER = [5, 13, 9, 18, 3, 6, 17, 1, 16, 10, 8, 19, 4, 15, 0, 12, 7, 20, 2, 11, 14, 21];
/** The four who live there, as in the film "the garden grows": where each has its foot on the paper, and its colour in the bed. */
const WHO: readonly (readonly [x: number, y: number, kind: Kind, tint: number, stem: number, leans: number])[] = [[319, 224, { n: 4, tint: 'green' }, 1, 236, -10], [535, 114, { n: 8, tint: 'purple' }, 2, 230, 4], [753, 224, { n: 16, tint: 'white' }, 0, 236, 10], [537, 368, { n: 8, tint: 'white' }, 0, 238, 16]];
/** How far away it is, which way, how high its middle, and on a phone more before one and higher; how wide it is and its flowers are. */
const FAR = 430; const SIDEWAYS = 0.46; const HIGH = 92; const WIDE = 168; const K = WIDE / PAPER[0]; const SIZE = 0.83 * K;
const LAID = 1.62;
const go = (t: number, from: number, long: number, a: number, b: number, e: Curve) => mix(a, b, curve(e, clamp((t - from) / long)));

const V = `uniform mat4 view; uniform vec3 at, right; uniform vec4 cut[${SMALL.length}]; uniform float grown[${SMALL.length}]; uniform float drop; out vec2 on; void main() { vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); vec4 c = cut[gl_InstanceID]; vec2 p = c.xy + c.zw * q; on = p / vec2(${PAPER.map((v) => v.toFixed(1)).join(', ')}); vec2 m = c.xy + c.zw * .5; p = m + (p - m) * grown[gl_InstanceID]; p.y += drop; vec2 s = (p - vec2(540., 430.)) * ${K.toFixed(5)}; gl_Position = view * vec4(at + right * s.x - vec3(0., s.y, 0.), 1.); }`;
const F = `in vec2 on; out vec4 colour; uniform sampler2D art; uniform vec4 fog; uniform float there; void main() { vec4 c = texture(art, on); colour = vec4(mix(c.rgb, fog.rgb, fog.a), c.a * there); }`;

type One = { rig: Rig; stand: Stand; x: number; y: number; tint: number; next: number };
export class Island {
  private readonly gl: GL; private readonly paintIt: Program; private readonly none: WebGLVertexArrayObject; private readonly layers: readonly WebGLTexture[]; private born = Infinity; private readonly people: One[]; private readonly luck = chance(451); private quiet = 9; private at: V3 = [0, 0, 0]; private right: V3 = [1, 0, 0]; private pressed = -9;
  constructor(gl: GL, layers: readonly TexImageSource[]) {
    this.gl = gl; this.paintIt = program(gl, V, F); this.none = form(gl, []); this.layers = layers.map((one) => picture(gl, one));
    this.people = WHO.map(([x, y, kind, tint, stem, bend]) => { const stand: Stand = { x: 0, z: 0, yaw: 0, s: SIZE, stem, bend, rx: 10, ry: 0, leafAt: 0.4 }; return { rig: new Rig(kind, stand).gone(), stand, x, y, tint, next: 0 }; });
  }
  /** It comes together now; `whole`, it is there already. */
  begin(t: number, whole = false) { this.born = whole ? t - 60 : t + 0.5; this.people.forEach(({ rig, stand }, i) => { rig.gone().grow(this.born + LAID + 0.35 + i * 0.22, stand); }); this.people.forEach((one, i) => { one.next = this.born + LAID + 4 + i; }); this.quiet = this.born + LAID + 5; }
  get grown() { return this.born < Infinity; }
  /** Somebody came down hard: the wave reaches it, it gives, and the four are thrown up. */
  landed(t: number, hard: number) { if (t < this.born + LAID + 2.6 || hard < 0.3) return; const late = t + 0.62; this.pressed = late; this.people.forEach(({ rig }, i) => { if (rig.until < t) { rig.hop(late + i * 0.05, 0, 0, { high: (30 + 50 * hard) * K }); if (i % 2) rig.laugh(late + 0.9 + i * 0.1); } }); this.quiet = late + 2.4; }
  /** Where it is for whoever looks from there, and what the four do. */
  step(t: number, eye: V3, x: number, z: number, looks: V3, still: boolean, tall = false) {
    if (!this.grown) return; const drift = (tall ? 0.1 : SIDEWAYS) + (still ? 0 : Math.sin(t * 0.021) * 0.05); const give = (t < this.pressed + 0.09 ? go(t, this.pressed, 0.09, 0, -5, 'o') : go(t, this.pressed + 0.09, 0.5, -5, 0, 'b')) + (still ? 0 : Math.sin(t * 0.7) * 1.5);
    this.at = [x + Math.sin(drift) * FAR, (tall ? 168 : HIGH) + give, z + Math.cos(drift) * FAR]; const [dx, dz] = [this.at[0] - eye[0], this.at[2] - eye[2]]; const l = Math.hypot(dx, dz) || 1; this.right = [-dz / l, 0, dx / l]; if (still) return;
    for (const one of this.people) { const { rig } = one; if (t < one.next || rig.until > t) continue; const q = this.luck(); if (q < 0.34) rig.blink(t); else if (q < 0.55) rig.wave(t); else if (q < 0.7) { const [rx, ry] = aim(looks[0] - this.at[0], looks[2] - this.at[2], -60, Math.atan2(-dx, -dz)); rig.look(t, 0.5, clamp(rx + 14, -10, 30), clamp(ry, -30, 30), 'b'); } else if (q < 0.85) rig.look(t, 0.6, 6 + this.luck() * 18, (this.luck() - 0.5) * 60); else rig.ring(t); one.next = t + 1.6 + this.luck() * 4; }
    // Two of them talk, turned to each other.
    if (t > this.quiet) { const i = Math.floor(this.luck() * 4); const j = (i + 1 + Math.floor(this.luck() * 3)) % 4; const [a, b] = [this.people[i], this.people[j]]; if (a.rig.until < t && b.rig.until < t) { const way = Math.sign(b.x - a.x) || 1; a.rig.look(t, 0.42, 8, 40 * way, 'b'); b.rig.look(t + 0.1, 0.42, 8, -40 * way, 'b'); a.rig.talk(t + 0.6, t + 2, i * 31 + 7); b.rig.nod(t + 1.5, 2); b.rig.talk(t + 2.4, t + 3.7, j * 17 + 3); a.rig.laugh(t + 3.9); b.rig.laugh(t + 4); a.rig.look(t + 5, 0.6, a.stand.rx, 0); b.rig.look(t + 5, 0.6, b.stand.rx, 0); a.next = b.next = t + 6; this.quiet = t + 8 + this.luck() * 8; } else this.quiet = t + 0.5; }
  }
  /** The layers, each falling onto the one below. */
  paint(view: M44Like, t: number, fog: RGBA) {
    const u = t - this.born; if (u < 0) return; const { gl, paintIt: p } = this; p.use(); gl.bindVertexArray(this.none); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('at'), ...this.at); gl.uniform3f(p.at('right'), ...this.right); gl.uniform4f(p.at('fog'), fog[0], fog[1], fog[2], 0.1);
    gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); const whole = new Float32Array([0, 0, ...PAPER]); const one = new Float32Array([1]);
    const layer = (i: number, drop: number, there: number) => { if (there < 0.01) return; show(gl, 0, this.layers[i], p.at('art')); gl.uniform4fv(p.at('cut'), whole); gl.uniform1fv(p.at('grown'), one); gl.uniform1f(p.at('drop'), drop); gl.uniform1f(p.at('there'), there); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1); };
    const give = [0.96, 1.36].reduce((sum, at) => sum + (u < at + 0.07 ? go(u, at, 0.07, 0, 9, 'o') : go(u, at + 0.07, 0.22, 9, 0, 'io')), 0); const fall = (at: number) => (u < at + 0.36 ? go(u, at, 0.36, -210, 0, 'dn') : u < at + 0.46 ? go(u, at + 0.36, 0.1, 0, -9, 'o') : go(u, at + 0.46, 0.12, -9, 0, 'io'));
    layer(0, go(u, 0.15, 0.7, 150, 0, 'o') + give, go(u, 0.15, 0.3, 0, 1, 'l')); layer(1, fall(0.6) + give, go(u, 0.6, 0.16, 0, 1, 'l')); const rise = fall(1) + give; layer(2, rise, go(u, 1, 0.16, 0, 1, 'l'));
    show(gl, 0, this.layers[3], p.at('art')); gl.uniform4fv(p.at('cut'), SMALL.flat()); const sizes = new Float32Array(SMALL.length); ORDER.forEach((which, i) => { sizes[which] = go(u, LAID - 0.07 + i * 0.05, 0.34, 0, 1, 'b'); }); gl.uniform1fv(p.at('grown'), sizes); gl.uniform1f(p.at('drop'), rise); gl.uniform1f(p.at('there'), 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, SMALL.length); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  /** Hands the four to the painter of the flowers. They look at whoever sees them; those in front stand a little nearer. */
  give(bed: Flowerbed, t: number, still: boolean, shine: RGBA) {
    if (t < this.born + LAID) return; const [x, y, z] = this.at; const { right } = this; const ahead = [right[2], -right[0]]; const yaw = Math.atan2(-ahead[0], -ahead[1]);
    this.people.forEach((one, i) => { const s = (one.x - 540) * K; const near = 6 + one.y * 0.05; const breath = still ? 0 : 1; const w = t * 1.85 + i * 1.7; const pose = one.rig.pose(t, { side: 1.3 * breath * Math.sin(w), leaf: 2 * breath * Math.sin(w - 0.5) }); bed.add({ ...pose, x: x + right[0] * s - ahead[0] * near, z: z + right[2] * s - ahead[1] * near, yaw, lift: pose.lift + y + (430 - one.y) * K, shade: 0 }, one.tint, [0, 0, 0, 0], shine); });
  }
}
