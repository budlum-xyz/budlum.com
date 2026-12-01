import { z } from 'zod';
import { decode64, encode64, objectId, randomBytes, sign, verify, withoutSignature } from './crypto.ts';
import type { Certificate, ContentPayload, Entry, Invitation, Profile, PublicRoom } from './types.ts';
import { MAX_IMAGE_BYTES, MAX_MEMBERS, MAX_TEXT_BYTES } from './types.ts';

const publicKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const signature = z.string().regex(/^[A-Za-z0-9_-]{86}$/);
const id = z.string().regex(/^[a-f0-9]{32}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const timestamp = z.number().int().nonnegative().max(4102444800000);
export const nameSchema = z.string().trim().min(1).max(32).refine((value) => !/[\u0000-\u001f\u007f]/.test(value), 'Use a name without control characters.');
export const titleSchema = z.string().trim().min(1).max(64).refine((value) => !/[\u0000-\u001f\u007f]/.test(value));
export const roomSchema = z.object({ id, name: titleSchema, owner: publicKey, peerId: z.string().regex(/^gdn-[a-f0-9]{32}$/), createdAt: timestamp, invitationVersion: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict();
export const invitationSchema = z.object({ scope: z.literal('garden-web:invite'), v: z.literal(1), room: roomSchema, secret: publicKey, expiresAt: timestamp, signature }).strict();
export const certificateSchema = z.object({ scope: z.literal('garden-web:member'), v: z.literal(1), roomId: id, publicKey, issuedAt: timestamp, signature }).strict();
export const imageSchema = z.object({ hash: digest, size: z.number().int().positive().max(MAX_IMAGE_BYTES), mime: z.enum(['image/png', 'image/jpeg', 'image/webp']), name: z.string().min(1).max(100) }).strict();
export const payloadSchema = z.object({
  scope: z.literal('garden-web:content'), v: z.literal(1), roomId: id,
  kind: z.enum(['message', 'post', 'image']), author: publicKey, name: nameSchema,
  createdAt: timestamp, nonce: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  text: z.string().max(MAX_TEXT_BYTES), replyTo: digest.nullable(), asset: imageSchema.nullable(),
}).strict();
export const proposalSchema = z.object({ id: digest, payload: payloadSchema, signature, certificate: certificateSchema.nullable() }).strict();
export const receiptSchema = z.object({ scope: z.literal('garden-web:receipt'), v: z.literal(1), roomId: id, id: digest, sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), receivedAt: timestamp, signature }).strict();
export const entrySchema = proposalSchema.extend({ receipt: receiptSchema.nullable() }).strict();
export const memberSchema = z.object({ publicKey, name: nameSchema, online: z.boolean(), certificate: certificateSchema.nullable() }).strict();
export const roomRecordSchema = z.object({ invitation: invitationSchema, certificate: certificateSchema.nullable(), sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), updatedAt: timestamp, requireApproval: z.boolean(), revoked: z.array(publicKey).max(1024).refine((keys) => new Set(keys).size === keys.length) }).strict();
const helloBody = z.object({ scope: z.literal('garden-web:hello'), roomId: id, nonce: publicKey, peerId: z.string().min(1).max(100), publicKey, name: nameSchema }).strict();
const challengeBody = z.object({ scope: z.literal('garden-web:challenge'), roomId: id, nonce: publicKey, owner: publicKey, peerId: z.string().min(1).max(100) }).strict();
const rosterBody = z.object({ scope: z.literal('garden-web:roster'), roomId: id, members: z.array(memberSchema).max(MAX_MEMBERS), at: timestamp }).strict();
export const packetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('challenge'), body: challengeBody, signature }).strict(),
  z.object({ type: z.literal('hello'), body: helloBody, signature, invitation: invitationSchema, certificate: certificateSchema.nullable() }).strict(),
  z.object({ type: z.literal('welcome'), invitation: invitationSchema, certificate: certificateSchema, members: z.array(memberSchema).max(MAX_MEMBERS) }).strict(),
  z.object({ type: z.literal('roster'), body: rosterBody, signature }).strict(),
  z.object({ type: z.literal('proposal'), proposal: proposalSchema }).strict(),
  z.object({ type: z.literal('entry'), entry: entrySchema }).strict(),
  z.object({ type: z.literal('chunk'), hash: digest, index: z.number().int().nonnegative().max(100), count: z.number().int().positive().max(100), data: z.string().max(90000) }).strict(),
  z.object({ type: z.literal('asset-request'), hash: digest }).strict(),
  z.object({ type: z.literal('history'), before: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), limit: z.number().int().min(1).max(50) }).strict(),
  z.object({ type: z.literal('history-end') }).strict(),
  z.object({ type: z.literal('waiting') }).strict(),
  z.object({ type: z.literal('profile'), body: z.object({ scope: z.literal('garden-web:profile'), roomId: id, publicKey, name: nameSchema, at: timestamp }).strict(), signature }).strict(),
  z.object({ type: z.literal('room-update'), invitation: invitationSchema }).strict(),
  z.object({ type: z.literal('ping'), nonce: z.string().max(64) }).strict(),
  z.object({ type: z.literal('pong'), nonce: z.string().max(64) }).strict(),
  z.object({ type: z.literal('error'), message: z.string().min(1).max(200) }).strict(),
]);
export type Packet = z.infer<typeof packetSchema>;
export const cipherSchema = z.object({ v: z.literal(1), iv: z.string().length(16), data: z.string().max(400000) }).strict();

export async function makeInvitation(room: PublicRoom, secret: string, privateKey: CryptoKey): Promise<Invitation> {
  const body = { scope: 'garden-web:invite' as const, v: 1 as const, room, secret, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 };
  return { ...body, signature: await sign(body, privateKey) };
}
export async function validateInvitation(value: unknown, checkExpiry = true): Promise<Invitation> {
  const invitation = invitationSchema.parse(value);
  if (!await verify(withoutSignature(invitation), invitation.signature, invitation.room.owner)) throw new Error('This invitation could not be verified.');
  if (checkExpiry && invitation.expiresAt <= Date.now()) throw new Error('This invitation has expired. Ask the host for a new link.');
  return invitation;
}
export function invitationCode(invitation: Invitation) {
  return 'garden-web:' + encode64(new TextEncoder().encode(JSON.stringify(invitation)));
}
export function invitationURL(invitation: Invitation, baseURL: string) {
  return baseURL.split('#')[0] + '#invite=' + invitationCode(invitation).slice('garden-web:'.length);
}
export async function parseInvitation(input: string): Promise<Invitation> {
  let value = input.trim();
  if (value.length > 6000) throw new Error('This invitation is too long.');
  if (value.startsWith('budlum://') || value.startsWith('budlum-garden:')) throw new Error('This is an Android Garden invitation. Ask for a Garden Web invitation.');
  if (/^https?:\/\//.test(value)) {
    const url = new URL(value);
    value = new URLSearchParams(url.hash.slice(1)).get('invite') || '';
  } else if (value.startsWith('garden-web:')) value = value.slice('garden-web:'.length);
  try { return await validateInvitation(JSON.parse(new TextDecoder().decode(decode64(value, 4096)))); }
  catch (error) {
    if (error instanceof Error && /expired|verified/.test(error.message)) throw error;
    throw new Error('Paste a valid Garden Web invitation.');
  }
}
export async function makeCertificate(room: PublicRoom, key: string, signer: CryptoKey): Promise<Certificate> {
  const body = { scope: 'garden-web:member' as const, v: 1 as const, roomId: room.id, publicKey: key, issuedAt: Date.now() };
  return { ...body, signature: await sign(body, signer) };
}
export async function validCertificate(certificate: Certificate | null, room: PublicRoom, key: string): Promise<boolean> {
  if (key === room.owner) return certificate === null;
  const parsed = certificateSchema.safeParse(certificate);
  return Boolean(parsed.success && parsed.data.roomId === room.id && parsed.data.publicKey === key && await verify(withoutSignature(parsed.data), parsed.data.signature, room.owner));
}
export async function createProposal(room: PublicRoom, profile: Profile, privateKey: CryptoKey, certificate: Certificate | null, input: Pick<ContentPayload, 'kind' | 'text' | 'replyTo' | 'asset'>) {
  const payload: ContentPayload = { scope: 'garden-web:content', v: 1, roomId: room.id, author: profile.publicKey, name: profile.name, createdAt: Date.now(), nonce: encode64(randomBytes(16)), ...input };
  payloadSchema.parse(payload);
  return { id: await objectId(payload), payload, signature: await sign(payload, privateKey), certificate };
}
export async function validateEntry(value: unknown, room: PublicRoom, committed = false): Promise<Entry> {
  const entry = entrySchema.parse(value);
  if (entry.payload.roomId !== room.id || new TextEncoder().encode(entry.payload.text).length > MAX_TEXT_BYTES) throw new Error('Invalid message.');
  if (entry.payload.kind === 'image' ? !entry.payload.asset : Boolean(entry.payload.asset)) throw new Error('Invalid attachment.');
  if (!entry.payload.text.trim() && entry.payload.kind !== 'image') throw new Error('Empty message.');
  if (entry.id !== await objectId(entry.payload) || !await validCertificate(entry.certificate, room, entry.payload.author) || !await verify(entry.payload, entry.signature, entry.payload.author)) throw new Error('The message signature could not be verified.');
  if (committed && !entry.receipt) throw new Error('The message has not been shared yet.');
  if (entry.receipt && (entry.receipt.roomId !== room.id || entry.receipt.id !== entry.id || !await verify(withoutSignature(entry.receipt), entry.receipt.signature, room.owner))) throw new Error('Invalid sharing receipt.');
  return entry;
}
