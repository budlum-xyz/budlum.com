import { z } from 'zod';
import { decode64, hash } from './crypto.ts';
import { imageType } from './images.ts';
import { memberSchema, roomRecordSchema, validCertificate, validateEntry, validateInvitation } from './protocol.ts';
import { MAX_ENTRIES, MAX_IMAGE_BYTES, MAX_MEMBERS, type Entry, type Profile, type RoomRecord } from './types.ts';

export async function validateBackupContents(records: Map<string, unknown>, profile: Profile) {
  const rooms = new Map<string, RoomRecord>();
  const entries = new Map<string, Entry[]>();
  const assets = new Map<string, Uint8Array>();
  for (const [key, value] of records) {
    if (!key.startsWith('room:')) continue;
    const record = roomRecordSchema.parse(value);
    const invitation = await validateInvitation(record.invitation, false);
    if (key !== 'room:' + invitation.room.id || record.revoked.includes(invitation.room.owner)) throw new Error('The backup contains an invalid Garden.');
    if (record.certificate && !await validCertificate(record.certificate, invitation.room, profile.publicKey)) throw new Error('The backup membership could not be verified.');
    rooms.set(invitation.room.id, record);
  }
  for (const [key, value] of records) {
    if (key === '@profile' || key.startsWith('room:')) continue;
    const [kind, roomId, contentId] = key.split(':');
    const record = rooms.get(roomId);
    if (!record) throw new Error('The backup contains content without a Garden.');
    const room = record.invitation.room;
    if (kind === 'members') {
      const members = z.array(memberSchema).max(MAX_MEMBERS).parse(value);
      const seen = new Set<string>();
      for (const member of members) {
        if (seen.has(member.publicKey) || !await validCertificate(member.certificate, room, member.publicKey)) throw new Error('The backup contains an invalid member.');
        seen.add(member.publicKey);
      }
    } else if (kind === 'entry') {
      const entry = await validateEntry(value, room);
      if (entry.id !== contentId || (!entry.receipt && entry.payload.author !== profile.publicKey)) throw new Error('The backup contains an invalid message.');
      const saved = entries.get(roomId) || [];
      if (saved.length >= MAX_ENTRIES || (entry.receipt && (entry.receipt.sequence > record.sequence || saved.some((item) => item.receipt?.sequence === entry.receipt!.sequence)))) throw new Error('The backup sharing history is inconsistent.');
      saved.push(entry); entries.set(roomId, saved);
    } else if (kind === 'asset') {
      const asset = z.object({ bytes: z.string().max(Math.ceil(MAX_IMAGE_BYTES * 1.4)) }).strict().parse(value);
      const bytes = decode64(asset.bytes, MAX_IMAGE_BYTES);
      if (!imageType(bytes) || await hash(bytes) !== contentId) throw new Error('A backup image could not be verified.');
      assets.set(key, bytes);
    }
  }
  for (const [roomId, saved] of entries) for (const entry of saved) {
    const asset = entry.payload.asset;
    if (!asset) continue;
    const bytes = assets.get(`asset:${roomId}:${asset.hash}`);
    if (bytes && (bytes.length !== asset.size || imageType(bytes) !== asset.mime)) throw new Error('A backup image does not match its message.');
  }
}
