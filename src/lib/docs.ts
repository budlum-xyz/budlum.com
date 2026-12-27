/**
 * The docs as his drawing has them: a sparkle in the middle and a heading at
 * the end of each line; a heading that is opened has its own documents round
 * it in the same way. The documents are those of the protocol's repository
 * and open there. What stands where is measured on the drawing, and said in
 * hundredths of the place the map has, so that it fits every page.
 */
export type Doc = { id: string; file: string; /** Whether it has a longer name where it stands without its heading. */ whole?: true };
export type Subject = { id: string; /** Where one document is all there is. */ file?: string; docs?: readonly Doc[] };

/** From above, the way a clock goes. The seventh is the one that is open in the drawing. */
export const SUBJECTS: readonly Subject[] = [
  { id: 'consensus', docs: [{ id: 'settlement', file: 'SETTLEMENT.md' }, { id: 'shared', file: 'SHARED_SECURITY.md' }, { id: 'light', file: 'LIGHT_CLIENT.md' }] },
  { id: 'validators', docs: [{ id: 'guide', file: 'VALIDATOR_GUIDE.md', whole: true }, { id: 'roles', file: 'VALIDATOR_ROLES.md', whole: true }, { id: 'delegation', file: 'DELEGATION.md' }, { id: 'node', file: 'OPERATIONS.md' }] },
  { id: 'contracts', docs: [{ id: 'execution', file: 'EXECUTION.md' }, { id: 'limits', file: 'EXECUTION_LIMITS.md', whole: true }, { id: 'parallel', file: 'PARALLEL_EXECUTION.md', whole: true }] },
  { id: 'budzero', docs: [{ id: 'proofs', file: 'BUDZERO_RECURSION_AND_BATCH_PROOFS.md', whole: true }, { id: 'hashes', file: 'budzero/HASH_SUITES.md', whole: true }] },
  { id: 'ai', docs: [{ id: 'levels', file: 'AI_VERIFICATION_LAYER.md', whole: true }, { id: 'status', file: 'AI_VERIFICATION_STATUS.md', whole: true }] },
  { id: 'security', docs: [{ id: 'policy', file: 'SECURITY.md', whole: true }, { id: 'quantum', file: 'pq/README.md' }, { id: 'threats', file: 'pq/THREAT_MODEL.md' }] },
  { id: 'networks', docs: [{ id: 'adapters', file: 'DOMAIN_ADAPTER_GUIDE.md' }, { id: 'gateways', file: 'RPC_COMPAT.md' }, { id: 'solana', file: 'SOLANA_RPC.md' }, { id: 'aptos', file: 'APTOS_RPC.md' }, { id: 'ethereum', file: 'EVM_MIGRATION.md' }, { id: 'objects', file: 'OBJECT_LAYER.md' }, { id: 'bridge', file: 'BRIDGE_ASSET_IDS.md' }, { id: 'standards', file: 'STANDARDS.md' }, { id: 'apps', file: 'APP_BINDING.md' }] },
  { id: 'bud', file: 'BUD.md' }, { id: 'testnet', file: 'TESTNET.md' }, { id: 'questions', file: 'FAQ.md' }, { id: 'contributing', file: 'CONTRIBUTING.md' },
];
/** A heading that has something behind it, by its name in the address. */
export const subjectOf = (id: string) => SUBJECTS.find((one) => one.id === id && one.docs);

/** A word as it is looked for: small, and without the marks on its letters. */
export const plain = (word: string) => word.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0131/g, 'i');
/** Words that are everywhere and say nothing: they are left out of what is asked and of what the documents say. */
export const EMPTY = new Set('a about after all also an and any are as at be been before between both but by can did do does each for from had has have how if in into is it its may more most must no nor not of off on one only or other our out over own per same see so some such than that the their them then there these they this those through to two under up use used uses using via was we were what when where which while who why will with within without you your'.split(' '));
/** What a document speaks of: its headings, as they are called in an address, and its words in four steps, from what it is about to what it says now and then. */
export type Spoken = { heads: string; words: readonly string[] };
/** What all of them speak of, by the names of their files. lib/docs-words.ts has it. */
export type Speech = Readonly<Record<string, Spoken>>;
export type Found = { id: string; file?: string; /** The heading it is under, where the word is not in the name. */ at?: string; whole: boolean };
/** Where fewer than so many are called so, others follow that speak of it; and where nothing is, so many of those. */
const FEW = 3; const MANY = 5;

/** The words of a text, and one of them without its ending, so that it is found in another form. */
const split = (text: string) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const stem = (word: string) => { const [, long, short] = /^(?:(.{4,}?)(?:ing|ed|es|ler|lar)|(.{3,}?)s)$/.exec(word) ?? []; return long ?? short ?? word; };
/** How well something is called by a word: best by its name in the language of the page, then by the other one, by its file, and least by what is inside a name. */
function named(word: string, names: readonly string[], file = '') {
  const parts = names.map(split); const at = parts.findIndex((all, i) => (!i || word.length > 2) && all.some((one) => one.startsWith(word))); if (at >= 0) return (at ? 2 : 4) + (parts[at][0].startsWith(word) ? 1 : 0);
  return split(file.replace(/\.md$/, '')).some((one) => one.startsWith(word)) ? 1 : word.length > 3 && parts.some((all) => all.some((one) => one.includes(word))) ? 0.5 : 0;
}
/** Where a heading has one of these words, and how much a document says them. */
const within = (head: string, same: readonly string[]) => head.split('-').findIndex((part) => same.some((word) => part.startsWith(word)));
const often = ({ words }: Spoken, same: readonly string[]) => { const step = words.findIndex((some) => same.some((word) => ` ${some}`.includes(` ${word}`))); return step < 0 ? 0 : (words.length - step) * 0.04; };
/** How much of what is asked it speaks of, and under which heading: of those that have most of it the one that says it soonest. Its own title counts, but is no place to go to. */
function speaks(doc: Spoken, asked: readonly (readonly string[])[]): { by: number; at?: string } {
  const [title, ...rest] = doc.heads.split(' '); const [at = ''] = rest.map((head) => { const soon = asked.map((same) => within(head, same)).filter((one) => one >= 0); return { head, n: soon.length, soon: Math.min(...soon) }; }).filter(({ n }) => n).sort((a, b) => b.n - a.n || a.soon - b.soon || a.head.length - b.head.length).map(({ head }) => head);
  const each = asked.map((same) => (within(title, same) < 0 && within(at, same) < 0 ? 0 : 0.3) + often(doc, same)); return { by: each.filter(Boolean).length + each.reduce((sum, one) => sum + one, 0) / each.length, at: at || undefined };
}
const best = <T extends { by: number }>(all: readonly T[]) => all.filter(({ by }) => by > 0).sort((a, b) => b.by - a.by);

/**
 * What is asked for: what is called so, in either language or by its file, the
 * best first; and, as long as that is not much, the documents that speak of
 * most of it. A word that is nowhere does not stand in the way of the others.
 * There is never more than has room round the sparkle.
 */
export function find(text: string, said: (name: string) => readonly string[], room = RING.length, speech: Speech | null = null): Found[] {
  const typed = split(text); const full = typed.filter((word) => !EMPTY.has(word)); const other = said('words').flatMap((list) => list.split(', ').map((pair) => pair.split(' ')));
  const all: Found[] = SUBJECTS.flatMap((one) => [{ id: one.id, file: one.file, whole: false }, ...(one.docs ?? []).map(({ id, file, whole = false }) => ({ id, file, whole }))]); const docs = Object.values(speech ?? {});
  const asked = (full.length ? full : typed).map(stem).map((word) => ({ names: all.map((one) => named(word, said(one.whole ? `${one.id}.whole` : one.id), one.file)), same: [word, ...other.filter(([from]) => (word.length > 2 ? plain(from).startsWith(word) : plain(from) === word)).map(([, to]) => to)] }))
    .filter(({ names, same }) => !speech || names.some(Boolean) || docs.some((doc) => often(doc, same) || within(doc.heads.replace(/ /g, '-'), same) >= 0)); if (!asked.length) return [];
  const called = best(all.map((one, i) => ({ one, by: Math.min(...asked.map(({ names }) => names[i])) }))).slice(0, room).map(({ one }) => one); if (!speech || called.length >= FEW) return called;
  const others = best(all.flatMap((one) => { const doc = one.file && !called.includes(one) && speech[one.file]; if (!doc) return []; const { by, at } = speaks(doc, asked.map(({ same }) => same)); return [{ one: { ...one, at }, by }]; }));
  return [...called, ...others.filter(({ by }) => by >= Math.floor(others[0].by)).slice(0, called.length ? FEW - called.length : MANY).map(({ one }) => one)];
}

/** Where the middle of something is; or, with a side, where it begins to the right or ends on the left. */
export type Spot = readonly [x: number, y: number, side?: 1 | -1];
/** A phone, a page that is too narrow for two rings beside each other, and a wide one. */
export type Kind = 'phone' | 'middle' | 'wide';
/** His own places, counted from the middle of the sparkle on a page of 3840: round it, round it while a heading is open, and round that heading. */
const RING: readonly Spot[] = [[-87, -385], [376, -342], [428, -130], [420, 47], [368, 238], [240, 398], [-161, 363], [-359, 205], [-472, 83], [-424, -93], [-307, -256]];
const ASIDE: readonly Spot[] = RING.map((one, i) => (i === 7 ? [-338, 236] : i === 8 ? [-482, 60] : one));
const AWAY: readonly Spot[] = [[20, -459], [335, -384], [425, 35], [373, 226], [245, 386], [-156, 351], [-354, 193], [-467, 71], [-419, -105], [-302, -268]];
/** The same two on a phone, a page of 1080: higher than wide. */
const RING_PHONE: readonly Spot[] = [[-16, -600], [222, -470], [300, -226], [276, 6], [300, 240], [226, 490], [-226, 520], [-290, 292], [-274, 52], [-292, -190], [-246, -428]];
const AWAY_PHONE: readonly Spot[] = [[250, -346], [288, -128], [272, 128], [246, 350], [16, 520], [-250, 392], [-288, 150], [-274, -128], [-256, -318]];
/** What is found stands as near to the words as it can: above first, then down on both sides, by its place in the ring. On a phone nothing has room beside the sparkle itself. */
const NEAR: Record<Kind, readonly number[]> = { phone: [0, 1, 10, 2, 9, 4, 7], middle: [0, 1, 10, 2, 9, 3, 8, 4, 7], wide: [0, 1, 10, 2, 9, 3, 8, 4, 7, 5, 6] };
export const most = (kind: Kind) => NEAR[kind].length;
/** Names are longer than headings. Where the ring is too narrow for them they have places of their own, in hundredths of the map, so that no line runs under another name: on a phone the second and the third leave its middle free and the next two stand as far out as they can, and on a page in between each is lower and further out than the one before. */
const FAN: Partial<Record<Kind, readonly Spot[]>> = { phone: [[48, 10], [50, 19.5, 1], [48, 22.5, -1], [100, 39.5], [0, 43], [81, 67], [20, 71]], middle: [[46, 18], [66, 25], [34, 32], [72, 40], [27, 45], [71, 54], [27, 57], [68, 69], [33, 67]] };
/** Some of the places of a ring, as far from each other as they can be. */
const some = (ring: readonly Spot[], n: number) => (n >= ring.length ? ring : n === 2 && ring === AWAY ? [ring[3], ring[8]] : Array.from({ length: n }, (_, i) => ring[Math.floor(((i + 0.5) * ring.length) / n)]));

/** Where everything stands. What has no place is not to be seen. */
export type Plan = { root: Spot; /** How large the sparkle is, beside what it is by itself. */ size: number; ring: readonly (Spot | null)[]; docs: readonly Spot[]; found: readonly Spot[] };
export function plan(kind: Kind, open: string | null = null, found: number | null = null): Plan {
  const phone = kind === 'phone'; const from = ([x, y]: Spot, ring: readonly Spot[], across: number, down: number): Spot[] => ring.map(([a, b]) => [x + a * across, y + b * down]);
  const root: Spot = phone ? [50, 52.47] : [50, 50]; const ring = phone ? from(root, RING_PHONE, 1 / 9.6, 1 / 16.2) : from(root, RING, 1.32 / 27.6, 1.22 / 15.6); const none = SUBJECTS.map(() => null);
  if (found !== null) return { root, size: 1, ring: none, docs: [], found: ((kind === 'middle' || found > 3) && FAN[kind] || NEAR[kind].map((i) => ring[i])).slice(0, found) };
  const at = SUBJECTS.findIndex((one) => one.id === open && one.docs); if (at < 0) return { root, size: 1, ring, docs: [], found: [] };
  const n = SUBJECTS[at].docs?.length ?? 0; const alone = (here: Spot) => SUBJECTS.map((_, i) => (i === at ? here : null));
  if (phone) return { root: [50, 12.35], size: 0.655, ring: alone([50, 48.15]), docs: from([50, 48.15], some(AWAY_PHONE, n), 1 / 9.6, 1 / 16.2), found: [] };
  if (kind === 'middle') return { root: [72, 12], size: 0.8, ring: alone([47, 50]), docs: from([47, 50], some(AWAY, n), 0.0771, 0.062), found: [] };
  return { root: [78.26, 26.28], size: 0.885, ring: from([78.26, 26.28], ASIDE, 1 / 27.6, 0.98 / 15.6).map((one, i) => (i === at ? [25.36, 59.62] : one)), docs: from([25.36, 59.62], some(AWAY, n), 1.2 / 27.6, 1.08 / 15.6), found: [] };
}
/** His sparkle on this map, followed from the picture of it: the middle of its line, in a box of a hundred. */
export const SPARK = 'M44.92 6.23C45.35 3.76 47.49 1.95 50 1.95C52.51 1.95 54.65 3.76 55.08 6.23C58.46 26.03 73.97 41.54 93.77 44.92C96.24 45.35 98.05 47.49 98.05 50C98.05 52.51 96.24 54.65 93.77 55.08C73.97 58.46 58.46 73.97 55.08 93.77C54.65 96.24 52.51 98.05 50 98.05C47.49 98.05 45.35 96.24 44.92 93.77C41.54 73.97 26.03 58.46 6.23 55.08C3.76 54.65 1.95 52.51 1.95 50C1.95 47.49 3.76 45.35 6.23 44.92C26.03 41.54 41.54 26.03 44.92 6.23Z';
