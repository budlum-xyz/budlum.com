/**
 * Another colour, and the same watercolour. What is drawn on a limb or a cover
 * goes from light to dark and from pale to full, and its line is darker than
 * all of it. When somebody paints it, only the colour is another: every place
 * of it is as much lighter or darker than the whole as it was drawn, and as
 * much paler. So white stays white in the light and has a grey line, and black
 * is black.
 *
 * It is done where it is seen, so no picture is made for it. The card and this
 * page do the same sum; what is no picture, as an eye, is dyed here.
 */
export type RGB = readonly [number, number, number];
/** How light something is, and two directions of colour: as an eye sees it, and not as a screen makes it. */
export type Lab = readonly [light: number, a: number, b: number];

const opened = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const shut = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export function labOf([r, g, b]: RGB): Lab {
  const [x, y, z] = [r, g, b].map((v) => opened(v / 255)); const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z); const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z); const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function rgbOf([light, a, b]: Lab): RGB {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3; const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3; const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const all = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]; /* What no screen can show is as light and a little paler. */ const grey = Math.min(1, Math.max(0, light)) ** 3; const pale = Math.min(1, ...all.map((v) => (v > 1 ? (1 - grey) / (v - grey) : v < 0 ? grey / (grey - v) : 1)));
  return all.map((v) => Math.round(255 * Math.min(1, Math.max(0, shut(Math.min(1, Math.max(0, grey + (v - grey) * pale))))))) as unknown as RGB;
}
/** So much paler or fuller than the whole something may be, and so much of its own light something dark has where the drawing is light. */
const FULL = 1.12; const LIFT = 0.22;
/** What `c` is when the whole of it, `from`, becomes `to`. */
export function dyed(c: Lab, from: Lab, to: Lab): Lab {
  const light = c[0] <= from[0] ? to[0] * (c[0] / from[0]) : to[0] + (1 - to[0]) * ((c[0] - from[0]) / (1 - from[0])) * (LIFT + (1 - LIFT) * to[0] * to[0]);
  const all = from[1] * from[1] + from[2] * from[2] || 1e-6; let [x, y] = [(c[1] * from[1] + c[2] * from[2]) / all, (c[2] * from[1] - c[1] * from[2]) / all]; const much = Math.hypot(x, y); if (much > FULL) { x *= FULL / much; y *= FULL / much; }
  return [light, x * to[1] - y * to[2], x * to[2] + y * to[1]];
}
/** The same for the card. */
export const DYED = `vec3 labOf(vec3 c) { c = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); vec3 l = pow(max(vec3(dot(c, vec3(.4122214708, .5363325363, .0514459929)), dot(c, vec3(.2119034982, .6806995451, .1073969566)), dot(c, vec3(.0883024619, .2817188376, .6299787005))), 0.), vec3(1. / 3.)); return vec3(dot(l, vec3(.2104542553, .793617785, -.0040720468)), dot(l, vec3(1.9779984951, -2.428592205, .4505937099)), dot(l, vec3(.0259040371, .7827717662, -.808675766))); }
vec3 rgbOf(vec3 c) { vec3 l = vec3(c.x + .3963377774 * c.y + .2158037573 * c.z, c.x - .1055613458 * c.y - .0638541728 * c.z, c.x - .0894841775 * c.y - 1.291485548 * c.z); l *= l * l; vec3 v = vec3(dot(l, vec3(4.0767416621, -3.3077115913, .2309699292)), dot(l, vec3(-1.2684380046, 2.6097574011, -.3413193965)), dot(l, vec3(-.0041960863, -.7034186147, 1.707614701))); float g = pow(clamp(c.x, 0., 1.), 3.); vec3 t = mix(mix(vec3(1.), g / max(g - v, 1e-5), step(v, vec3(0.))), (1. - g) / max(v - g, 1e-5), step(1., v)); v = clamp(g + (v - g) * min(1., min(t.x, min(t.y, t.z))), 0., 1.); return mix(v * 12.92, 1.055 * pow(v, vec3(1. / 2.4)) - .055, step(.0031308, v)); }
vec3 dyed(vec3 c, vec3 from, vec3 to) { float l = c.x <= from.x ? to.x * c.x / from.x : to.x + (1. - to.x) * (c.x - from.x) / (1. - from.x) * (${LIFT} + ${1 - LIFT} * to.x * to.x); vec2 q = vec2(dot(c.yz, from.yz), c.z * from.y - c.y * from.z) / max(dot(from.yz, from.yz), 1e-6); q *= min(1., ${FULL} / max(length(q), 1e-4)); return vec3(l, q.x * to.y - q.y * to.z, q.x * to.z + q.y * to.y); }
`;
export const hexOf = (ink: string): RGB => [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)) as unknown as RGB;
export const inkOf = (c: RGB): string => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

/** What Lubo's limbs and his cover are, each as a whole: everything on them is measured by that. */
export const LIMB = labOf([254, 224, 150]); export const COVER = labOf([254, 246, 224]);
/** How dark a line is round something that has none drawn, and the lines in it: as it is with the hair of Stella and the Black Book. */
export const LINE = 0.78;
export const darker = ([l, a, b]: Lab, k: number): Lab => [l * k, a, b];
