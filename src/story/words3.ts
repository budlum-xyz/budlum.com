/**
 * What is said on the page, letter by letter. The sentences stand in the page
 * as they are, for whoever reads or listens to it; here their letters are
 * painted at the very places the browser has given them, each a thing of its
 * own. So they can come one after the other out of what they belong to, and
 * the land goes by in front of them.
 */
import { form, numbers, program, show, type GL, type Program } from '../soon/gl.ts';

/** One letter: where it lies on the screen, in points of it, and where on the paper. */
export type Letter = { text: string; /** In the page's measure, from the left of what is said: where it begins, and how wide it is. */ left: number; wide: number; line: number; lit: boolean; /** How far under its upper edge it stands. */ foot: number; x: number; y: number; w: number; h: number; u: number; v: number };
/** How a letter is seen now: moved by so much of the page's measure, how much of it is there, and how far it is turned. */
export type Seen = { dx: number; dy: number; part: number; large?: number; turn?: number };
export type Said = { place: HTMLElement; letters: Letter[]; /** Of all of it, in the page's measure, where the letters themselves begin and end. */ left: number; top: number; wide: number; high: number; lines: number };

const ROOM = 4; const SIZE = 10;
/** The word in the colour is white on a coloured ground, and thin. There it has a soft shade round it, of the deepest step of that colour: two rings of its own form, so wide in heights of the writing and so dark. */
const SHADE = [[0.045, 0.12], [0.1, 0.05]] as const; const ROUND = 8;
const IN = `layout(location = 0) in vec4 aBox; layout(location = 1) in vec4 aPaper; layout(location = 2) in vec2 aPart; uniform vec2 uWide; out vec2 at; flat out vec2 how;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); at = mix(aPaper.xy, aPaper.zw, c); how = aPart.x > 1.5 ? vec2(aPart.x - 2., 2.) : vec2(abs(aPart.x), step(aPart.x, 0.)); vec2 p = mix(aBox.xy, aBox.zw, c); if (aPart.y != 0.) { vec2 m = (aBox.xy + aBox.zw) * .5; vec2 d = p - m; float s = sin(aPart.y), k = cos(aPart.y); p = m + vec2(d.x * k - d.y * s, d.x * s + d.y * k); } gl_Position = vec4(p / uWide * 2. - 1., 0., 1.); gl_Position.y *= -1.; }`;
const OUT = `in vec2 at; flat in vec2 how; out vec4 colour; uniform sampler2D uPaper; uniform vec4 uInk; uniform vec4 uWord; uniform vec4 uShade; void main() { float a = texture(uPaper, at).a * how.x; vec4 c = how.y > 1.5 ? uShade : mix(uInk, uWord, how.y); a *= c.a; colour = vec4(c.rgb * a, a); }`;

export class Words {
  private readonly gl: GL; private readonly one: Program; private readonly list: WebGLBuffer; private readonly form_: WebGLVertexArrayObject; private paper: WebGLTexture | null = null; private data = new Float32Array(0); private many = 0; private size: readonly [number, number] = [1, 1]; readonly said = new Map<string, Said>();
  constructor(gl: GL) { this.gl = gl; this.one = program(gl, IN, OUT); const f = 4; this.list = numbers(gl, 4, true); this.form_ = form(gl, [[this.list, [{ at: 0, size: 4, step: SIZE * f, each: true }, { at: 1, size: 4, step: SIZE * f, from: 4 * f, each: true }, { at: 2, size: 2, step: SIZE * f, from: 8 * f, each: true }]]]); }
  /** Reads where everything that is said stands, `host` being the screen, and writes its letters on one paper. */
  read(host: HTMLElement, fine: number) {
    const own = host.getBoundingClientRect(); this.said.clear(); type Sheet = { letter: Letter; font: string; up: number; spaced: string }; const sheets: Sheet[] = []; const range = document.createRange();
    for (const place of host.querySelectorAll<HTMLElement>('[data-said]')) {
      const letters: Letter[] = []; const lines = [...place.querySelectorAll<HTMLElement>('.said-line')]; const box = place.getBoundingClientRect(); const style = getComputedStyle(place); const size = Number.parseFloat(style.fontSize);
      lines.forEach((line, n) => {
        const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT); for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          if (node.parentElement?.closest('.sr-only')) continue; const text = node.textContent ?? ''; const lit = Boolean(node.parentElement?.closest('em')); let i = 0; for (const one of text) { range.setStart(node, i); range.setEnd(node, i + one.length); i += one.length; const at = range.getBoundingClientRect(); if (!one.trim() || !at.width) continue; const letter: Letter = { text: one, left: at.left - box.left, wide: at.width, line: n, lit, foot: 0, x: (at.left - own.left) * fine, y: (at.top - own.top) * fine, w: at.width * fine, h: at.height * fine, u: 0, v: 0 }; letters.push(letter); sheets.push({ letter, font: `${style.fontStyle} ${style.fontWeight} ${size * fine}px ${style.fontFamily}`, up: 0, spaced: style.letterSpacing }); }
        }
      });
      if (!letters.length) continue; const left = Math.min(...letters.map((one) => one.left)); const right = Math.max(...letters.map((one) => one.left + one.wide)); this.said.set(place.dataset.said ?? '', { place, letters, left: box.left - own.left + left, top: box.top - own.top, wide: right - left, high: box.height, lines: lines.length }); letters.forEach((one) => { one.left -= left; });
    }
    // Every letter has its own place on the paper, as far into a point of it as it is on the screen.
    const canvas = document.createElement('canvas'); const wide = 1024; let [x, y, high] = [ROOM, ROOM, 0]; for (const { letter } of sheets) { const w = Math.ceil(letter.w * 1.5) + ROOM * 2 + 2; const h = Math.ceil(letter.h) + 2; if (x + w > wide) { x = ROOM; y += high + ROOM; high = 0; } letter.u = x; letter.v = y; x += w + ROOM; high = Math.max(high, h); }
    canvas.width = wide; canvas.height = Math.max(8, Math.ceil(y + high + ROOM)); const pen = canvas.getContext('2d'); if (!pen) return; pen.fillStyle = '#000'; pen.textBaseline = 'alphabetic';
    for (const { letter, font } of sheets) { pen.font = font; const m = pen.measureText(letter.text); const up = m.fontBoundingBoxAscent; const down = m.fontBoundingBoxDescent; const line = (letter.h - up - down) / 2 + up; letter.foot = line / fine; pen.fillText(letter.text, letter.u + ROOM + (letter.x - Math.floor(letter.x)), letter.v + (letter.y - Math.floor(letter.y)) + line); }
    const { gl } = this; if (this.paper) gl.deleteTexture(this.paper); this.paper = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.paper); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
    this.size = [canvas.width, canvas.height]; this.data = new Float32Array((sheets.length * 2 + sheets.filter(({ letter }) => letter.lit).length * SHADE.length * ROUND) * SIZE);
  }
  begin(shaded = false) { this.many = 0; this.shaded = shaded; } private shaded = false;
  /** These letters, each as `seen` says. */
  put(name: string, fine: number, seen: (letter: Letter, i: number, said: Said) => Seen | null) {
    const said = this.said.get(name); if (!said) return; const { data, size: [W, H] } = this; said.letters.forEach((one, i) => {
      const how = seen(one, i, said); if (!how || how.part <= 0.004) return; const w = Math.ceil(one.w * 1.5) + ROOM * 2; const h = Math.ceil(one.h) + 1; const k = how.large ?? 1; const turn = how.turn ?? 0; const moves = how.dx !== 0 || how.dy !== 0 || k !== 1 || turn !== 0; const cx = Math.floor(one.x) - ROOM + (moves ? how.dx * fine : 0) + w / 2; const cy = Math.floor(one.y) + (moves ? how.dy * fine : 0) + h / 2;
      const lay = (x: number, y: number, part: number) => { const at = this.many * SIZE; if (at + SIZE > data.length) return; data.set([x - (w / 2) * k, y - (h / 2) * k, x + (w / 2) * k, y + (h / 2) * k, one.u / W, one.v / H, (one.u + w) / W, (one.v + h) / H, part, turn], at); this.many += 1; }; const there = Math.min(1, how.part);
      if (one.lit && this.shaded) for (const [far, dark] of SHADE) for (let j = 0; j < ROUND; j += 1) { const a = (j / ROUND) * Math.PI * 2; lay(cx + Math.cos(a) * far * one.h, cy + Math.sin(a) * far * one.h, 2 + dark * there); }
      lay(cx, cy, one.lit ? -there : there);
    });
  }
  paint(wide: readonly [number, number], ink: Float32Array, word: Float32Array, shade: Float32Array) {
    const { gl, one, paper, many, data } = this; if (!many || !paper) return; gl.bindBuffer(gl.ARRAY_BUFFER, this.list); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, many * SIZE), gl.DYNAMIC_DRAW); one.use(); gl.uniform2f(one.at('uWide'), ...wide); gl.uniform4fv(one.at('uInk'), ink); gl.uniform4fv(one.at('uWord'), word); gl.uniform4fv(one.at('uShade'), shade); show(gl, 0, paper, one.at('uPaper'));
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.form_); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many); gl.bindVertexArray(null);
  }
}
