/**
 * What the documents of the map speak of. It is read out of protocol/docs/
 * when the site is built, and the page asks for it when somebody begins to
 * search: a name alone does not say that a document has what is looked for.
 */
import { EMPTY, plain, type Spoken } from './docs.ts';

/** From how often on a word is what a document is about, much of what it says, or something it comes back to; set against how long the document is. */
const STEPS = [0.5, 0.2, 0.08, 0];

/** A heading the way GitHub calls it in an address. */
const called = (heading: string) => heading.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');

export function spoken(document: string): Spoken {
  // What stands between fences is no speech, and neither is what a reader does not see: of that a mark stays, because GitHub counts the space before it.
  let fenced = false; const lines = document.replace(/<!--[\s\S]*?-->/g, '\0').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').split('\n').filter((line) => { const fence = /^\s*(```|~~~)/.test(line); if (fence) fenced = !fenced; return !fence && !fenced; });
  const had = new Map<string, number>(); const heads = lines.flatMap((line) => { const heading = /^#{1,6}\s+(.+?)\s*$/.exec(line)?.[1]; if (!heading) return []; const name = called(heading); const before = had.get(name) ?? 0; had.set(name, before + 1); return [before ? `${name}-${before}` : name]; });
  const all = plain(lines.join(' ')).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !EMPTY.has(word) && !/^\d+$/.test(word)); const often = new Map<string, number>(); all.forEach((word) => often.set(word, (often.get(word) ?? 0) + 1));
  const steps = STEPS.map(() => [] as string[]); for (const [word, n] of often) if (n > 1) steps[STEPS.findIndex((from) => n / Math.sqrt(all.length) >= from)].push(word);
  return { heads: heads.join(' '), words: steps.map((some) => some.sort().join(' ')) };
}
