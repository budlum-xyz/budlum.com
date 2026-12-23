/** What the app answers. The shapes are those of garden/ffi/src/methods.rs and life.rs. */
export type Media = { object: string; type: string; width: number; height: number; name?: string; bytes: number };
export type Person = { address: string; name: string | null; about: string; avatar: Media | null };
export type Member = Person & { you: boolean; here: boolean; blocked: boolean; pinned: boolean; member?: boolean };
export type Party = Person & { here: boolean };

export type GardenState = {
  state: 'starting' | 'joining' | 'open'; height: number | null; here: number; members: number; join_refused: string | null; me: Person;
};
export type Testnet = 'not_open' | 'unreachable' | 'waiting_faucet' | 'registering' | 'validator' | 'suspended' | 'exiting' | 'exited' | 'off' | 'error';
export type Status = {
  version: string; address: string; testnet: { state: Testnet; retry_at: number | null };
  gardens: { chain_id: string; name: string }[]; current: string | null; garden: GardenState | null; paused: string | null; trouble: string | null;
};

export type Post = { id: number; object: string; author: Person; mine: boolean; at: number; text: string; media: Media[]; lists: number[] };
export type Pending = {
  pending: string; author: Person; mine: true; at: number; text: string; media: (Media & { upload: string })[]; step: number; steps: number; failed: string | null; detail: string | null;
};
export type Posts = { posts: Post[]; more: boolean; unread: number; pending?: Pending[]; member?: Member; members?: Member[]; q?: string };
export type List = { id: number; name: string; count: number; posts: number[]; cover: Media | null };
/** A list whose record is on its way into the garden. */
export type GrowingList = { pending: string; name: string; failed: string | null };

export type Message = { id: string; sender: string; mine: boolean; at: number; kind: 'text' | 'voice' | 'image' | 'file'; text: string; type: string; bytes: number; waiting: boolean };
export type Chat = {
  session: string; with: Party[]; last: { at: number; kind: Message['kind']; text: string; mine: boolean } | null; unread: number; waiting: number; muted_until: number; marked: boolean;
};
export type Conversation = { session: string; with: Party[]; messages: Message[] };

export type Block = { number: number; hash: string; producer: Person | null; at: number | null; transactions: number };
export type Node = { height: number; here: number; members: number; records: number; blocks: Block[] };
export type Invite = { invite: string; expires_at: number; uses: number };
export type Settings = { start_on_boot: boolean; wifi_only: boolean; testnet: boolean; quota_bytes: number; browsers: { id: string; name: string; since: number }[] };
export type Wallet = { address: string; balance: number | string | null };
