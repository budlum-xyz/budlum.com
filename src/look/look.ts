/**
 * How the page looks. Beside white and black there is one colour, taken from
 * the brand's ring, and each of the three may be the ground or what is
 * written on it. The two are never the same: what one touches goes on to the
 * next that is free, and the other stays as it is wherever it can.
 *
 * It is said on the root of the document, and look.css makes every colour of
 * it. Nothing is written to the browser: on the site it travels in the
 * address from page to page, and in the garden the app keeps it.
 */
import { useSyncExternalStore } from 'react';
import { calm } from '../own/paint.ts';
import { inAddress, toAddress } from './address.ts';

export type Ground = 'light' | 'dark' | 'colored';
/** The brand's own green on its ring, and the two that have no place there. */
export const GREEN = 96; export const WHITE = '#fbfcfa'; export const BLACK = '#060705';
/** A colour of the ring: all of them are as strong and as light as the green. */
export function ring(hue: number): string { const a = 0.186 * 0.39; const part = (n: number) => { const k = (n + hue / 30) % 12; return Math.round(255 * (0.61 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${part(0)}${part(8)}${part(4)}`; }

/** In the order they follow one another: white, black, the colour. */
export const GROUNDS = ['light', 'dark', 'colored'] as const satisfies readonly Ground[];
export type Look = { ground: Ground; ink: Ground; hue: number };
/** The ring is turned in steps: thirty colours, and the brand's own green is one of them. */
export const STEP = 12;

const after = (one: Ground): Ground => GROUNDS[(GROUNDS.indexOf(one) + 1) % GROUNDS.length];
/** What is written with on a ground when nobody has said otherwise. */
export const OWN: Record<Ground, Ground> = { light: 'dark', dark: 'light', colored: 'dark' };
/** The first cube: the ground goes on, and is written on as it is by itself. Whoever chose another writing keeps it for as long as it can be read. */
export function turnGround(look: Look): Look { const ground = after(look.ground); return { ...look, ground, ink: look.ink === OWN[look.ground] || look.ink === ground ? OWN[ground] : look.ink }; }
/** The second cube: the writing goes on, past the colour it stands on. */
export function turnInk(look: Look): Look { const next = after(look.ink); return { ...look, ink: next === look.ground ? after(next) : next }; }

const LETTER: Record<Ground, string> = { light: 'w', dark: 'k', colored: 'c' };
/** `light-276`, `dark` for the green one, and `-c` at its end where the writing has the colour. */
export function readLook(word: string | null | undefined): Look | null {
  const found = /^(light|dark|colored)(?:-(\d{1,3}))?(?:-([wkc]))?$/.exec(word ?? ''); const hue = Number(found?.[2] ?? GREEN); if (!found || hue >= 360) return null;
  const ground = found[1] as Ground; const ink = GROUNDS.find((one) => LETTER[one] === found[3]) ?? OWN[ground];
  return ink === ground ? null : { ground, ink, hue };
}
export const writeLook = ({ ground, ink, hue }: Look) => `${ground}${hue === GREEN ? '' : `-${hue}`}${ink === OWN[ground] ? '' : `-${LETTER[ink]}`}`;
export const snap = (hue: number) => (((Math.round(hue / STEP) * STEP) % 360) + 360) % 360;

const FIRST: Look = { ground: 'light', ink: 'dark', hue: GREEN };
let look = FIRST; let chosen = false; const watchers = new Set<() => void>();

function wear(next: Look) {
  const root = document.documentElement; root.dataset.ground = next.ground; root.dataset.ink = next.ink;
  if (next.hue === GREEN) root.style.removeProperty('--hue'); else root.style.setProperty('--hue', String(next.hue));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next.ground === 'dark' ? BLACK : next.ground === 'light' ? WHITE : ring(next.hue));
  watchers.forEach((watch) => watch());
}
if (typeof window !== 'undefined') {
  // The page's first script has read the address already and said it on the root.
  const said = readLook(new URLSearchParams(window.location.search).get('look')); chosen = said !== null;
  const { ground, ink } = document.documentElement.dataset; const there = GROUNDS.find((one) => one === ground) ?? 'dark';
  look = said ?? { ground: there, ink: GROUNDS.find((one) => one === ink) ?? OWN[there], hue: GREEN };
}

/** A page that is painted puts its colours on by itself, and needs no picture of how it was. */
let itself = false; export const wearsItself = (does: boolean) => { itself = does; };
/** Put a look on. `keep` says it in the address too, so the next page and the way back have it. */
export function putOn(next: Partial<Look>, keep = false): Look {
  const before = look; chosen = true; look = { ...look, ...next };
  // From one ground, or one writing, to the next the page goes over; the ring turns it as one turns it.
  if ((before.ground !== look.ground || before.ink !== look.ink) && !itself && navigator.userActivation?.isActive && 'startViewTransition' in document && !calm()) { const goes = document.startViewTransition(() => wear(look)); for (const end of [goes.ready, goes.updateCallbackDone, goes.finished]) end.catch(() => undefined); } else wear(look);
  if (keep) toAddress('look', writeLook(look)); return look;
}
const watch = (told: () => void) => { watchers.add(told); return () => { watchers.delete(told); }; };
export function useLook(): Look { return useSyncExternalStore(watch, () => look, () => FIRST); }
/**
 * Addresses of the site that take the chosen look and language along; those of
 * others stay as they are. Until the page is taken over they are what was
 * written when the site was built: one that is another then is never put right.
 */
export function useHref(): (href: string) => string {
  const now = useLook(); const there = useSyncExternalStore(watch, () => true, () => false); const spoken = useSyncExternalStore(watch, () => inAddress('lang'), () => null);
  return (href) => {
    if (!there || /^[a-z]+:/i.test(href)) return href; const [path, hash] = href.split('#'); const keep = new URLSearchParams();
    if (chosen) keep.set('look', writeLook(now)); if (spoken) keep.set('lang', spoken); const said = keep.toString();
    return `${path}${said ? `?${said}` : ''}${hash ? `#${hash}` : ''}`;
  };
}
