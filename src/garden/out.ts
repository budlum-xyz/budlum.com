/**
 * The land all wallets of the testnet share, as the app on this device has it.
 * The app is one of the validators and keeps the chain itself, so a page asks
 * nobody else: who stands where, what they are called there and what they look
 * like. Nothing of it is kept here.
 *
 * Beside those who are there stand the example wallets of budlum.xyz, at the
 * same places as there and marked as what they are. They come with the page.
 */
import type { Net } from '../soon/layers.ts';
import type { Lot, Role } from '../soon/lots.ts';
import { call } from './local.ts';

/** What somebody looks like: one of the four, or the name of one of their own. */
export type Look = number | string | null;
/** A lot as the app says it: whose, where, the sign on it, what they are called, what they look like, whether they chose it, and whether this user wants nothing to do with them. */
type Row = [address: string, x: number, y: number, role: string, name: string | null, look: Look, own: number, blocked?: boolean];
const ROLES: Record<string, Role> = { v: 'validator', d: 'developer' };
const lotOf = ([address, x, y, role, name, look, , blocked]: Row): Lot => ({ address: `0x${address}`, x, y, role: ROLES[role] ?? 'person', name, look, ...(blocked && { hidden: true }) });

let shown: Promise<readonly Lot[]> | null = null;
/** The examples, each with what says that it is one behind its name, or behind its address where it has none. They are fetched with the first look at the land. */
export const examples = (word: string): Promise<readonly Lot[]> => shown ??= import('../soon/examples.ts').then(({ EXAMPLES, calledOf }) => EXAMPLES.map((one) => ({ ...one, name: `${calledOf(one)} (${word})` })), (why: unknown) => { shown = null; throw why; });

/** The land as this device has it. `hears` is told whenever the app knows something new of it. */
export type Land = Net & {
  /** Whoever's address begins so, once that is known. */ short: (short: string) => string | null; /** What somebody is called there, when they are called something. */ nameOf: (address: string) => string | null;
  /** Ask where all of these stand: `at` says it from then on. */ knows: (addresses: readonly string[]) => Promise<void>;
  /** Whether this user wants nothing to do with somebody, and whether nobody is behind them. */ hidden: (address: string) => boolean; example: (address: string) => boolean;
};
export function landOf(word: string, hears: (changed: () => void) => () => void): Land {
  const known = new Map<string, string | null>(); const met = new Map<string, Lot>(); let turn = 0; const keep = (lot: Lot) => { const had = met.get(lot.address); if (had?.x !== lot.x || had.y !== lot.y) turn += 1; known.set(lot.address.slice(2, 18), lot.address); met.set(lot.address, lot); return lot; };
  const find = async (ask: Record<string, string>) => { const { lot } = await call<{ lot: Row | null }>('land.find', ask); return lot && keep(lotOf(lot)); };
  return {
    lots: async (from, to) => { const [{ lots }, shown_] = await Promise.all([call<{ lots: Row[] }>('land.lots', { from: [from.x, from.y], to: [to.x, to.y] }), examples(word).catch(() => [])]); return [...lots.map((row) => keep(lotOf(row))), ...shown_.filter(({ x, y }) => x >= from.x && x <= to.x && y >= from.y && y <= to.y).map(keep)]; },
    find: async (address) => await find({ address }) ?? (await examples(word).catch(() => [])).find((one) => one.address === address) ?? null, hears, nameOf: (address) => met.get(address)?.name ?? null, hidden: (address) => met.get(address)?.hidden === true, example: (address) => met.get(address)?.example === true,
    at: (address) => { const lot = met.get(address); return lot && !lot.example ? { x: lot.x, y: lot.y } : null; }, knows: async (addresses) => { const { lots } = await call<{ lots: Row[] }>('land.find', { addresses }); for (const row of lots) keep(lotOf(row)); },
    turn: () => turn,
    /* Somebody who came from far away is heard of through others before their own lot is. */
    short: (short) => { const had = known.get(short); if (had !== undefined) return had; known.set(short, null); find({ short }).catch(() => undefined).finally(() => { if (!known.get(short)) window.setTimeout(() => { if (!known.get(short)) known.delete(short); }, 4000); }); return null; },
  };
}
