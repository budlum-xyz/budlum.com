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

/** Whether `me` says on what comes from `from`, to somebody of `links`. */
export function carries(me: string, from: string, links: ReadonlyMap<string, Link>, now: number): boolean {
  const [own, whose] = [shortOf(me), shortOf(from)]; const here = [...links].filter(([, link]) => now - link.at < HEARD).map(([id, link]) => [shortOf(id), link.hears] as const);
  return here.some(([id, hears]) => id !== whose && hears && !hears.has(whose) && !here.some(([other, heard]) => other !== id && other < own && heard?.has(whose) && hears.has(other)));
}

/** How many voices, and how many pictures, go from one session of a large call into the others; and how long somebody keeps their place who is silent. */
export const VOICES = 5; export const PICTURES = 2; const KEEPS = 1600; const STAYS = 3000;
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
