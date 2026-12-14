import type { ContentKind, DomainStatus, Genesis, Key, ValidatorStatus } from './chain.ts';
import type { Invite } from './invite.ts';

/** The Garden this device belongs to: what the invite named, and the genesis once a peer sent it. */
export type GardenRecord = {
  v: 3; chainId: string; genesisHash: string; token: string;
  /** The record this device joined with; null for the host. */
  invite: Invite | null;
  peers: Key[]; relays: string[];
  genesis: Genesis | null; title: string; joinedAt: number; updatedAt: number;
  /** When this device last heard from another member, or created the Garden. */
  lastContact: number;
};
export type ConnectionState = 'connecting' | 'online' | 'offline' | 'error';
export type Membership = 'none' | 'joining' | 'waiting' | 'turned-away' | 'refused' | ValidatorStatus;

export type FeedEntry = {
  /** The publication transaction id. */
  id: string; contentId: string; kind: ContentKind; author: Key; name: string; size: number;
  stage: 'final' | 'pending'; height: number | null; index: number | null; time: number;
  text: string | null; caption: string | null; mime: string | null; replyTo: string | null;
  /** Whether the content has been opened on this device. */
  ready: boolean;
};
export type ValidatorView = {
  key: Key; name: string; status: ValidatorStatus; host: boolean; present: boolean;
  connected: boolean; joinedHeight: number; publishedBytes: number; audits: { passed: number; failed: number };
};
export type BlockTrace = {
  txId: string; stage: 'final' | 'pending'; kind: string; sender: Key; senderName: string; nonce: number;
  height?: number; round?: number; index?: number; hash?: string; parent?: string; proposer?: Key; proposerName?: string;
  timestamp?: number; stateRoot?: string; electorate?: number; needed?: number; signers?: { key: Key; name: string }[];
};
export type Counters = { heldSymbols: number; executedBlocks: number; servedSymbols: number };
export type StorageView = { objects: number; recipes: number; heldSymbols: number; usedBytes: number; quotaBytes: number; repairing: number; staging: number };
export type GardenSnapshot = {
  chainId: string; title: string; host: Key | null; me: Key; isHost: boolean;
  status: DomainStatus | 'Unknown'; chainStatus: DomainStatus | 'Unknown'; hostPresent: boolean;
  height: number; admission: 'direct' | 'host_approval' | null;
  connection: ConnectionState; rendezvous: 'connecting' | 'online' | 'offline' | 'taken' | 'off';
  membership: Membership; refusal: string | null; validators: ValidatorView[]; connectedPeers: number;
  entries: FeedEntry[]; pending: number; transfer: number;
  counters: Counters; storage: StorageView; metered: boolean;
  error: string | null; notice: string | null;
};
