/**
 * A floor of small cubes without an end, a sky of sparkles over it, and one of
 * the four who walks there. There is nothing to win and nowhere to arrive, and
 * nothing is kept: when the tab is closed it is over.
 */
import './soon.css';
import stonesUrl from './stones.webp?url';
import stoneUrl from './land/stone.webp?url'; import soilUrl from './land/soil.webp?url'; import grassUrl from './land/grass.webp?url'; import smallUrl from './land/small.webp?url';
import luboShape from './figures/lubo.gz?url'; import luboSmall from './figures/lubo-small.webp?url'; import luboBig from './figures/lubo.webp?url';
import bordoShape from './figures/bordo.gz?url'; import bordoSmall from './figures/bordo-small.webp?url'; import bordoBig from './figures/bordo.webp?url';
import greenShape from './figures/green.gz?url'; import greenSmall from './figures/green-small.webp?url'; import greenBig from './figures/green.webp?url';
import whiteShape from './figures/white.gz?url'; import whiteSmall from './figures/white-small.webp?url'; import whiteBig from './figures/white.webp?url';
import { Eyes } from './eyes.ts';
import { Easels, Figure, type Air, type Moment } from './figure.ts';
import { CELL, dust, Ground } from './floor.ts';
import { Flowerbed, tintsOf } from './flowers.ts';
import { MANNERS, RUN, WALK, Walker } from './gait.ts';
import { Hands } from './hands.ts';
import { Island } from './island.ts';
import { Keys } from './keys.ts';
import { css, FIRST, floorOf, following, hex, hsl, main, over, skyOf, type Floor, type Ground as Kind, type Look, type RGBA, type Sky as Colours } from './look.ts';
import { all, clamp, flat, joined, mix, moved, put, RAD, scaled, seen, smooth, TAU, turnY, type M44, type V3 } from './math.ts';
import { Meadow } from './meadow.ts';
import { light, Menu, pad, thinks } from './menu.ts';
import { SIGNS } from './shapes.ts';
import { Sky } from './sky.ts';
import { curve } from './time.ts';

const WHO = [
  { key: 'lubo', label: 'Lubo', url: { shape: luboShape, small: luboSmall, big: luboBig } }, { key: 'bordo', label: 'Burgundy', url: { shape: bordoShape, small: bordoSmall, big: bordoBig } },
  { key: 'green', label: 'Green', url: { shape: greenShape, small: greenSmall, big: greenBig } }, { key: 'white', label: 'White', url: { shape: whiteShape, small: whiteSmall, big: whiteBig } },
] as const;
/** Where the light comes from: a shadow lies on the other side, so much further for everything that is higher. */
const SLANT = [-0.38, -0.52] as const; const AIR = 900;
/** The head of a flower, its leaves and its foot: how high each is, and how wide. */
const PARTS = [[205, 135], [65, 100], [15, 25]] as const;

/** Everything of a look, as numbers. */
type Tone = { floor: Floor; sky: Colours; tints: readonly number[]; hue: number };
const toneOf = ({ floor, sky, hue }: Look): Tone => ({ floor: floorOf(floor, hue), sky: skyOf(sky, hue), tints: tintsOf(floor, hue), hue });
/** Between two of the same kind, whatever they are made of. */
function amid<T>(a: T, b: T, t: number): T { if (typeof a === 'number') return mix(a, b as number, t) as T; if (Array.isArray(a)) return a.map((v, i) => amid(v, (b as unknown[])[i], t)) as T; return Object.fromEntries(Object.entries(a as object).map(([k, v]) => [k, amid(v, (b as Record<string, unknown>)[k], t)])) as T; }
/** How light a colour is to the eye, and which of the three grounds it is nearest to. */
const kindOf = ([r, g, b]: readonly number[]): Kind => { const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; return l < 0.42 ? 'dark' : l > 0.76 ? 'light' : 'colored'; };

const root = document.getElementById('soon') as HTMLElement; const calm = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.createElement('canvas'); canvas.className = 'world'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'A floor of small cubes with flowers on it, under a sky of sparkles. Walk with W A S D or the arrow keys, run with Shift, jump with Space, drag to look around and up.');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
/** What is said where there is no world to be seen, under a sparkle, and what can be done about it. */
function say(what: string, again?: string) {
  root.dataset.state = 'missing'; root.removeAttribute('aria-busy'); const sign = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sign.setAttribute('viewBox', '0 0 100 100'); sign.setAttribute('aria-hidden', 'true'); const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', SIGNS.sparkle.body[0]); sign.append(path); const text = document.createElement('p'); text.textContent = what; const box = document.createElement('div'); box.className = 'missing'; box.setAttribute('role', 'alert'); box.append(sign, text);
  if (again) { const button = document.createElement('button'); button.type = 'button'; button.textContent = again; button.addEventListener('click', () => location.reload()); box.append(button); } root.replaceChildren(box);
}
if (gl) begin(gl); else say('This place needs WebGL 2, and this browser does not have it.');

function begin(gl: WebGL2RenderingContext) {
  /* What was chosen, and what moves. All of it is here and nowhere else. */
  let look: Look = { ...FIRST }; let who = 0; let wish = 0; let before = toneOf(look); let goal = before; let tone = before; let turned = -9; let wave = false; let ring: [number, number, number] = [0, 0, 1e6]; let t = 0; let last = 0; let frame = 0; let sharp = 1; let slow = 0; let asked = 0; let bright = 0;
  const eyes = new Eyes(); let walker: Walker | null = null; let spin = -9; let next: number | null = null; let start = 0; let landed = false; let went = 0; let peek: [number, number] | null = null; const figures: (Figure | undefined)[] = []; const idle: (Walker | undefined)[] = []; let menuAt = -9;

  const { pad: petals, knob } = pad(); petals.dataset.on = 'dark'; const menu = new Menu(WHO, { who: (i) => choose(i), view: (view) => { if (walker) eyes.go(view, walker); tell(); }, floor: () => change({ floor: following(look.floor) }, true), sky: () => { change({ sky: following(look.sky) }, false); if (!calm.matches) stage?.sky.wave(t, 1); }, hue: (hue) => change({ hue }, false), open: (open) => { menuAt = t; petals.classList.toggle('is-away', open && innerWidth < 700); if (open) void Promise.all(WHO.map((_, i) => fetchOne(i))).catch(() => undefined); } });
  const { waits, think } = thinks(); root.setAttribute('aria-busy', 'true'); root.replaceChildren(canvas, light(), waits, petals, menu.root); if (!calm.matches) think(); menu.over.forEach((one) => { one.dataset.on = 'dark'; }); (root.querySelector('.light') as SVGElement).dataset.on = 'dark'; const hands = new Hands(canvas, petals, knob); addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') peek = [event.clientX, event.clientY]; });
  const tell = () => { menu.tell(next ?? who, eyes.view, look); Object.assign(root.dataset, { who: WHO[next ?? who].key, view: eyes.view, floor: look.floor, sky: look.sky, hue: `${look.hue}` }); };

  /* The world, as the graphics card has it. It is made again if the card forgets it. */
  let stage: ReturnType<typeof build> | null = null; let stones: HTMLImageElement | null = null; let land: HTMLImageElement[] | null = null; let island: Island | null = null; let pointed = '';
  function build(stones: HTMLImageElement) { const grain = dust(gl); const ground = new Ground(gl, grain); return { easels: new Easels(gl), ground, sky: new Sky(gl, grain, stones), bed: new Flowerbed(gl, grain), keys: new Keys(gl, 0, 0) }; }
  const narrow = Math.min(innerWidth, innerHeight) < 600; let meadow: Meadow | null = null;
  async function fetchOne(i: number): Promise<Figure | undefined> { const own = stage; if (figures[i] || !own) return figures[i]; const made = await Figure.load(own.easels, WHO[i].url); if (own !== stage) return undefined; /* The card forgot everything meanwhile. */ figures[i] ??= made; idle[i] ??= new Walker(made.head, MANNERS[WHO[i].key], 11 + i * 7); return figures[i]; }

  /** Whoever was asked for last comes, however long the others take. */
  function choose(i: number) { if (i === wish) return; wish = i; if (i === who) { next = null; tell(); return; } void fetchOne(i).then((one) => { if (wish !== i) return; if (!one || !walker) { wish = next ?? who; return; } next = i; tell(); void one.sharpen(); }, () => { if (wish === i) wish = next ?? who; }); }
  /** Somebody jumps, and while they turn in the air they become another. */
  function swap() { if (next === null || !walker || !figures[next]) return; const was = walker; const made = new Walker((figures[next] as Figure).head, MANNERS[WHO[next].key], 3 + next); made.follow(was); walker = made; who = next; next = null; }
  function change(more: Partial<Look>, over_: boolean) { look = { ...look, ...more }; before = { ...tone, floor: over_ && t - turned < 1.2 && wave ? goal.floor : tone.floor }; goal = toneOf(look); turned = t; wave = over_; if (walker) ring = [walker.x, walker.z, 0]; if (more.hue !== undefined) document.documentElement.style.setProperty('--hue', `${look.hue}`); tell(); }
  /** The colours as they are now. A floor turns over cube by cube, everything else goes over evenly. */
  function mixTone() { const u = clamp((t - turned) / (wave ? 1.15 : 0.45)); if (u >= 1) { tone = goal; before = goal; ring = [0, 0, 1e6]; return; } const k = curve('s', wave ? clamp(u * 1.5) : u); const all_ = amid(before, goal, k); tone = wave ? { ...all_, floor: goal.floor, hue: goal.hue } : all_; ring = wave ? [ring[0], ring[1], 4 + 1500 * u * u * u + 160 * u] : [0, 0, 1e6]; }

  /* What is where, for one picture. */
  function resize() { const most = Math.min(devicePixelRatio || 1, 2) * sharp; const [w, h] = [Math.max(1, Math.round(innerWidth * most)), Math.max(1, Math.round(innerHeight * most))]; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }
  const moment = (one: Walker, turn = 0, rootAt = all(moved(one.x, one.y, one.z), turnY(one.yaw + turn))): Moment => ({ bones: one.bones, root: rootAt, front: one.front.x, back: one.back.x, bow: one.back.v * 0.02, press: one.press.x, hair: [one.hair[0].x, one.hair[1].x, one.hair[2].x], blink: one.blink });
  /** The four in the corner, each in a place of its own over the world. */
  function people(density: number) {
    if (!menu.open && t - menuAt > 0.3) return; gl.enable(gl.SCISSOR_TEST);
    menu.people.forEach((button, i) => {
      const figure = figures[i]; const one = idle[i]; if (!figure || !one) return; const box = button.getBoundingClientRect(); const come = menu.open ? curve('b', clamp((t - menuAt - 0.05 * i) / 0.42)) : 1 - curve('io', clamp((t - menuAt) / 0.22)); if (come <= 0.01) return; const chosen = i === (next ?? who); const size = come * (chosen ? 1 : 0.88);
      const [x, y, w, h] = [Math.round(box.left * density), Math.round((innerHeight - box.bottom) * density), Math.round(box.width * density), Math.round(box.height * density)]; const room = Math.round(w * 0.14); gl.viewport(x - room, y, w + room * 2, h); gl.scissor(x - room, y, w + room * 2, h); gl.clear(gl.DEPTH_BUFFER_BIT);
      const half = 31; const aspect = (w + room * 2) / h; const view = joined(flat(half, aspect, 1, 300), seen([0, half - 2.5, 150], [1, 0, 0], [0, 1, 0], [0, 0, 1])); const aside = peek && !calm.matches ? clamp((peek[0] - box.left - box.width / 2) / 420, -1, 1) * 0.55 : 0; const pose = moment(one, 0, all(moved(0, (come - 1) * 26, 0), turnY((chosen ? 0.42 : 0.2) + aside), scaled(size, size, size))); pose.front = one.front.x; figure.paint(view, [0, half, 150], pose, { light: [1, 1, 1, 1], fog: [0, 0, 0, 0], far: 1e6 }, (half * 2) / h / 150, { there: 1 });
    }); gl.disable(gl.SCISSOR_TEST);
  }
  /** What is written over the world takes the colour that can be read there. */
  function read(watch: { across: V3; upward: V3; ahead: V3; eye: V3 }) {
    const behind = (x: number, y: number): RGBA => { const [u, v] = [(x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2]; const d = [0, 1, 2].map((i) => watch.ahead[i] + watch.across[i] * u + watch.upward[i] * v); const l = Math.hypot(d[0], d[1], d[2]); const up = d[1] / l; const { steps, at } = tone.sky; if (up < -0.002) { const far = watch.eye[1] / -up; const k = 1 - Math.exp(-((far / AIR) ** 1.7)); return over([...amid(steps[0], steps[1], smooth(at[0], at[1], 0)).slice(0, 3), k] as RGBA, tone.floor.ground); } const e = Math.asin(clamp(up)) / (Math.PI / 2); return amid(amid(amid(steps[0], steps[1], smooth(at[0], at[1], e)), steps[2], smooth(at[1] * 0.6, at[2], e)), steps[3], smooth(at[2] * 0.8, 1, e)); };
    for (const one of [...menu.over, petals]) { const box = one.getBoundingClientRect(); if (!box.width) continue; const now = kindOf(behind(box.left + box.width / 2, box.top + box.height / 2)); if (one.dataset.on !== now) one.dataset.on = now; } const lit = root.querySelector('.light') as SVGElement; const main_ = menu.over[0].dataset.on as Kind; if (lit.dataset.on !== main_) lit.dataset.on = main_;
  }
  /** Whoever would stand before something that is to be read: the keys on the floor, and whatever of the corner can be seen. */
  let sight: ReturnType<Eyes['step']> | null = null; let boxes: readonly DOMRect[] = []; let boxed = -1;
  function covers(x: number, z: number, s = 0.08): boolean {
    if (stage?.keys.shown && stage.keys.covers(x, z, s)) return true; if (!sight) return false; if (t > boxed) { boxed = t + 0.25; boxes = menu.signs().map((one) => one.getBoundingClientRect()); } const { view: v, fov } = sight; const one = innerHeight / 2 / Math.tan(fov / 2);
    return PARTS.some(([high, wide]) => { const y = high * s; const d = v[3] * x + v[7] * y + v[11] * z + v[15]; if (d < 5) return false; const [px, py] = [((v[0] * x + v[4] * y + v[8] * z + v[12]) / d + 1) * innerWidth / 2, (1 - (v[1] * x + v[5] * y + v[9] * z + v[13]) / d) * innerHeight / 2]; const r = (wide * s * one) / d; return boxes.some((box) => Math.hypot(Math.max(box.left - px, 0, px - box.right), Math.max(box.top - py, 0, py - box.bottom)) < r); });
  }
  const spots = new Float32Array(32);

  function step(now: number) {
    frame = requestAnimationFrame(step); const since = last ? (now - last) / 1000 : 0.016; last = now; tick(Math.min(since, 0.05)); watchTime(since);
  }
  /** Where pictures take too long they become a little less sharp. */
  function watchTime(since: number) { if (t < 3 || since > 0.4) return; slow = mix(slow, since, 0.04); if (slow > 0.024 && sharp > 0.55 && t > asked) { sharp *= 0.86; asked = t + 1.6; slow = 0.016; } }

  function tick(dt: number) {
    if (!stage || !walker || !meadow || !figures[who]) return; t += dt; const { ground, sky, bed, keys } = stage; resize(); const density = canvas.width / innerWidth; const aspect = canvas.width / canvas.height; const still = calm.matches; meadow.calm = still; const hand = hands.read(); mixTone();
    // Somebody comes: first there is only the sky, and a key falls through it.
    const coming = !landed; if (hand.side || hand.up) eyes.look(hand.side, hand.up); if (hand.near !== 1) eyes.zoom(hand.near); if (coming && t > start && !walker.air) walker.drop(still ? 0 : 260);
    const [s, c] = [Math.sin(eyes.yaw), Math.cos(eyes.yaw)]; const far = Math.hypot(hand.right, hand.ahead); const pace = hand.run ? RUN : WALK; const free = landed ? pace : 0; const want = { x: (s * hand.ahead - c * hand.right) * free, z: (c * hand.ahead + s * hand.right) * free, leap: landed && hand.leap, held: hand.held, ...(eyes.view === 'eyes' && far < 0.05 ? { face: eyes.yaw } : {}) };
    if (next !== null && figures[next] && !walker.air && t - spin > 1 && landed) { want.leap = true; spin = t; } walker.step(dt, want); if (next !== null && walker.air && t - spin > 0.2) swap(); const turn = t - spin < 0.62 && t - spin > 0.09 ? TAU * curve('io', (t - spin - 0.09) / 0.53) : 0;
    for (const one of walker.steps) ground.cubes.step(one.x, one.z, t, 0.62 + 0.38 * smooth(WALK, RUN, walker.speed));
    if (walker.landed) { const hard = clamp(walker.landed); ground.cubes.wave(walker.x, walker.z, t, landed ? 3.4 + 4.6 * hard : 13); if (!still) sky.wave(t, landed ? hard : 1); island?.landed(t, hard); if (landed) meadow.landed(t, walker.x, walker.z, hard); else { landed = true; root.dataset.state = 'there'; island?.begin(t, still); keys.shown = matchMedia('(any-pointer: fine)').matches; meadow.begin(t, walker.x, walker.z, still ? t - 9 : t, [walker.x - Math.sin(eyes.yaw) * 90, walker.z - Math.cos(eyes.yaw) * 90]); } }
    if (landed && walker.speed > 6) went += dt; if (went > 1.6) keys.shown = false; keys.step(dt, hands.held);
    const watch = eyes.step(dt, walker, aspect); watch.pixel = (2 * Math.tan(watch.fov / 2)) / canvas.height; const { view, eye } = watch; sight = watch;
    if (landed) meadow.step(t, dt, { x: walker.x, z: walker.z, y: walker.y, eye: 37, room: eyes.view === 'eyes' ? 16 : 0, seen: eyes.own > 0.5 || eyes.pitch > 0.45 ? null : Math.atan2(eye[0] - walker.x, eye[2] - walker.z), far: Math.hypot(eye[0] - walker.x, eye[2] - walker.z), ahead: eyes.yaw, ...(eyes.own > 0.5 ? {} : { eyeAt: [eye[0], eye[2]] as const }), speed: walker.speed, way: [Math.sin(walker.yaw) * walker.speed, Math.cos(walker.yaw) * walker.speed], rest: walker.rest });

    const { floor } = tone; const horizon = amid(tone.sky.steps[0], tone.sky.steps[1], smooth(tone.sky.at[0], tone.sky.at[1], 0)); const air: Air = { light: [...over([...main(tone.hue).slice(0, 3), 0.24] as RGBA, hex('#fbfcfa')).slice(0, 3), 0.97], fog: [horizon[0], horizon[1], horizon[2], 1], far: AIR }; const one = figures[who] as Figure; const now = moment(walker, turn); const own = eyes.own > 0.9 || Math.hypot(eye[0] - walker.x, eye[2] - walker.z) < 17;
    // The shadow: the figure as the light sees it, laid on the floor.
    const wide = 92; const [cx, cz] = [walker.x + SLANT[0] * (walker.y + 26), walker.z + SLANT[1] * (walker.y + 26)]; ground.castAt = [cx, cz, wide, Math.exp(-walker.y / 90)]; const cast: M44 = new Float32Array([2 / wide, 0, 0, 0, (SLANT[0] * 2) / wide, (SLANT[1] * 2) / wide, -0.004, 0, 0, 2 / wide, 0, 0, (-cx * 2) / wide, (-cz * 2) / wide, 0, 1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ground.cast.frame); gl.viewport(0, 0, ground.cast.width, ground.cast.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); one.paint(cast, eye, now, air, 0, { cast: true }); ground.soften();
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); ground.paint(view, eye, t, floor, before.floor, ring, horizon, AIR); point(watch, t, still); sky.paint(watch, t, tone.sky, tone.hue, still); if (island) { island.step(t, eye, walker.x, walker.z, eye, still, eyes.tall); island.paint(view, t, horizon); } keys.paint(view, floor, menuInk());
    // Whoever is in sight.
    const across = Math.hypot(watch.across[0], watch.across[1], watch.across[2]); const upward = Math.hypot(watch.upward[0], watch.upward[1], watch.upward[2]); const sees = (x: number, y: number, z: number, r: number) => { const v = [x - eye[0], y - eye[1], z - eye[2]]; const d = v[0] * watch.ahead[0] + v[1] * watch.ahead[1] + v[2] * watch.ahead[2]; if (d < -r) return false; const side = (v[0] * watch.across[0] + v[1] * watch.across[1] + v[2] * watch.across[2]) / across; const up = (v[0] * watch.upward[0] + v[1] * watch.upward[1] + v[2] * watch.upward[2]) / upward; return Math.abs(side) < Math.max(0, d) * across + r * 1.5 && Math.abs(up) < Math.max(0, d) * upward + r * 1.5; };
    bed.tint(tone.tints); bed.begin(); meadow.give(bed, t, still, floor.shade, floor.shine, sees); island?.give(bed, t, still, tone.sky.cubes.shine); const pool = floor.glows[1]; spots.set([walker.x, walker.z, 58, 58, pool[0], pool[1], pool[2], pool[3] * 0.62]); ground.spot(view, spots, 1); ground.spot(view, bed.spots, bed.spotCount); walker.feet.forEach((f, i) => { const k = clamp(1 - (walker as Walker).y / 14 - f.y / 9); const at = put(now.root, f.at); spots.set([at[0], at[2], 5.4, 5.4, floor.shade[0], floor.shade[1], floor.shade[2], floor.shade[3] * 0.9 * k], i * 8); }); ground.spot(view, spots, 2);
    bed.shine(view, eye, [watch.across[0] / across, watch.across[1] / across, watch.across[2] / across], [watch.upward[0] / upward, watch.upward[1] / upward, watch.upward[2] / upward]); one.paint(view, eye, now, air, watch.pixel, { bare: own }); bed.paint(view, eye, air);
    if (menu.open) idle.forEach((other, i) => other?.step(dt, { x: 0, z: i === (next ?? who) && !still ? WALK : 0 })); people(density);
    if (t > bright) { bright = t + 0.16; read(watch); Object.assign(root.dataset, { at: `${walker.x.toFixed(1)} ${walker.z.toFixed(1)}`, gait: walker.air ? 'air' : walker.speed < 2 ? 'stands' : walker.speed < WALK * 1.4 ? 'walks' : 'runs', flowers: `${meadow.size}`, up: `${Math.round(eyes.pitch / RAD)}` }); }
  }
  /** The mouse opens the cube it is on, on the floor and in the sky, as it does on every page. */
  function point(watch: { across: V3; upward: V3; ahead: V3; eye: V3 }, t: number, still: boolean) {
    if (!peek || still || !stage) return; const [u, v] = [(peek[0] / innerWidth) * 2 - 1, 1 - (peek[1] / innerHeight) * 2]; const d = [0, 1, 2].map((i) => watch.ahead[i] + watch.across[i] * u + watch.upward[i] * v) as unknown as V3;
    if (d[1] > 0) { stage.sky.touch(t, d); return; } const k = -watch.eye[1] / d[1]; const [c, r] = [Math.floor((watch.eye[0] + d[0] * k) / CELL), Math.floor((watch.eye[2] + d[2] * k) / CELL)]; const name = `${c} ${r}`; if (name === pointed || k * Math.hypot(d[0], d[2]) > 420) return; pointed = name; stage.ground.cubes.bloom(c, r, t, 1, 0.1);
  }
  /** The land comes after everything else: nobody waits for it. */
  async function raise() { const own = stage; land ??= await Promise.all([stoneUrl, soilUrl, grassUrl, smallUrl].map(async (url) => { const one = new Image(); one.src = url; await one.decode(); return one; })); if (own !== stage || !own) return; const was = island?.grown ?? false; island = new Island(gl, land); if (landed) island.begin(t, was || calm.matches); }
  const menuInk = (): RGBA => (kindOf(tone.floor.ground) === 'dark' ? hex('#fbfcfa') : hsl(tone.hue - 1.4, 18.9, 7.25));

  /** Something this place is made of did not come. */
  const lost = () => { cancelAnimationFrame(frame); stage = null; say('This place could not be loaded.', 'Try again'); };
  async function open() {
    const [image] = await Promise.all([stones ?? (async () => { const one = new Image(); one.src = stonesUrl; await one.decode(); return one; })(), document.fonts.load('56px Budlum').catch(() => [])]); stones = image; stage = build(image); figures.length = 0; const own = stage; const figure = await fetchOne(who); if (!figure || own !== stage) return; void figure.sharpen(); void raise().catch(() => undefined); if (next !== null) void fetchOne(next).catch(() => { next = null; wish = who; tell(); }); if (menu.open) void Promise.all(WHO.map((_, i) => fetchOne(i))).catch(() => undefined); meadow ??= new Meadow(stage.ground.cubes, narrow ? 320 : 400, narrow ? 110 : 190); meadow.cubes = stage.ground.cubes; meadow.covers = covers;
    if (!walker) { walker = new Walker(figure.head, MANNERS[WHO[who].key], 3); walker.place(0, 0, 0); if (!calm.matches) { eyes.arrive(); start = 1.05; stage.sky.drop(0.25, [0, 0.62, 0.78]); } eyes.settle(walker); } tell(); root.classList.add('is-there'); root.removeAttribute('aria-busy'); setTimeout(() => waits.remove(), 500); root.dataset.state ??= 'comes'; const meta = document.querySelector('meta[name="theme-color"]'); meta?.setAttribute('content', css(tone.floor.ground)); last = 0; cancelAnimationFrame(frame); frame = requestAnimationFrame(step);
  }
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); cancelAnimationFrame(frame); stage = null; }); canvas.addEventListener('webglcontextrestored', () => { void open().catch(lost); }); document.addEventListener('visibilitychange', () => { cancelAnimationFrame(frame); last = 0; if (!document.hidden && stage) frame = requestAnimationFrame(step); });
  void open().catch(lost);
}
