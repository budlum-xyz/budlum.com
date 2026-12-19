/** What the Garden app's listener answers. Every field is checked where it is read. */
export type TestnetState = 'not_open' | 'unreachable' | 'waiting_faucet' | 'registering' | 'validator' | 'suspended' | 'exiting' | 'exited';
export type GardenSummary = { chain_id: string; name: string; members: number };
export type Status = { version: string; testnet: { state: TestnetState; retry_at?: number }; gardens: GardenSummary[]; current?: string };
export type Availability = 'readable' | 'unreachable' | 'lost';
export type Post = { id: string; author: string; author_name?: string; text?: string; file?: { name: string; size: number }; availability: Availability; time: number };
export type Chat = { session: string; with: string[]; names: string[]; waiting: boolean };
export type Message = { from: string; text: string; seq: number; mine: boolean };
export type Member = { address: string; name?: string; you: boolean; blocked: boolean };
export type List = { folder: string; name: string; posts: string[] };
export type Profile = { address: string; name?: string; posts: Post[] };
export type DataUse = { used_bytes: number; quota_bytes: number; readable: number; unreachable: number; lost: number };
export type NodeView = { height: number; peers: number; chain: string; relay: boolean };
export type Settings = { start_on_boot: boolean; testnet: boolean };

const TESTNET_STATES: readonly TestnetState[] = ['not_open', 'unreachable', 'waiting_faucet', 'registering', 'validator', 'suspended', 'exiting', 'exited'];

/** A testnet state the app reported, or the honest default when it said something else. */
export function testnetState(value: unknown): TestnetState {
  return TESTNET_STATES.includes(value as TestnetState) ? (value as TestnetState) : 'unreachable';
}
