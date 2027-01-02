/**
 * What is still with whoever shared it. A small thing comes by itself; a large
 * one waits until it is wanted, and says how much of it is there while it
 * comes. A film is read while it plays, a part at a time.
 */
import { useEffect, useRef, useState } from 'react';
import { content, isRenewed, LocalError, passage } from './local';
import { ANEW, useEvents } from './session';

/** What is smaller comes without being asked for. */
const ITSELF = 48 * 1024 * 1024;
/** What a file that is only a line of its name brings with it: nothing. */
export const waitsFor = (bytes: number, away: boolean | undefined, /** From somebody out on the land: nothing of theirs comes by itself, however small it is. */ out = false) => isRenewed() && away === true && (out || bytes > ITSELF);

/** Hand something to this device's own files. */
export function save(url: string, name: string) { const one = document.createElement('a'); one.href = url; one.download = name || 'file'; one.click(); }

/** How much of an object is here while it comes, from nothing to one. */
export function useComing(object: string | null | undefined): number | null {
  const [part, setPart] = useState<number | null>(null); useEffect(() => setPart(null), [object]);
  useEvents((event) => { if (!object || event.object?.replace(/^0x/, '') !== object.replace(/^0x/, '')) return; if (event.type === 'coming' && event.of) setPart(Math.min(1, (event.have ?? 0) / event.of)); }); return part;
}
/** So long after it could not be read something is asked for again, and each time later: whoever has it may be there by then, or a way to them. */
const AGAIN = [1200, 2500, 5000, 10_000, 20_000] as const;
/** What is no use to ask for again. */
const LOST = ['gone', 'later', 'shut'];
/** Ask once more for what could not be read: a little later, as soon as the app has `object`, and when the page hears it again. A message names what it carries by another name than the app does, so it says which object that is. */
export function useAgain(found: { error: string | null }, object: string | null | undefined, again: () => void) {
  const turn = useRef(0); const ask = useRef(again); ask.current = again; const waits = found.error !== null && !LOST.includes(found.error);
  useEffect(() => { if (!waits) return; const timer = window.setTimeout(() => ask.current(), AGAIN[Math.min(turn.current++, AGAIN.length - 1)]); return () => window.clearTimeout(timer); }, [found, waits]);
  const bare = (id: string) => id.replace(/^0x/, ''); useEvents((event) => { if (waits && (event.type === ANEW || (event.type === 'object' && object && event.object && bare(event.object) === bare(object)))) ask.current(); });
}
/** A film's address: one it can be read from while it plays, or the whole of it from an app that has no such. `shut` is one that came and that this browser cannot play. */
export function useFilm(path: string, wanted: boolean, object?: string | null): { url: string | null; error: string | null; fail: () => void } {
  const [found, setFound] = useState<{ url: string | null; error: string | null }>({ url: null, error: null }); const whole = useRef(false); const [turn, setTurn] = useState(0);
  useEffect(() => { if (!wanted) return; let here = true; const asked = isRenewed() && !whole.current ? passage(path) : content(path); asked.then((url) => { if (here) setFound({ url, error: null }); }, (error) => { if (here) { whole.current = false; setFound({ url: null, error: error instanceof LocalError ? error.code : 'away' }); } }); return () => { here = false; }; }, [path, wanted, turn]);
  useAgain(found, object, () => setTurn((n) => n + 1));
  // Where the browser does not let the film read it by itself, the page does.
  return { ...found, fail: () => { if (whole.current || !isRenewed()) { setFound({ url: null, error: 'shut' }); return; } whole.current = true; setFound({ url: null, error: null }); setTurn((n) => n + 1); } };
}
/** Fetch something when it is asked for, and give it to the device. */
export function useTaking(path: string, name: string): { state: 'rests' | 'comes' | 'failed'; code: string | null; take: () => void } {
  const [state, setState] = useState<'rests' | 'comes' | 'failed'>('rests'); const [code, setCode] = useState<string | null>(null);
  return { state, code, take: () => { if (state === 'comes') return; setState('comes'); content(path).then((url) => { save(url, name); setState('rests'); }, (error) => { setCode(error instanceof LocalError ? error.code : 'away'); setState('failed'); }); } };
}
