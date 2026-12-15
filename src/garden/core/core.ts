/**
 * The host's view of the Garden core's sans-IO interface (Garden Protocol v4,
 * section 5.20): typed `Input`s the host encodes and the `Output`s it
 * executes, as GCE bytes. Nothing here decides validity or consensus: the
 * core verifies every signature and every input; the host only carries bytes
 * between the core, the network, storage, timers and the page.
 */
import { GceError, Reader, Writer } from './gce.ts';

export const MAX_FRAME_BYTES = 16384;
export const MAX_SOURCE_CHUNK = 1048576;
export const MAX_SIGNAL_BYTES = 20480;
export const MAX_HTTP_BYTES = 65536;
export const MAX_SIGN_BYTES = 4096;
export const MAX_FINGERPRINT = 200;

export type Input =
  | { kind: 'Start'; identity: Uint8Array; entropy: Uint8Array; persisted: Uint8Array | null }
  | { kind: 'Tick' }
  | { kind: 'PeerUp'; peer: bigint; initiator: boolean; localFingerprint: string; remoteFingerprint: string }
  | { kind: 'PeerFrame'; peer: bigint; bytes: Uint8Array }
  | { kind: 'PeerDown'; peer: bigint }
  | { kind: 'Signed'; request: bigint; sig: Uint8Array }
  | { kind: 'Loaded'; request: bigint; value: Uint8Array | null }
  | { kind: 'Stored'; request: bigint; ok: boolean }
  | { kind: 'Command'; command: Uint8Array }
  | { kind: 'SourceData'; source: bigint; offset: bigint; bytes: Uint8Array }
  | { kind: 'Rendezvous'; topic: Uint8Array; payload: Uint8Array }
  | { kind: 'NetworkChanged' }
  | { kind: 'Entropy'; bytes: Uint8Array }
  | { kind: 'HttpResult'; request: bigint; status: number; body: Uint8Array };

const INPUT_TAGS = { Start: 1, Tick: 2, PeerUp: 3, PeerFrame: 4, PeerDown: 5, Signed: 6, Loaded: 7, Stored: 8, Command: 9, SourceData: 10, Rendezvous: 11, NetworkChanged: 12, Entropy: 13, HttpResult: 14 } as const;

/** The GCE bytes of one input. `Command` carries bytes the core's own command encoder produced. */
export function encodeInput(input: Input): Uint8Array {
  const writer = new Writer().u8(INPUT_TAGS[input.kind]);
  switch (input.kind) {
    case 'Start': writer.fixed(input.identity, 32).fixed(input.entropy, 32).option(input.persisted, (w, value) => w.bytes(value, 0xffffffff)); break;
    case 'PeerUp': writer.u64(input.peer).bool(input.initiator).text(input.localFingerprint, MAX_FINGERPRINT).text(input.remoteFingerprint, MAX_FINGERPRINT); break;
    case 'PeerFrame': writer.u64(input.peer).bytes(input.bytes, MAX_FRAME_BYTES); break;
    case 'PeerDown': writer.u64(input.peer); break;
    case 'Signed': writer.u64(input.request).fixed(input.sig, 64); break;
    case 'Loaded': writer.u64(input.request).option(input.value, (w, value) => w.bytes(value, 0xffffffff)); break;
    case 'Stored': writer.u64(input.request).bool(input.ok); break;
    case 'Command': return concat(Uint8Array.of(INPUT_TAGS.Command), input.command);
    case 'SourceData': writer.u64(input.source).u64(input.offset).bytes(input.bytes, MAX_SOURCE_CHUNK); break;
    case 'Rendezvous': writer.fixed(input.topic, 32).bytes(input.payload, MAX_SIGNAL_BYTES); break;
    case 'Entropy': writer.fixed(input.bytes, 32); break;
    case 'HttpResult': writer.u64(input.request).u16(input.status).bytes(input.body, MAX_HTTP_BYTES); break;
    case 'Tick': case 'NetworkChanged': break;
  }
  return writer.finish();
}

/** A store operation of `StoreThen`, executed atomically by the host store. */
export type StoreOp = { op: 'Put'; key: string; value: Uint8Array } | { op: 'Delete'; key: string } | { op: 'DeletePrefix'; prefix: string };

export type Output =
  | { kind: 'Send'; peer: bigint; bytes: Uint8Array }
  | { kind: 'Dial'; key: Uint8Array; contacts: Uint8Array }
  | { kind: 'Signal'; to: Uint8Array; path: 1 | 2 | 3; envelope: Uint8Array }
  | { kind: 'Close'; peer: bigint; code: number }
  | { kind: 'Sign'; request: bigint; message: Uint8Array }
  | { kind: 'Load'; request: bigint; key: string }
  | { kind: 'StoreThen'; request: bigint; ops: StoreOp[]; then: Output[] }
  | { kind: 'ReadSource'; source: bigint; offset: bigint; len: number }
  | { kind: 'Event'; event: Uint8Array }
  | { kind: 'Subscribe'; topic: Uint8Array }
  | { kind: 'Publish'; topic: Uint8Array; payload: Uint8Array }
  | { kind: 'Http'; request: bigint; endpoint: string; body: Uint8Array }
  | { kind: 'Timer'; atMs: bigint };

const MAX_OUTPUTS = 4096;
const MAX_STORE_OPS = 4096;
const MAX_KEY = 512;

function readStoreOp(reader: Reader): StoreOp {
  const tag = reader.u8();
  if (tag === 1) return { op: 'Put', key: reader.text(MAX_KEY), value: reader.bytes(0xffffffff) };
  if (tag === 2) return { op: 'Delete', key: reader.text(MAX_KEY) };
  if (tag === 3) return { op: 'DeletePrefix', prefix: reader.text(MAX_KEY) };
  throw new GceError(`unknown store operation ${tag}`);
}

function readOutput(reader: Reader, depth = 0): Output {
  const tag = reader.u8();
  switch (tag) {
    case 1: return { kind: 'Send', peer: reader.u64(), bytes: reader.bytes(MAX_FRAME_BYTES) };
    case 2: return { kind: 'Dial', key: reader.fixed(32), contacts: reader.bytes(MAX_SIGNAL_BYTES) };
    case 3: {
      const to = reader.fixed(32);
      const path = reader.u8();
      if (path < 1 || path > 3) throw new GceError(`unknown signal path ${path}`);
      return { kind: 'Signal', to, path: path as 1 | 2 | 3, envelope: reader.bytes(MAX_SIGNAL_BYTES) };
    }
    case 4: return { kind: 'Close', peer: reader.u64(), code: reader.u16() };
    case 5: return { kind: 'Sign', request: reader.u64(), message: reader.bytes(MAX_SIGN_BYTES) };
    case 6: return { kind: 'Load', request: reader.u64(), key: reader.text(MAX_KEY) };
    case 7: {
      if (depth > 0) throw new GceError('a StoreThen may not nest another StoreThen');
      const request = reader.u64();
      const ops = reader.vec(MAX_STORE_OPS, readStoreOp);
      const then = reader.vec(MAX_OUTPUTS, (inner) => readOutput(inner, depth + 1));
      return { kind: 'StoreThen', request, ops, then };
    }
    case 8: return { kind: 'ReadSource', source: reader.u64(), offset: reader.u64(), len: reader.u32() };
    case 9: return { kind: 'Event', event: reader.bytes(0xffffffff) };
    case 10: return { kind: 'Subscribe', topic: reader.fixed(32) };
    case 11: return { kind: 'Publish', topic: reader.fixed(32), payload: reader.bytes(MAX_SIGNAL_BYTES) };
    case 12: return { kind: 'Http', request: reader.u64(), endpoint: reader.text(200), body: reader.bytes(MAX_HTTP_BYTES) };
    case 13: return { kind: 'Timer', atMs: reader.u64() };
    default: throw new GceError(`unknown output ${tag}`);
  }
}

/** The outputs of one `handle` call: a GCE `Vec<Output>`, nothing after it. */
export function decodeOutputs(bytes: Uint8Array): Output[] {
  const reader = new Reader(bytes);
  const outputs = reader.vec(MAX_OUTPUTS, (inner) => readOutput(inner));
  reader.end();
  return outputs;
}

function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}
