/** What the app answers, as the page reads it. */
export type Media = { object: string; type: string; width: number; height: number; name?: string; bytes: number; /** It is still with whoever shared it, and comes when it is opened. */ away?: boolean };
export type Person = { address: string; name: string | null; nick?: string | null; about: string; avatar: Media | null };
export type Way = 'near' | 'direct' | 'relay';
export type Member = Person & { you: boolean; here: boolean; /** The how manieth they came to the garden. It stays theirs. */ seat?: number | null; way?: Way | null; blocked?: boolean; pinned?: boolean; /** What they are called is on its way into the garden. */ growing?: boolean };

export type Marks = { sum: number; count: number; mine: number; /** Whether this user gave anything: a nought can be given as well. */ given?: boolean };
export type Post = {
  id: number; object: string; author: Person; mine: boolean; at: number; title: string; text: string; media: Media[]; lists: number[]; marks: Marks; words: number;
};
/** Something this user shared that is still on its way into the garden. */
export type Pending = { pending: string; author: Person; mine: true; at: number; title: string; text: string; media: Media[]; step: number; steps: number; failed: string | null; detail: string | null };
export type Posts = { posts: Post[]; pending?: Pending[]; more: boolean; unread: number; member?: Member; members?: Member[] };
export type Word = { id?: number; pending?: string; author: Person; mine: boolean; at: number; to: number | null; text: string; failed?: string | null };

export type List = { id: number; name: string; count: number; posts: number[]; cover: Media | null };
export type GrowingList = { pending: string; name: string; failed: string | null };

export type Last = { at: number; /** What this app cannot open says so: `later`. */ kind: 'text' | 'voice' | 'image' | 'file' | 'later'; text: string; mine: boolean };
/** The last word of a group, and whose it is. */
export type Said = Last & { from: Person | null };
export type Chat = { session: string; with: Person[]; last: Last | null; unread: number; waiting: number; muted_until: number; marked: boolean; pinned: boolean };
export type Message = { id: string; /** Where it stands, which stays when a chat has another first session and its messages other names. */ place?: string; sender: string; mine: boolean; at: number; kind: Last['kind']; text: string; type: string; bytes: number; /** It is a file, and there is nothing in it. */ empty?: boolean; object?: string | null; away?: boolean; to?: string | null; waiting: boolean; /** In which session it stands: a group has had another one for everybody who came or went. */ session: string };
export type Conversation = { session?: string; with: (Person & { here?: boolean })[]; messages: Message[]; muted_until?: number };
/** Somebody rings, as the app tells it. */
export type Ringing = { session: string; from: string; with: string[]; video: boolean; /** The whole group is called, however many of it are there. */ group?: boolean; at: number };
/** Something that was said, found by its words. */
export type Heard = { session: string; group: boolean; with: Person[]; message: Message };
/** A person in a call. */
export type Party = Pick<Person, 'address'> & Partial<Person>;

export type Testnet = { state: string; retry_at: number | null; serve: boolean; chain_id: string; height: number | null; members: number | null; here: number | null; month: string | null };
export type Wide = { around: number; relays: number; reachable: boolean };
export type Settings = { start_on_boot: boolean; wifi_only: boolean; testnet: boolean; quota_bytes: number; theme: string | null; language: string | null };
export type Garden = { state: 'starting' | 'joining' | 'open'; height: number | null; here: number; members: number; join_refused: string | null; me: Person };
/** A garden of this phone. What comes after `serve` is known while its node runs here, whether it is open or not. */
export type GardenLine = { chain_id: string; name: string; /** Whether this phone is one of its validators. */ serve: boolean; runs?: boolean; state?: Garden['state'] | null; members?: number | null; here?: number | null; people?: { address: string; here: boolean }[]; /** In how many chats something new was said. */ news?: number; /** What was said last to everybody, how much of it is new, and until when it says nothing. */ said?: Said | null; unread?: number; muted_until?: number; /** How much was shared in it. */ posts?: number };
export type Status = {
  version: string; address: string; testnet: Testnet; gardens: GardenLine[]; current: string | null; garden: Garden | null;
  settings: Settings; wide: Wide | null; paused: string | null; trouble: string | null;
  /** The land all wallets of the testnet share, while this device carries it. An app from before says nothing of one. */ land?: { chain_id: string; month: string; /** How far its chain was read. */ read: number | null; /** In how many chats something new was said there. */ news: number } | null;
};
export type Invite = { invite: string; /** The short code by which another phone finds it: an app that knows none says none. */ code?: string | null; expires_at: number; uses: number };
export type Block = { number: number; hash: string | null; producer: Person | null; at: number | null; transactions: number };
export type NodeView = { height: number | null; here: number; members: number; records: number; blocks: Block[] };
