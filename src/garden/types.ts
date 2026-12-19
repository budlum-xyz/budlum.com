/** What the Garden app's listener answers. Every field is checked where it is read. */
export type TestnetState = 'not_open' | 'unreachable' | 'waiting_faucet' | 'registering' | 'validator' | 'suspended' | 'exiting' | 'exited';
export type GardenSummary = { chain_id: string; name: string };
export type Status = {
  version: string; address: string; name?: string | null;
  testnet: { state: TestnetState; retry_at?: number | null };
  gardens: GardenSummary[]; current?: string | null; garden_running?: boolean; paused?: string | null;
};
export type Wallet = { address: string; balance?: unknown };
export type Testnet = { state: TestnetState; retry_at?: number | null; serve: boolean; balance?: unknown; chain_id?: number };
export type Post = { id: number; author: string; author_name?: string; title?: string; text?: string; object?: string; media_type?: string; time?: number; tags?: string[]; available?: boolean };
export type ChatSession = { session: string; parties: string[]; kind?: string };
export type Message = { from: string; text?: string; voice?: string; seq: number; mine: boolean };
export type Member = { address: string; name?: string | null; you: boolean; blocked: boolean };
export type Folder = { folder: number; name?: string; members?: number[] };
export type Settings = { start_on_boot: boolean; testnet: boolean; quota_bytes: number; wifi_only: boolean };
export type Usage = { quota_bytes: number; used_bytes: number };

const TESTNET_STATES: readonly TestnetState[] = ['not_open', 'unreachable', 'waiting_faucet', 'registering', 'validator', 'suspended', 'exiting', 'exited'];

/** A testnet state the app reported, or the honest default when it said something else. */
export function testnetState(value: unknown): TestnetState {
  return TESTNET_STATES.includes(value as TestnetState) ? (value as TestnetState) : 'unreachable';
}

/** A number the node wrote as a number or a decimal string, or null. */
export function amount(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return value;
  if (value && typeof value === 'object' && 'balance' in value) return amount((value as { balance: unknown }).balance);
  return null;
}

/** Posts from whatever list shape the node answered. */
export function posts(value: unknown): Post[] {
  const list = Array.isArray(value) ? value : (value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items) ? (value as { items: unknown[] }).items : []);
  return list.filter((p): p is Post => !!p && typeof p === 'object' && typeof (p as Post).author === 'string');
}

/** Bytes as hex, and back. */
export function toHex(bytes: Uint8Array): string { return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''); }
export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.replace(/^0x/, '');
  const out = new Uint8Array(new ArrayBuffer(clean.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(clean.slice(2 * i, 2 * i + 2), 16);
  return out;
}
/** `0x7c3a…e91f` */
export function short(address: string): string {
  const a = address.startsWith('0x') ? address : `0x${address}`;
  return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}
