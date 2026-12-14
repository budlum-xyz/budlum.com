import type { ContentKind, DomainStatus, Genesis, Key, ValidatorStatus } from './chain.ts';

export type CipherBox = { v: 1; iv: string; data: string };
export type Profile = { id: string; name: string; publicKey: string };

/** A Garden saved on this device: what the invite named, and the genesis once a peer sent it. */
export type GardenRecord = {
  v: 2; chainId: string; genesisHash: string; token: string; peers: Key[];
  genesis: Genesis | null; title: string; joinedAt: number; updatedAt: number;
};
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type ConnectionState = 'connecting' | 'online' | 'offline' | 'error';
export type Membership = 'none' | 'joining' | 'waiting' | 'turned-away' | ValidatorStatus;

export type FeedEntry = {
  /** The publication transaction id. */
  id: string; contentId: string; kind: ContentKind; author: Key; name: string;
  size: number; mime: string; caption: string;
  stage: 'final' | 'pending'; height: number | null; index: number | null; time: number;
  text: string | null; replyTo: string | null; ready: boolean;
};
export type ValidatorView = {
  key: Key; name: string; status: ValidatorStatus; host: boolean; present: boolean;
  connected: boolean; joinedHeight: number; publishedBytes: number;
};
export type BlockTrace = {
  txId: string; stage: 'final' | 'pending'; kind: string; sender: Key; senderName: string; nonce: number;
  height?: number; round?: number; index?: number; hash?: string; parent?: string; proposer?: Key; proposerName?: string;
  timestamp?: number; stateRoot?: string; electorate?: number; needed?: number; signers?: { key: Key; name: string }[];
};
export type GardenSnapshot = {
  chainId: string; title: string; host: Key | null; me: Key; isHost: boolean;
  status: DomainStatus | 'Unknown'; chainStatus: DomainStatus | 'Unknown'; hostPresent: boolean;
  height: number; admission: 'direct' | 'host_approval' | null;
  connection: ConnectionState; rendezvous: 'connecting' | 'online' | 'offline' | 'taken';
  membership: Membership; validators: ValidatorView[]; connectedPeers: number;
  entries: FeedEntry[]; pending: number; transfer: number;
  storedBytes: number; error: string | null; notice: string | null;
};
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_TEXT_BYTES = 16 * 1024;
export const MAX_LOCAL_BYTES = 512 * 1024 * 1024;
