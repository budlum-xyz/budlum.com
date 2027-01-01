/**
 * Who passes on what in a call. Of those who hear somebody that another one
 * does not hear, one says it on: the one whose address is the lowest. All of
 * them know enough to agree on who that is, since everybody says every second
 * whom they hear themselves. Nobody passes on what was passed on to them.
 */
import { shortOf } from '../soon/state.ts';

/** Somebody who is heard without anybody between: when last, and whom they hear, as the first eight bytes of each address. Nothing where their page is from before. */
export type Link = { at: number; hears: ReadonlySet<string> | null };
/** So long after the last piece somebody counts as heard. */
export const HEARD = 2600;

/** A call that goes over several sessions: who is heard in each. */
export type Ways = ReadonlyMap<string, ReadonlyMap<string, Link>>;
/** Who is heard in each of them now. */
const heardIn = (ways: Ways, now: number) => [...ways].map(([way, links]) => [way, [...links].filter(([, link]) => now - link.at < HEARD)] as const);
/**
 * Into which sessions `me` says on what comes from `from`: into one for everybody of the call who does not hear them, where nobody whose
 * address is lower does it. Whoever has not said whom they hear is in need of it when they are in none of the sessions `from` is in.
 */
export function carriesTo(me: string, from: string, ways: Ways, now: number): string[] {
  const all = new Map<string, { at: number; hears: ReadonlySet<string> | null; on: string[] }>();
  for (const [way, links] of heardIn(ways, now)) for (const [id, { at, hears }] of links) { const had = all.get(shortOf(id)); all.set(shortOf(id), { at: Math.max(at, had?.at ?? 0), hears: had?.hears && (!hears || had.at > at) ? had.hears : hears, on: [...(had?.on ?? []), way] }); }
  const [own, whose] = [shortOf(me), shortOf(from)]; const theirs = all.get(whose)?.on ?? []; const to = new Set<string>();
  for (const [id, { hears, on }] of all) {
    if (id === whose || on.some((way) => to.has(way))) continue;
    if (hears ? hears.has(whose) || [...all].some(([other, one]) => other !== id && other < own && one.hears?.has(whose) && hears.has(other)) : on.some((way) => theirs.includes(way))) continue;
    to.add(on[0]);
  }
  return [...to];
}
/** The sessions that reach everybody of the call between them: two that began it at the same time hold the same people twice, and nothing is sent to them twice. One in which nobody is heard yet is among them. */
export function covers(ways: Ways, now: number): string[] {
  const out: string[] = []; const had = new Set<string>();
  for (const [way, links] of heardIn(ways, now).sort(([a, some], [b, more]) => more.length - some.length || (a < b ? -1 : 1))) { if (links.length && links.every(([id]) => had.has(id))) continue; out.push(way); for (const [id] of links) had.add(id); }
  return out;
}

/** How many voices, and how many pictures, go from one session of a large call into the others; and how long somebody keeps their place who is silent. */
export const VOICES = 5; export const PICTURES = 6; const KEEPS = 1600; const STAYS = 3000;
/** Who is heard and seen beyond their own session: those who speak, and the first who show something, a screen before a face. */
export class Shown {
  private readonly voices = new Map<string, number>(); private readonly pictures = new Map<string, { at: number; screen: boolean }>();
  none(from: string) { this.pictures.delete(from); }
  may(kind: 'sound' | 'picture', from: string, spoke: number, now: number, screen = false): boolean {
    if (kind === 'sound') { for (const [id, at] of this.voices) if (now - at > KEEPS) this.voices.delete(id); if (now - spoke > KEEPS) return false; if (!this.voices.has(from) && this.voices.size >= VOICES) return false; this.voices.set(from, spoke); return true; }
    for (const [id, one] of this.pictures) if (now - one.at > STAYS) this.pictures.delete(id);
    if (!this.pictures.has(from) && this.pictures.size >= PICTURES) { const face = screen ? [...this.pictures].find(([, one]) => !one.screen) : undefined; if (!face) return false; this.pictures.delete(face[0]); } this.pictures.set(from, { at: now, screen }); return true;
  }
}
