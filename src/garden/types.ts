export type CipherBox = { v: 1; iv: string; data: string };
export type Profile = { id: string; name: string; publicKey: string };
export type PublicRoom = { id: string; name: string; owner: string; peerId: string; createdAt: number; invitationVersion: number };
export type Invitation = { scope: 'garden-web:invite'; v: 1; room: PublicRoom; secret: string; expiresAt: number; signature: string };
export type Certificate = { scope: 'garden-web:member'; v: 1; roomId: string; publicKey: string; issuedAt: number; signature: string };
export type Member = { publicKey: string; name: string; online: boolean; certificate: Certificate | null };
export type RoomRecord = { invitation: Invitation; certificate: Certificate | null; sequence: number; updatedAt: number; requireApproval: boolean; revoked: string[] };
export type ImageAsset = { hash: string; size: number; mime: 'image/png' | 'image/jpeg' | 'image/webp'; name: string };
export type ContentPayload = {
  scope: 'garden-web:content'; v: 1; roomId: string; kind: 'message' | 'post' | 'image';
  author: string; name: string; createdAt: number; nonce: string;
  text: string; replyTo: string | null; asset: ImageAsset | null;
};
export type Proposal = { id: string; payload: ContentPayload; signature: string; certificate: Certificate | null };
export type Receipt = { scope: 'garden-web:receipt'; v: 1; roomId: string; id: string; sequence: number; receivedAt: number; signature: string };
export type Entry = Proposal & { receipt: Receipt | null };
export type ConnectionState = 'connecting' | 'online' | 'offline' | 'waiting' | 'error';
export type GardenSnapshot = {
  room: PublicRoom; role: 'host' | 'member'; connection: ConnectionState;
  entries: Entry[]; members: Member[]; assetReady: string[];
  requests: { peerId: string; publicKey: string; name: string }[];
  error: string | null; notice: string | null; transfer: number;
};
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_TEXT_BYTES = 16 * 1024;
export const MAX_LOCAL_BYTES = 48 * 1024 * 1024;
export const MAX_ENTRIES = 3000;
export const MAX_MEMBERS = 32;
export const CHUNK_BYTES = 48 * 1024;
