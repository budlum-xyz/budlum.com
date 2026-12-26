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
export type Found = { id: string; file?: string; whole: boolean };
/**
 * What a word leads to: what is called so, in the language of the page or in
 * the other one, or is a file of that name. The best comes first, and there is
 * never more than has room round the sparkle.
 */
export function find(text: string, said: (name: string) => readonly string[], room = RING.length): Found[] {
  const words = plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean); if (!words.length) return [];
  const worth = (word: string, names: readonly string[], file = '') => {
    const parts = names.map((name) => plain(name).split(/[^\p{L}\p{N}]+/u)); const at = parts.findIndex((all) => all.some((one) => one.startsWith(word)));
    if (at >= 0) return (at ? 2 : 4) + (parts[at][0].startsWith(word) ? 1 : 0); return plain(file).replace(/\.md$/, '').split(/[/_]/).some((one) => one.startsWith(word)) ? 1 : word.length > 2 && parts.some((all) => all.some((one) => one.includes(word))) ? 0.5 : 0;
  };
  return SUBJECTS.flatMap((one) => [{ id: one.id, file: one.file, whole: false }, ...(one.docs ?? []).map(({ id, file, whole = false }) => ({ id, file, whole }))])
    .map((one) => ({ one, by: Math.min(...words.map((word) => worth(word, said(one.whole ? `${one.id}.whole` : one.id), one.file))) }))
    .filter(({ by }) => by > 0).sort((a, b) => b.by - a.by).slice(0, room).map(({ one }) => one);
}

export type Spot = readonly [x: number, y: number];
/** A phone, a page that is too narrow for two rings beside each other, and a wide one. */
export type Kind = 'phone' | 'middle' | 'wide';
/** His own places, counted from the middle of the sparkle on a page of 3840: round it, round it while a heading is open, and round that heading. */
const RING: readonly Spot[] = [[-87, -385], [376, -342], [428, -130], [420, 47], [368, 238], [240, 398], [-161, 363], [-359, 205], [-472, 83], [-424, -93], [-307, -256]];
const ASIDE: readonly Spot[] = RING.map((one, i) => (i === 7 ? [-338, 236] : i === 8 ? [-482, 60] : one));
const AWAY: readonly Spot[] = [[20, -459], [335, -384], [425, 35], [373, 226], [245, 386], [-156, 351], [-354, 193], [-467, 71], [-419, -105], [-302, -268]];
/** The same two on a phone, a page of 1080: higher than wide. */
const RING_PHONE: readonly Spot[] = [[-16, -600], [222, -470], [300, -226], [276, 6], [300, 240], [226, 490], [-226, 520], [-290, 292], [-274, 52], [-292, -190], [-246, -428]];
const AWAY_PHONE: readonly Spot[] = [[250, -346], [288, -128], [272, 128], [246, 350], [16, 520], [-250, 392], [-288, 150], [-274, -128], [-256, -318]];
/** What is found stands as near to the words as it can: above first, then down on both sides. On a phone nothing has room beside the sparkle itself. */
const NEAR: Record<Kind, readonly number[]> = { phone: [0, 1, 10, 2, 9, 4, 7], middle: [0, 1, 10, 2, 9, 3, 8, 4, 7], wide: [0, 1, 10, 2, 9, 3, 8, 4, 7, 5, 6] };
export const most = (kind: Kind) => NEAR[kind].length;
/** Some of the places of a ring, as far from each other as they can be. */
const some = (ring: readonly Spot[], n: number) => (n >= ring.length ? ring : n === 2 && ring === AWAY ? [ring[3], ring[8]] : Array.from({ length: n }, (_, i) => ring[Math.floor(((i + 0.5) * ring.length) / n)]));

/** Where everything stands. What has no place is not to be seen. */
export type Plan = { root: Spot; /** How large the sparkle is, beside what it is by itself. */ size: number; ring: readonly (Spot | null)[]; docs: readonly Spot[]; found: readonly Spot[] };
export function plan(kind: Kind, open: string | null = null, found: number | null = null): Plan {
  const phone = kind === 'phone'; const from = ([x, y]: Spot, ring: readonly Spot[], across: number, down: number): Spot[] => ring.map(([a, b]) => [x + a * across, y + b * down]);
  const root: Spot = phone ? [50, 52.47] : [50, 50]; const ring = phone ? from(root, RING_PHONE, 1 / 9.6, 1 / 16.2) : from(root, RING, 1.32 / 27.6, 1.22 / 15.6); const none = SUBJECTS.map(() => null);
  if (found !== null) return { root, size: 1, ring: none, docs: [], found: NEAR[kind].slice(0, found).map((i) => ring[i]) };
  const at = SUBJECTS.findIndex((one) => one.id === open && one.docs); if (at < 0) return { root, size: 1, ring, docs: [], found: [] };
  const n = SUBJECTS[at].docs?.length ?? 0; const alone = (here: Spot) => SUBJECTS.map((_, i) => (i === at ? here : null));
  if (phone) return { root: [50, 12.35], size: 0.655, ring: alone([50, 48.15]), docs: from([50, 48.15], some(AWAY_PHONE, n), 1 / 9.6, 1 / 16.2), found: [] };
  if (kind === 'middle') return { root: [72, 12], size: 0.8, ring: alone([47, 50]), docs: from([47, 50], some(AWAY, n), 0.0771, 0.062), found: [] };
  return { root: [78.26, 26.28], size: 0.885, ring: from([78.26, 26.28], ASIDE, 1 / 27.6, 0.98 / 15.6).map((one, i) => (i === at ? [25.36, 59.62] : one)), docs: from([25.36, 59.62], some(AWAY, n), 1.2 / 27.6, 1.08 / 15.6), found: [] };
}
/** His sparkle on this map, followed from the picture of it: the middle of its line, in a box of a hundred. */
export const SPARK = 'M44.92 6.23C45.35 3.76 47.49 1.95 50 1.95C52.51 1.95 54.65 3.76 55.08 6.23C58.46 26.03 73.97 41.54 93.77 44.92C96.24 45.35 98.05 47.49 98.05 50C98.05 52.51 96.24 54.65 93.77 55.08C73.97 58.46 58.46 73.97 55.08 93.77C54.65 96.24 52.51 98.05 50 98.05C47.49 98.05 45.35 96.24 44.92 93.77C41.54 73.97 26.03 58.46 6.23 55.08C3.76 54.65 1.95 52.51 1.95 50C1.95 47.49 3.76 45.35 6.23 44.92C26.03 41.54 41.54 26.03 44.92 6.23Z';
