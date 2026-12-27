/**
 * A garden without an end under the brand's star, and one of the four who walks
 * there. The floor is flat, and made of its cubes; flowers stand on it, and come
 * along. There is nothing to win and nowhere to arrive, and nothing is kept:
 * when the tab is closed it is over.
 */
import './soon.css';
import petalsUrl from './art/cube.webp?url'; import linesUrl from './art/lines.webp?url'; import petalUrl from './art/petal.webp?url'; import smallUrl from './art/sparkles.webp?url'; import signsUrl from './art/signs.webp?url'; import starUrl from './art/star.webp?url'; import stonesUrl from './art/stones.webp?url'; import paintedUrl from './art/painting.webp?url'; import valleyUrl from './art/valley.webp?url'; import meteorUrl from './art/meteor.webp?url'; import eyesUrl from './art/eyes.webp?url'; import shadeUrl from './art/shade.webp?url';
import luboShape from './figures/lubo.gz?url'; import luboSmall from './figures/lubo-small.webp?url'; import luboBig from './figures/lubo.webp?url';
import bordoShape from './figures/bordo.gz?url'; import bordoSmall from './figures/bordo-small.webp?url'; import bordoBig from './figures/bordo.webp?url';
import greenShape from './figures/green.gz?url'; import greenSmall from './figures/green-small.webp?url'; import greenBig from './figures/green.webp?url';
import whiteShape from './figures/white.gz?url'; import whiteSmall from './figures/white-small.webp?url'; import whiteBig from './figures/white.webp?url';
import { Mood } from './acts.ts';
import { Ground } from './cubes.ts';
import { Eyes } from './eyes.ts';
import { FACES } from './face.ts';
import { Easels, Figure, type Air, type Moment } from './figure.ts';
import { Flowerbed, tintsOf } from './flowers.ts';
import { MANNERS, RUN, WALK, Walker } from './gait.ts';
import { picture } from './gl.ts';
import { Hands } from './hands.ts';
import { Keys } from './keys.ts';
import { Stir, type Light } from './light.ts';
import { css, floorOf, following, hex, inkOf, kindsOf, lookOf, main, over, skyOf, type Floor, type Ground as Kind, type Look, type RGBA, type Sky as Heaven } from './look.ts';
import { all, around, chance, clamp, ease, flat, joined, mix, moved, put, scaled, seen, smooth, TAU, turnY, RAD, type M44, type V3 } from './math.ts';
import { Meadow } from './meadow.ts';
import { fills, light, Menu, pad } from './menu.ts';
import { away, CELL, TIP } from './plan.ts';
import { SIGNS } from './shapes.ts';
import { Signs } from './signs.ts';
import { MOON, Sky } from './sky.ts';
import { curve } from './time.ts';
import { Town, Towers } from './towers.ts';

const WHO = [
  { key: 'lubo', label: 'Lubo', wide: 8, url: { shape: luboShape, small: luboSmall, big: luboBig } }, { key: 'bordo', label: 'Burgundy', wide: 12, url: { shape: bordoShape, small: bordoSmall, big: bordoBig } },
  { key: 'green', label: 'Green', wide: 14, url: { shape: greenShape, small: greenSmall, big: greenBig } }, { key: 'white', label: 'White', wide: 10, url: { shape: whiteShape, small: whiteSmall, big: whiteBig } },
] as const;
/** The light comes from the star: a shadow lies on the other side, so much further for everything that is higher. */
const SLANT = [0.07, -0.6] as const; /** How far one sees. */ const REACH = 620; /** How wide somebody is. */ const ROOM = 10;
/** When one looks down from the star, and when somebody falls out of it. */
const LOWER = 0.75; const FALL = 0.8;

/** Everything of a look, as numbers. */
type Tone = { floor: Floor; sky: Heaven; kinds: readonly number[]; ink: RGBA; tints: readonly number[]; hue: number; dark: number };
const toneOf = ({ floor, sky, hue }: Look): Tone => ({ floor: floorOf(floor, hue), sky: skyOf(sky, hue), kinds: kindsOf(floor, hue), ink: inkOf(floor, hue), tints: tintsOf(floor, hue), hue, dark: floor === 'dark' ? 1 : 0 });
/** Between two of the same kind, whatever they are made of. */
function amid<T>(a: T, b: T, t: number): T { if (typeof a === 'number') return mix(a, b as number, t) as T; if (Array.isArray(a)) return a.map((v, i) => amid(v, (b as unknown[])[i], t)) as T; return Object.fromEntries(Object.entries(a as object).map(([k, v]) => [k, amid(v, (b as Record<string, unknown>)[k], t)])) as T; }
/** How light a colour is to the eye, and which of the three grounds it is nearest to. */
const kindOf = ([r, g, b]: readonly number[]): Kind => { const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; return l < 0.42 ? 'dark' : l > 0.76 ? 'light' : 'colored'; };
const ROWS: Record<Kind, 0 | 1 | 2> = { dark: 0, light: 1, colored: 2 };

const root = document.getElementById('soon') as HTMLElement; const calm = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.createElement('canvas'); canvas.className = 'world'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'A garden of cubes and flowers without an end, under a star of stone. Walk with W A S D or the arrow keys, run with Shift, jump with Space and once more in the air to fly, hold it to glide, drag to look around and up. The flowers come along.');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
/** What is said where there is no world to be seen, under a sparkle, and what can be done about it. */
function say(what: string, again?: string) {
  root.dataset.state = 'missing'; root.removeAttribute('aria-busy'); const sign = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sign.setAttribute('viewBox', '0 0 100 100'); sign.setAttribute('aria-hidden', 'true'); const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', SIGNS.sparkle.body[0]); sign.append(path); const text = document.createElement('p'); text.textContent = what; const box = document.createElement('div'); box.className = 'missing'; box.setAttribute('role', 'alert'); box.append(sign, text);
  if (again) { const button = document.createElement('button'); button.type = 'button'; button.textContent = again; button.addEventListener('click', () => location.reload()); box.append(button); } root.replaceChildren(box);
}
if (gl) begin(gl); else say('This place needs WebGL 2, and this browser does not have it.');

function begin(gl: WebGL2RenderingContext) {
  /* What was chosen, and what moves. All of it is here and nowhere else. */
  let look: Look = lookOf(new URLSearchParams(location.search).get('look')); let who = 0; let wish = 0; let before = toneOf(look); let goal = before; let tone = before; let taken: Tone | null = null; let turned = -9; let wave = false; let ring: [number, number, number] = [0, 0, 1e6]; let t = 0; let last = 0; let frame = 0; let sharp = 1; let slow = 0; let asked = 0; let bright = 0;
  const touch = !matchMedia('(any-pointer: fine)').matches; const eyes = new Eyes(); const stir = new Stir(); const keys = new Keys(touch); const luck = chance(Math.floor(Math.random() * 1e9)); const mood = new Mood(luck); let walker: Walker | null = null; let spin = -9; let next: number | null = null; let landed = -1; let from: [number, number] = [0, 0]; let went = 0; let peek: [number, number] | null = null; let greets = 0; let danced = 0; const figures: (Figure | undefined)[] = []; const idle: (Walker | undefined)[] = []; let menuAt = -9; let over_ = -1; let bloomed = 0; let struck = -9; let dark = 0; /** What comes down to the ground: when, where, and when the next one does. */ let falls: { t: number; x: number; z: number } | null = null; let nextFall = 15;

  const { pad: petals, knob } = pad(); petals.dataset.on = look.sky; const menu = new Menu(WHO, { who: (i) => choose(i), view: (view) => { if (walker) eyes.go(view, walker); tell(); }, floor: () => change({ floor: following(look.floor) }, true), sky: () => { change({ sky: following(look.sky) }, false); if (!calm.matches) stage?.sky.wave(t, 1); }, hue: (hue) => change({ hue }, false), open: (open) => { menuAt = t; petals.classList.toggle('is-away', open && innerWidth < 700); if (open) void Promise.all(WHO.map((_, i) => fetchOne(i))).catch(() => undefined); } });
  menu.people.forEach((one, i) => { one.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse' && over_ !== i) { over_ = i; if (!calm.matches && i !== (next ?? who)) idle[i]?.do(i % 2 ? 'wink' : 'hello'); } }); one.addEventListener('pointerleave', () => { over_ = -1; }); });
  const page = document.documentElement.style; page.setProperty('--hue', `${look.hue}`); page.background = css(tone.sky.top); /* The page has the colours of its sky before there is one. */
  const { waits, fill } = fills(); root.setAttribute('aria-busy', 'true'); waits.dataset.on = look.sky; root.replaceChildren(canvas, light(), waits, petals, menu.root); menu.over.forEach((one) => { one.dataset.on = look.sky; }); (root.querySelector('.light') as SVGElement).dataset.on = look.sky; requestAnimationFrame(() => fill(1)); const hands = new Hands(canvas, petals, knob); addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') peek = [event.clientX, event.clientY]; });
  const tell = () => { menu.tell(next ?? who, eyes.view, look); Object.assign(root.dataset, { who: WHO[next ?? who].key, view: eyes.view, floor: look.floor, sky: look.sky, hue: `${look.hue}` }); };

  /* The world, as the graphics card has it. It is made again if the card forgets it. */
  const narrow = Math.min(innerWidth, innerHeight) < 600; const wide_ = narrow ? 600 : 740; const town = new Town(innerWidth / innerHeight < 0.8); let stage: ReturnType<typeof build> | null = null; let art: HTMLImageElement[] | null = null; let pointed = ''; let meadow: Meadow | null = null;
  function build([cube, line, petal, small, signs, star, stones, painted, valley, meteor, kit, shade]: HTMLImageElement[]) {
    const [petals_, lines, stars] = [picture(gl, cube, { repeat: true, fine: true }), picture(gl, line, { repeat: true, fine: true }), picture(gl, small, { least: 5 })];
    return { easels: new Easels(gl, kit), ground: new Ground(gl, petals_, lines, keys.letters(gl)), towers: new Towers(gl, petals_, lines), sky: new Sky(gl, { small: stars, star, stones, painted, valley, meteor, shade, petals: petals_, lines }), bed: new Flowerbed(gl, picture(gl, petal)), signs: new Signs(gl, picture(gl, signs, { thin: true }), stars) };
  }
  async function fetchOne(i: number): Promise<Figure | undefined> { const own = stage; if (figures[i] || !own) return figures[i]; const face = FACES[WHO[i].key]; const made = await Figure.load(own.easels, WHO[i].url, face); if (own !== stage) return undefined; /* The card forgot everything meanwhile. */ figures[i] ??= made; idle[i] ??= new Walker(made.head, MANNERS[WHO[i].key], 11 + i * 7, face); return figures[i]; }

  /** Whoever was asked for last comes, however long the others take. */
  function choose(i: number) { if (i === wish) return; wish = i; if (i === who) { next = null; tell(); return; } void fetchOne(i).then((one) => { if (wish !== i) return; if (!one || !walker) { wish = next ?? who; return; } next = i; tell(); void one.sharpen(); if (!calm.matches) idle[i]?.do('find'); }, () => { if (wish === i) wish = next ?? who; }); }
  /** Somebody jumps, and while they turn in the air they become another. */
  function swap() { if (next === null || !walker || !figures[next]) return; const was = walker; const made = new Walker((figures[next] as Figure).head, MANNERS[WHO[next].key], 3 + next, FACES[WHO[next].key]); made.follow(was); walker = made; who = next; next = null; greets = t; stage?.signs.burst(t, walker.x, walker.y + 26, walker.z, 14, 34, 0.8, 1.3); }
  function change(more: Partial<Look>, by: boolean) { look = { ...look, ...more }; before = { ...tone, floor: by && t - turned < 1.2 && wave ? goal.floor : tone.floor }; goal = toneOf(look); turned = t; wave = by; if (walker) ring = [walker.x, walker.z, 0]; if (more.hue !== undefined) document.documentElement.style.setProperty('--hue', `${look.hue}`); tell(); }
  /** The colours as they are now. A floor turns over cube by cube, a sky comes from behind the star, and everything else goes over evenly. */
  function mixTone() { const u = clamp((t - turned) / (wave ? 1.15 : 0.8)); if (u >= 1) { tone = goal; before = goal; ring = [0, 0, 1e6]; return; } const k = curve('s', wave ? clamp(u * 1.5) : u); const all_ = amid(before, goal, k); tone = wave ? { ...all_, floor: goal.floor, hue: goal.hue } : all_; ring = wave ? [ring[0], ring[1], 4 + 1500 * u * u * u + 160 * u] : [0, 0, 1e6]; }

  /* What is where, for one picture. */
  function resize() { const most = Math.min(devicePixelRatio || 1, 2) * sharp; const [w, h] = [Math.max(1, Math.round(innerWidth * most)), Math.max(1, Math.round(innerHeight * most))]; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }
  const moment = (one: Walker, rootAt: Moment['root']): Moment => ({ bones: one.bones, root: rootAt, front: one.front.x, back: one.back.x, bow: one.back.v * 0.02, press: one.press.x, hair: [one.hair[0].x, one.hair[1].x, one.hair[2].x], face: one.face });
  /** The four in the corner, each in a place of its own over the world. */
  function people(density: number) {
    if (!menu.open && t - menuAt > 0.3) return; /* The corner falls into the dark of the sky, under them. */ stage?.sky.close(tone.sky, 0.8 * (menu.open ? smooth(0, 0.34, t - menuAt) : smooth(0.24, 0, t - menuAt)), 0, [Math.min(2.6, 1760 / innerWidth), Math.min(1.7, 1120 / innerHeight)]); gl.enable(gl.SCISSOR_TEST);
    menu.people.forEach((button, i) => {
      const figure = figures[i]; const one = idle[i]; if (!figure || !one) return; const box = button.getBoundingClientRect(); const come = menu.open ? curve('b', clamp((t - menuAt - 0.05 * i) / 0.42)) : 1 - curve('io', clamp((t - menuAt) / 0.22)); if (come <= 0.01) return; const chosen = i === (next ?? who); const size = come * (chosen ? 1 : 0.88);
      const [x, y, w, h] = [Math.round(box.left * density), Math.round((innerHeight - box.bottom) * density), Math.round(box.width * density), Math.round(box.height * density)]; const room = Math.round(w * 0.14); gl.viewport(x - room, y, w + room * 2, h); gl.scissor(x - room, y, w + room * 2, h); gl.clear(gl.DEPTH_BUFFER_BIT);
      const half = 31; const aspect = (w + room * 2) / h; const view = joined(flat(half, aspect, 1, 300), seen([0, half - 2.5, 150], [1, 0, 0], [0, 1, 0], [0, 0, 1])); const aside = peek && !calm.matches ? clamp((peek[0] - box.left - box.width / 2) / 420, -1, 1) * 0.55 : 0; one.looks = [aside * 1.2, 0]; const pose = moment(one, all(moved(0, (come - 1) * 26 + one.y, 0), turnY((chosen ? 0.42 : 0.2) + aside), scaled(size, size, size))); figure.paint(view, [0, half, 150], pose, { light: [1, 1, 1, 1], fog: [0, 0, 0, 0], far: 1e6 }, (half * 2) / h / 150, { there: 1 });
    }); gl.disable(gl.SCISSOR_TEST);
  }
  /** What is written over the world takes the colour that can be read there. */
  function read(watch: { across: V3; upward: V3; ahead: V3; eye: V3 }) {
    const behind = (x: number, y: number): RGBA => { const [u, v] = [(x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2]; const d = [0, 1, 2].map((i) => watch.ahead[i] + watch.across[i] * u + watch.upward[i] * v); const l = Math.hypot(d[0], d[1], d[2]); const up = d[1] / l; const { air, half, top } = tone.sky; if (up < -0.002) { const far = watch.eye[1] / -up; const k = 1 - Math.exp(-((far / REACH) ** 1.7)); return over([air[0], air[1], air[2], k], tone.floor.ground); } const e = Math.asin(clamp(up)) / (Math.PI / 2); return amid(amid(air, half, 1 - Math.exp(-e * 8)), top, smooth(0.10, 0.62, e)); };
    for (const one of [...menu.over, petals]) { const box = one.getBoundingClientRect(); if (!box.width) continue; const now = kindOf(behind(box.left + box.width / 2, box.top + box.height / 2)); if (one.dataset.on !== now) one.dataset.on = now; } const lit = root.querySelector('.light') as SVGElement; const main_ = menu.over[0].dataset.on as Kind; if (lit.dataset.on !== main_) lit.dataset.on = main_;
  }
  const spots = new Float32Array(32);

  function step(now: number) { frame = requestAnimationFrame(step); const since = last ? (now - last) / 1000 : 0.016; last = now; tick(Math.min(since, 0.05)); watchTime(since); }
  /** Where pictures take too long they become a little less sharp. */
  function watchTime(since: number) { if (t < 3 || since > 0.4) return; slow = mix(slow, since, 0.04); if (slow > 0.024 && sharp > 0.5 && t > asked) { sharp *= 0.86; asked = t + 1.6; slow = 0.016; } }

  function tick(dt: number) {
    if (!stage || !walker || !meadow || !figures[who]) return; t += dt; const { ground, sky, bed, signs, towers } = stage; resize(); const density = canvas.width / innerWidth; const aspect = canvas.width / canvas.height; const still = calm.matches; meadow.calm = still; const hand = hands.read(); if (eyes.view === 'front') hand.ahead = -hand.ahead; /* Forwards is where they look: here that is towards whoever watches them. */ mixTone();
    // First there is only the star. The small ones come out from behind it, one looks down, and somebody falls out of it.
    const there = landed >= 0; const came = !there && t > FALL; if (there || came) { if (hand.side || hand.up) eyes.look(hand.side, hand.up); if (hand.near !== 1) eyes.zoom(hand.near); } if (!there && t > LOWER && t - dt <= LOWER) eyes.lower(); if (came && !walker.air) walker.drop(still ? 0 : 205);
    const [s, c] = [Math.sin(eyes.yaw), Math.cos(eyes.yaw)]; const far = Math.hypot(hand.right, hand.ahead); const pace = hand.run ? RUN * (walker.claps ? 1.2 : 1) : walker.claps ? WALK * 1.7 : WALK; const free = there && t - struck > 0.45 ? pace : 0; const sees = Math.atan2(sight[0] - walker.x, sight[2] - walker.z); const rests = far < 0.05 && !walker.air; const face = eyes.view === 'eyes' ? eyes.yaw : rests && (walker.rest > 1.6 || t - landed < 4) ? sees : undefined;
    const want = { x: (s * hand.ahead - c * hand.right) * free, z: (c * hand.ahead + s * hand.right) * free, leap: there && hand.leap, held: hand.held, ...(rests && face !== undefined ? { face } : {}) };
    if (next !== null && figures[next] && !walker.air && t - spin > 1 && there) { want.leap = true; spin = t; } const before_ = walker.acts; const clapped = walker.claps; const fast = walker.speed; walker.step(dt, want); if (next !== null && walker.air && t - spin > 0.2) swap(); const turn = t - spin < 0.62 && t - spin > 0.09 ? TAU * curve('io', (t - spin - 0.09) / 0.53) : 0; if (before_ && !walker.acts && (far > 0.05 || hand.leap)) signs.hush(t);
    // A wall does not give way. Whoever runs into it is thrown back, and the knock goes over its cubes.
    const hit = there ? town.hit(walker.x, walker.z, walker.y, ROOM) : null; if (hit) { const into = -(Math.sin(walker.yaw) * hit.from[0] + Math.cos(walker.yaw) * hit.from[1]); walker.x = hit.x; walker.z = hit.z; for (let k = 0; k < 3; k++) { const more = town.hit(walker.x, walker.z, walker.y, ROOM); if (!more) break; walker.x = more.x; walker.z = more.z; } /* In a corner more than one wall has something to say. */ if (into > 0.45 && fast > WALK * 0.7 && t - struck > 1) { const hard = clamp((fast * into) / RUN, 0.35, 1.2); struck = t; towers.knock(hit.wall, hit.u, walker.y + 26, t, hard); walker.bump(hit.from[0], hit.from[1], hard); if (!still) { eyes.jolt(0.7 * hard); signs.burst(t, walker.x - hit.from[0] * 9, walker.y + 30, walker.z - hit.from[1] * 9, 8, 30, 0.5, 0.8); } meadow.landed(t + 0.1, walker.x, walker.z, 0.35 * hard); } else if (into > 0.2) walker.speed *= 1 - 0.8 * into * ease(14, dt); }
    // What they feel like, and what comes up beside them for it. Every place has a look of its own.
    const night = still ? 0 : sky.night(t); dark += (night - dark) * ease(3, dt); const wall = town.round(walker.x, walker.z, 0).find((one) => Math.hypot(one.x - (walker as Walker).x, one.z - (walker as Walker).z) < one.wide + 150) ?? null; const close = meadow.close(walker.x, walker.z); const up_ = there && eyes.pitch > 0.42 && walker.rest > 0.5;
    if (greets && t > greets) { greets = 0; walker.do(walker.air ? 'find' : 'hello'); } const scene = { t, rest: walker.rest, close, along: meadow.along, falls: sky.falls(t) !== null, night: dark, sky: up_, wall: wall?.name ?? null, glad: wall !== null && towers.glad(wall, t), ran: walker.ran, alone: eyes.view === 'eyes' }; if (walker.acts === 'gaze' && eyes.pitch < 0.3) { walker.stop(); mood.reset(); } if (there && !still && (!walker.acts || (up_ && walker.acts !== 'gaze' && walker.acts !== 'bump')) && t - landed > 4.2) { const feels = mood.step(scene); if (feels && !(up_ && feels !== 'gaze')) walker.do(feels); } if (walker.speed > 6 || walker.air) mood.reset();
    walker.feel = mood.look(scene, away(walker.x, walker.z) < 3 ? 1 : 0); if (!walker.acts) { const nearest = falls ? [falls.x, falls.z, 60] as const : meadow.nearest(walker.x, walker.z); if (nearest && nearest[2] < 70) { const a = around(Math.atan2(nearest[0] - walker.x, nearest[1] - walker.z) - walker.yaw); walker.looks = Math.abs(a) < 1.5 ? [clamp(a / 0.8, -1, 1) * 0.8, -0.35] : [0, 0]; } else walker.looks = [0, 0]; } else walker.looks = [0, 0];
    for (const kind of walker.says) signs.pop(kind, t); if (walker.acts === 'dance' && t > danced) { danced = t + 0.92; meadow.landed(t, walker.x, walker.z, 0.5); ground.cubes.wave(walker.x, walker.z, t, 4.4); }
    for (const one of walker.steps) { ground.cubes.step(one.x, one.z, t, 0.62 + 0.38 * smooth(WALK, RUN, walker.speed)); if (walker.speed > WALK * 1.6 && !walker.landed) { ground.cubes.wave(one.x, one.z, t, 1.6); if (!still) signs.burst(t, one.x, 1.5, one.z, 2, 11, 1, 0.55); } } if (walker.claps > clapped && !still) signs.burst(t, walker.x, walker.y + 8, walker.z, 9, 26, -0.4, 0.8);
    if (walker.landed) {
      const hard = walker.landed; const first = landed < 0; if (first) { landed = t; from = [walker.x, walker.z]; root.dataset.state = 'there'; keys.shown = true; meadow.begin(t, walker.x, walker.z, eyes.yaw); greets = still ? 0 : t + 1.75; if (!still) walker.do('surprise'); } else if (walker.fell > 120 && hard > 1.2 && !still) walker.do('dizzy');
      ground.cubes.wave(walker.x, walker.z, t, first ? 13 : 3.6 + 5.4 * Math.min(1.4, hard)); if (!still) { stir.wave(walker.x, walker.z, t, Math.min(1.5, first ? 1.3 : hard * 0.8)); sky.wave(t, first ? 1 : Math.min(1, hard)); eyes.jolt(first ? 1.4 : Math.max(0, hard - 0.5) * 1.2); if (first || hard > 0.6) signs.burst(t, walker.x, 1.5, walker.z, Math.round(10 * hard), 40, 0.7, 0.9); } if (!first) meadow.landed(t, walker.x, walker.z, Math.min(1.3, hard));
    }
    // Now and then one of those that fall comes down to the ground, and flowers come up where it was.
    if (there && !still && !falls && t - landed > nextFall && dark < 0.1 && !walker.air) { const a = eyes.yaw + (luck() < 0.5 ? 1 : -1) * (0.16 + 0.26 * luck()); const r = 84 + 46 * luck(); const [fx, fz] = [walker.x + Math.sin(a) * r, walker.z + Math.cos(a) * r]; if (town.taken(fx, fz)) nextFall += 2; else { const side = luck() < 0.5 ? 1 : -1; falls = { t: sky.land(t, fx, fz, [(s * 0.62 - c * side * 0.75) * 420, 330, (c * 0.62 + s * side * 0.75) * 420]), x: fx, z: fz }; } }
    if (falls && t >= falls.t) { const { x: fx, z: fz } = falls; const near = clamp(1 - Math.hypot(fx - walker.x, fz - walker.z) / 260); ground.cubes.wave(fx, fz, t, 12); stir.wave(fx, fz, t, 1.2); sky.wave(t, 0.8); meadow.landed(t, fx, fz, 1.1); meadow.sprout(t, fx, fz, narrow ? 5 : 7); signs.burst(t, fx, 3, fz, 18, 62, 1.1, 1.3); eyes.jolt(1.3 * near); if (!walker.acts && walker.speed < 6 && !walker.air) walker.do('surprise'); falls = null; nextFall = t - landed + 38 + 34 * luck(); }
    if (there && walker.speed > 6) went += dt; if (went > 1.6) keys.shown = false; const held = touch ? new Set([...(far > 0.05 ? ['walk'] : []), ...(hand.held || hand.leap ? ['leap'] : [])]) : hands.held; keys.step(dt, held, !menu.open, (a, b) => ground.cubes.bloom(a, b, t, { hold: 0.4, over: true })); eyes.reads = keys.shown && !menu.open; stir.step(t);
    // Whoever stands still has the floor in flower round them, further and further.
    const wide = still ? 40 : walker.rest > 0.25 ? (keys.up > 0.1 ? (touch ? 38 : 44) : 68) : 0; bloomed += clamp(wide - bloomed, -90 * dt, (14 + 20 * smooth(0, 1.6, walker.rest)) * dt);
    // Everything comes up round the place where they landed, one ring after another.
    const since = landed < 0 ? -1 : t - landed; const grown = landed < 0 ? 0 : still || since > 3.4 ? 1e5 : 16 + 150 * since + 78 * since * since;
    const watch = eyes.step(dt, t, walker, aspect, !there && t < LOWER, still, landed < 0, (a, b) => town.free(a, b)); watch.pixel = (2 * Math.tan(watch.fov / 2)) / canvas.height; const { view, eye } = watch; sight = eye; const flies = smooth(24, 170, walker.y); const looksUp = smooth(0.34, 0.6, eyes.pitch);
    if (there) meadow.step(t, dt, { x: walker.x, z: walker.z, y: walker.y, eye: 37, seen: eyes.own > 0.5 || eyes.pitch > 0.45 ? null : Math.atan2(eye[0] - walker.x, eye[2] - walker.z), far: Math.hypot(eye[0] - walker.x, eye[2] - walker.z), ahead: eyes.yaw, sky: looksUp, eyeAt: eyes.own > 0.5 ? [walker.x, walker.z] : [eye[0], eye[2]], speed: walker.speed, way: [Math.sin(walker.yaw) * walker.speed, Math.cos(walker.yaw) * walker.speed], rest: walker.rest, night: dark });

    const { floor, kinds } = tone; const heaven = tone.sky; const come = still ? 1 : clamp((t - 0.05) / 1.7); const dusk = 1 - dark; const lights: Light = { at: [walker.x, walker.z], round: mix(mix(240, 150, dark), 700, flies), far: mix(mix(0.86, 0.40, tone.dark) * mix(1, 0.52, dark), 0.9, flies * 0.7 * dusk), moon: MOON, air: heaven.air, under: amid(heaven.air, heaven.under, 0.15 + 0.85 * dusk), away: heaven.away, reach: mix(REACH, 1100, flies), glitter: mix(0.42, 0.85, tone.dark) * dusk };
    const air: Air = { light: [...over([...main(tone.hue).slice(0, 3), 0.24] as RGBA, hex('#fbfcfa')).slice(0, 3), 0.95], shade: mix(0.97, 0.93, tone.dark) * mix(1, mix(0.95, 0.8, tone.dark), dark), fog: [heaven.air[0], heaven.air[1], heaven.air[2], 1], far: 1500, rim: [heaven.glow[0], heaven.glow[1], heaven.glow[2], mix(0.12, 0.62, tone.dark) * mix(1, 0.4, dark)] }; const one = figures[who] as Figure; const now = moment(walker, walker.root(turn)); const own = eyes.own > 0.9 || Math.hypot(eye[0] - walker.x, eye[1] - walker.y - 30, eye[2] - walker.z) < 17;
    if (taken !== tone) { taken = tone; ground.kinds = tone.kinds; bed.tint(tone.tints); bed.picture(); } bed.self = mix(0.62, 0.95, dark);
    // The shadow: the figure as the light sees it, laid on the floor.
    const size = 92; const [cx, cz] = [walker.x + SLANT[0] * 26, walker.z + SLANT[1] * 26]; ground.castAt = [cx, cz, size * (1 + walker.y / 160), Math.exp(-walker.y / 75) * mix(1, 0.4, dark)]; const cast: M44 = new Float32Array([2 / size, 0, 0, 0, (SLANT[0] * 2) / size, (SLANT[1] * 2) / size, -0.004, 0, 0, 2 / size, 0, 0, (-(cx + SLANT[0] * walker.y) * 2) / size, (-(cz + SLANT[1] * walker.y) * 2) / size, 0, 1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ground.cast.frame); gl.viewport(0, 0, ground.cast.width, ground.cast.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); if (walker.y < 200 && (there || came)) { one.paint(cast, eye, now, air, 0, { cast: true }); ground.soften(); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); meadow.reach = mix(wide_, wide_ * 1.7, flies); /* Once all is there, the gardens come up where one comes near them. */ const rim = since > 3.4 && !still; const [round, height] = rim ? [[walker.x, walker.z] as [number, number], meadow.reach] : [from, grown];
    // Whoever is in sight.
    const across = Math.hypot(watch.across[0], watch.across[1], watch.across[2]); const upward = Math.hypot(watch.upward[0], watch.upward[1], watch.upward[2]); const sees_ = (x: number, y: number, z: number, r: number) => { const v = [x - eye[0], y - eye[1], z - eye[2]]; const d = v[0] * watch.ahead[0] + v[1] * watch.ahead[1] + v[2] * watch.ahead[2]; if (d < -r) return false; const side = (v[0] * watch.across[0] + v[1] * watch.across[1] + v[2] * watch.across[2]) / across; const up = (v[0] * watch.upward[0] + v[1] * watch.upward[1] + v[2] * watch.upward[2]) / upward; return Math.abs(side) < Math.max(0, d) * across + r * 1.5 && Math.abs(up) < Math.max(0, d) * upward + r * 1.5; };
    const beds = there ? meadow.round(walker.x, walker.z).filter((b) => sees_(b.x, 6, b.z, TIP * CELL)) : []; const walls = town.round(walker.x, walker.z, 3000).filter((w) => sees_(w.x, (w.rows * w.size) / 2, w.z, w.wide * 1.2)); const on = there ? clamp(1 - walker.y / 26) : 0;
    towers.paint(view, eye, t, lights, walls, kinds, floor.ground, { x: walker.x, y: walker.y, z: walker.z, on: 1 }, dusk, still, landed < 0 ? 0 : still ? 1 : clamp((since - 0.5) / 2.2));
    ground.paint(view, eye, t, lights, floor, before.floor, ring, from, grown, { x: walker.x, z: walker.z, ring: bloomed, on }, dusk); point(watch, still); sky.paint(watch, t, heaven, lights, { come, glow: 1 + (landed >= 0 ? 0.35 * Math.exp(-since * 2.2) : 0), still, before: before.sky, turn: wave || t - turned > 0.8 ? 9 : 3.6 * curve('s', (t - turned) / 0.8), at: [walker.x, walker.z], hue: tone.hue, kinds, ground: floor.ground, many: narrow ? 110 : 190, screen: [canvas.width, canvas.height], halos: walls.map((w) => { const [dx, dy, dz] = [w.x - eye[0], (w.rows * w.size) / 2 - eye[1], w.z - eye[2]]; const l = Math.hypot(dx, dy, dz); return [[dx / l, dy / l, dz / l], (w.wide * 1.35) / l, (w.rows * w.size * 1.25) / l, (w.name === 'bud' ? 0.30 : 0.42) * smooth(180, 900, l) * tone.dark] as const; }) });
    ground.write(view, keys.list, keys.list.length, tone.ink); bed.begin(); meadow.give(bed, t, still, floor.shade, floor.shine, sees_); const pool = floor.glows[1]; spots.set([walker.x, 0.03, walker.z, 58, pool[0], pool[1], pool[2], pool[3] * 0.5 * Math.exp(-walker.y / 60)]); if (there || came) ground.spot(view, spots, 1); ground.spot(view, bed.spots, bed.spotCount); walker.feet.forEach((f, i) => { const k = clamp(1 - (walker as Walker).y / 14 - f.y / 9); const at = put(now.root, f.at); spots.set([at[0], 0.04, at[2], 5.4, floor.shade[0], floor.shade[1], floor.shade[2], floor.shade[3] * 0.9 * k], i * 8); }); ground.spot(view, spots, 2);
    const right: V3 = [watch.across[0] / across, watch.across[1] / across, watch.across[2] / across]; const up: V3 = [watch.upward[0] / upward, watch.upward[1] / upward, watch.upward[2] / upward]; bed.shine(view, eye, right, up); if (there || came) one.paint(view, eye, now, air, watch.pixel, { bare: own }); if (there) bed.stand(view, eye, lights, stir, round, height, t, still, beds, [walker.x, walker.z]); bed.paint(view, eye, lights);
    sky.comes(watch, t, heaven); signs.drift(view, right, up, t, dt, walker.x, walker.z, heaven.small, heaven.shines, still, there ? smooth(1.2, 3, since) * (0.75 + 0.5 * dark) : 0); if (eyes.own < 0.5) signs.paint(view, right, up, t, put(now.root, put(walker.bones.subarray(0, 12), [0, walker.build.book.y[1], 0])), WHO[who].wide, ROWS[kindOf(tone.floor.ground)], 1); sky.close(heaven, (0.10 + 0.34 * looksUp) * (there ? 1 : 0) + 0.26 * dark, dark);
    if (menu.open) idle.forEach((other, i) => other?.step(dt, { x: 0, z: i === (next ?? who) && !still ? WALK : 0 })); people(density);
    if (t > bright) { bright = t + 0.16; read(watch); Object.assign(root.dataset, { at: `${walker.x.toFixed(1)} ${walker.z.toFixed(1)}`, gait: walker.air ? 'air' : walker.speed < 2 ? 'stands' : walker.speed < WALK * 1.4 ? 'walks' : 'runs', beds: `${beds.length}`, flowers: `${meadow.size}`, along: `${meadow.along}`, act: walker.acts ?? '', face: walker.face.now, high: `${Math.round(walker.y)}`, up: `${Math.round(eyes.pitch / RAD)}`, night: dark.toFixed(1) }); }
  }
  /** Where the eye was a moment ago. */
  let sight: V3 = [0, 39, -146];
  /** The mouse opens the cube it is on, as it does on every page, and in the sky the stars there come nearer. */
  function point(watch: { across: V3; upward: V3; ahead: V3; eye: V3 }, still: boolean) {
    if (!peek || still || !stage) return; const [u, v] = [(peek[0] / innerWidth) * 2 - 1, 1 - (peek[1] / innerHeight) * 2]; const d = [0, 1, 2].map((i) => watch.ahead[i] + watch.across[i] * u + watch.upward[i] * v) as unknown as V3;
    if (d[1] > 0) { stage.sky.touch(d); return; } stage.sky.touch(null); const k = -watch.eye[1] / d[1]; const [c, r] = [Math.floor((watch.eye[0] + d[0] * k) / CELL), Math.floor((watch.eye[2] + d[2] * k) / CELL)]; const name = `${c} ${r}`; if (name === pointed || k * Math.hypot(d[0], d[2]) > 380) return; pointed = name; stage.ground.cubes.bloom(c, r, t, { hold: 0.1 });
  }

  /** Something this place is made of did not come. */
  const lost = (why: unknown) => { console.error(why); cancelAnimationFrame(frame); stage = null; say('This place could not be loaded.', 'Try again'); };
  const image = async (url: string) => { const one = new Image(); one.src = url; await one.decode(); return one; };
  async function open() {
    const [images] = await Promise.all([art ?? Promise.all([petalsUrl, linesUrl, petalUrl, smallUrl, signsUrl, starUrl, stonesUrl, paintedUrl, valleyUrl, meteorUrl, eyesUrl, shadeUrl].map(image)).then((all_) => { fill(2); return all_; }), document.fonts.load('56px Budlum').catch(() => [])]); art = images; stage = build(images); figures.length = 0; taken = null; const own = stage; fill(3); const figure = await fetchOne(who); if (!figure || own !== stage) return; void figure.sharpen(); if (next !== null) void fetchOne(next).catch(() => { next = null; wish = who; tell(); }); if (menu.open) void Promise.all(WHO.map((_, i) => fetchOne(i))).catch(() => undefined); meadow ??= new Meadow(stage.ground.cubes, stir, wide_, (x, z) => town.taken(x, z), narrow ? 84 : 104, narrow ? 60 : 104, narrow ? 14 : 22); meadow.lie(stage.ground.cubes, t);
    const first = !walker; if (!walker) { walker = new Walker(figure.head, MANNERS[WHO[who].key], 3, FACES[WHO[who].key]); walker.place(0, 0, Math.PI); eyes.settle(walker, innerWidth / innerHeight); if (!calm.matches) eyes.arrive(); else t = FALL; } tell(); fill(4); if (first && !calm.matches) await new Promise((done) => { setTimeout(done, 420); }); if (own !== stage) return;
    root.classList.add('is-there'); root.removeAttribute('aria-busy'); setTimeout(() => waits.remove(), 700); root.dataset.state ??= 'comes'; const meta = document.querySelector('meta[name="theme-color"]'); meta?.setAttribute('content', css(tone.floor.ground)); last = 0; cancelAnimationFrame(frame); frame = requestAnimationFrame(step);
  }
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); cancelAnimationFrame(frame); stage = null; }); canvas.addEventListener('webglcontextrestored', () => { void open().catch(lost); }); document.addEventListener('visibilitychange', () => { cancelAnimationFrame(frame); last = 0; if (!document.hidden && stage) frame = requestAnimationFrame(step); });
  void open().catch(lost);
}
