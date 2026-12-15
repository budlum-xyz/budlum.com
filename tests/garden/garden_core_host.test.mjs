/**
 * The host side of the Garden core interface (Garden Protocol v4, sections
 * 5.1 and 5.20): inputs are framed canonically, outputs are read with every
 * bound checked before allocation, and nothing trails a value.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GceError, Reader, Writer, fromHex, toHex } from '../../src/garden/core/gce.ts';
import { decodeOutputs, encodeInput } from '../../src/garden/core/core.ts';

test('garden_gce_host_frames_inputs_little_endian_with_length_prefixes', () => {
  assert.equal(toHex(encodeInput({ kind: 'PeerFrame', peer: 7n, bytes: Uint8Array.of(1, 2, 3) })), '04' + '0700000000000000' + '03000000' + '010203');
  assert.equal(toHex(encodeInput({ kind: 'Tick' })), '02');
  assert.equal(toHex(encodeInput({ kind: 'Stored', request: 1n, ok: true })), '08' + '0100000000000000' + '01');
  assert.throws(() => encodeInput({ kind: 'PeerFrame', peer: 1n, bytes: new Uint8Array(16385) }), GceError);
});

test('garden_gce_host_refuses_trailing_bytes_and_noncanonical_forms', () => {
  assert.deepEqual(decodeOutputs(fromHex('01000000' + '0d' + '0100000000000000')), [{ kind: 'Timer', atMs: 1n }]);
  assert.throws(() => decodeOutputs(fromHex('01000000' + '0d' + '0100000000000000' + '00')), /trailing/);
  assert.throws(() => new Reader(Uint8Array.of(2)).bool(), /bool byte/);
  assert.throws(() => new Reader(Uint8Array.of(2)).option((reader) => reader.u8()), /option tag/);
  assert.throws(() => decodeOutputs(fromHex('01000000' + 'ff')), /unknown output/);
});

test('garden_gce_host_refuses_oversized_lengths_before_allocating', () => {
  assert.throws(() => decodeOutputs(fromHex('ffffffff')), /exceeds/);
  assert.throws(() => new Reader(fromHex('ffffff7f')).bytes(16), /exceeds the bound/);
  assert.throws(() => new Reader(fromHex('10000000')).bytes(64), /remain/);
  assert.throws(() => new Writer().text('a‮b', 10), /control or invisible/);
});

test('garden_gce_host_reads_store_then_with_its_operations_and_follow_ups', () => {
  const bytes = new Writer().u32(1).u8(7).u64(9n)
    .u32(2).u8(1).text('journal', 512).bytes(Uint8Array.of(5), 100).u8(3).text('snap/1/', 512)
    .u32(1).u8(13).u64(42n).finish();
  const [output] = decodeOutputs(bytes);
  assert.equal(output.kind, 'StoreThen');
  assert.deepEqual(output.ops, [{ op: 'Put', key: 'journal', value: Uint8Array.of(5) }, { op: 'DeletePrefix', prefix: 'snap/1/' }]);
  assert.deepEqual(output.then, [{ kind: 'Timer', atMs: 42n }]);
});
