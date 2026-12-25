/**
 * The garden on the page. The earth is painted once for a size and a look;
 * the flowers are painted over it while they come up, open, close, or turn
 * to where the pointer is. When nothing changes, nothing is painted.
 */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { crowd, land, type Layers, type Person } from './island.ts';
import { calm, fit, paint } from './paint.ts';
import { tones, type Ground } from './tones.ts';

/** The paper of the design file, and where the middle of the garden is on it. */
const PAPER = { width: 560, height: 440, x: 280, y: 252, zoom: 3 };
type Props = {
  people: readonly Person[]; label?: string; className?: string;
  /** Which ground it stands on, where that is not the page's. */
  on?: Ground; /** On a paper: that is white also where the page is coloured. */ paper?: boolean; layers?: Layers; /** Whether it comes up when it is first seen. */ grows?: boolean;
  /** How open each flower is right now, asked again and again: a call. */ voices?: () => number[];
  /** Whether the flowers turn to the pointer. */ looks?: boolean; zoom?: number;
};

export function Island({ people, label, className = '', on, paper = false, layers, grows = false, voices, looks = false, zoom = 1 }: Props) {
  const place = useRef<HTMLCanvasElement>(null); const { ground, hue } = useLook(); const look = on ?? (paper && ground === 'colored' ? 'light' : ground);
  const now = useRef({ people, voices, open: new Map<string, number>(), grown: 0, first: true }); const wake = useRef<() => void>(() => undefined);
  now.current.people = people; now.current.voices = voices;
  const [base, soil, grass] = [layers?.base ?? 1, layers?.soil ?? 1, layers?.grass ?? 1];
  useEffect(() => {
    const canvas = place.current; if (!canvas) return;
    const state = now.current; const still = document.createElement('canvas'); const colours = tones(hue, look); const quiet = calm(); const alive = { base, soil, grass };
    let frame = 0; let width = 0; let height = 0; let last = 0; let ready = false; const aim = { side: 0, nod: 0 }; const face = { side: 0, nod: 0 }; let seen = true; let ground_: Layers = alive;
    const camera = () => { const k = width / PAPER.width; return { zoom: PAPER.zoom * k * zoom, x: PAPER.x * k, y: PAPER.y * k }; };
    const earth = (part: Layers) => { const brush = fit(still, width, height); if (!brush) return; brush.clearRect(0, 0, width, height); for (const one of land({ look, layers: part, camera: camera() })) paint(brush, one.faces, colours); ground_ = part; };
    if (state.first) { state.first = false; state.grown = grows && !quiet ? 0 : 1; }
    const draw = () => {
      const brush = fit(canvas, width, height); if (!brush) return;
      brush.clearRect(0, 0, width, height); brush.drawImage(still, 0, 0, width, height);
      const some = state.people.map((one) => ({ ...one, here: state.open.get(one.id) ?? one.here })); const flowers = Math.min(1, Math.max(0, (state.grown - 0.45) / 0.55));
      if (grass >= 0.5 && flowers > 0.03) for (const one of crowd({ look, people: some, grown: flowers, camera: camera(), facing: face })) paint(brush, one.faces, colours);
    };
    const step = (time: number) => {
      frame = 0; if (!width || !seen) return;
      const pass = Math.min(64, time - (last || time)); last = time; let more = false;
      if (state.grown < 1) {
        state.grown = Math.min(1, state.grown + pass / 1500); more = true; const up = 1 - (1 - Math.min(1, state.grown / 0.55)) ** 3;
        earth({ base, soil: soil * Math.min(1, up * 1.5), grass: grass * Math.max(0, up * 1.5 - 0.5) });
        if (state.grown >= 1) earth(alive);
      }
      const said = state.voices?.();
      state.people.forEach((one, i) => {
        const to = said?.[i] ?? one.here; const at = state.open.get(one.id) ?? to; const next = Math.abs(to - at) < 0.01 ? to : at + (to - at) * (1 - Math.exp(-pass / (said ? 70 : 150)));
        state.open.set(one.id, next); if (next !== to) more = true;
      });
      for (const key of ['side', 'nod'] as const) { const gap = aim[key] - face[key]; if (Math.abs(gap) < 0.1) face[key] = aim[key]; else { face[key] += gap * (1 - Math.exp(-pass / 140)); more = true; } }
      draw(); ready = true;
      if (more || said) frame = requestAnimationFrame(step); else last = 0;
    };
    const go = () => { if (!frame) { last = 0; frame = requestAnimationFrame(step); } };
    const settle = () => { for (const one of state.people) state.open.set(one.id, one.here); state.grown = 1; if (ground_ !== alive) earth(alive); draw(); };
    wake.current = () => { if (quiet && !state.voices) { if (ready || width) settle(); } else go(); };
    const sized = new ResizeObserver(([entry]) => { const box = entry.contentRect; if (!box.width || (box.width === width && box.height === height)) return; width = box.width; height = box.height; earth(state.grown < 1 ? { base, soil: 0, grass: 0 } : alive); if (quiet && !state.voices) settle(); else { if (state.grown >= 1) draw(); go(); } });
    sized.observe(canvas);
    const watched = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) wake.current(); }, { rootMargin: '80px' }); watched.observe(canvas);
    const turn = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return; const box = canvas.getBoundingClientRect(); if (!box.width || !seen) return;
      const x = (event.clientX - box.left - box.width / 2) / Math.max(360, box.width); const y = (event.clientY - box.top - box.height * 0.35) / Math.max(360, box.height);
      aim.side = Math.max(-1, Math.min(1, x)) * 26; aim.nod = Math.max(-1, Math.min(1, y)) * 12; go();
    };
    if (looks && !quiet) window.addEventListener('pointermove', turn, { passive: true });
    return () => { cancelAnimationFrame(frame); sized.disconnect(); watched.disconnect(); window.removeEventListener('pointermove', turn); wake.current = () => undefined; };
  }, [look, hue, base, soil, grass, looks, grows, zoom]);
  // Who came, went, or began to speak.
  const key = people.map((one) => `${one.id} ${one.here}`).join(); const talking = voices !== undefined;
  useEffect(() => { wake.current(); }, [key, talking]);
  return <canvas ref={place} className={`island ${className}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
