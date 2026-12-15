/**
 * The web host's event loop (src/garden/host/runtime.ts): each output kind
 * reaches exactly its executor, inputs reach the core in order, and the
 * follow-ups of a StoreThen run only after their operations were stored.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Runtime } from '../../src/garden/host/runtime.ts';

function harness(script) {
  const calls = [];
  const inputs = [];
  let step = 0;
  const core = { async handle(now, input) { inputs.push(input); return script[step++] ?? []; } };
  const record = (name) => (...args) => { calls.push([name, ...args]); };
  const executors = {
    send: record('send'), dial: record('dial'), signal: record('signal'), close: record('close'), event: record('event'), subscribe: record('subscribe'), publish: record('publish'),
    sign: async (message) => { calls.push(['sign', message]); return new Uint8Array(64).fill(7); },
    load: async (key) => { calls.push(['load', key]); return Uint8Array.of(1); },
    store: async (ops) => { calls.push(['store', ops.length]); },
    readSource: async (source, offset, len) => { calls.push(['readSource', source, offset, len]); return new Uint8Array(len); },
    http: async (endpoint) => { calls.push(['http', endpoint]); return { status: 200, body: Uint8Array.of(123) }; },
    timer: (at) => { calls.push(['timer', at]); },
    now: () => 1000,
  };
  return { runtime: new Runtime(core, executors), calls, inputs };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('garden_runtime_dispatches_each_output_to_exactly_its_executor', async () => {
  const outputs = [
    { kind: 'Send', peer: 1n, bytes: Uint8Array.of(1) }, { kind: 'Dial', key: new Uint8Array(32), contacts: new Uint8Array() },
    { kind: 'Signal', to: new Uint8Array(32), path: 1, envelope: Uint8Array.of(2) }, { kind: 'Close', peer: 1n, code: 3 },
    { kind: 'Event', event: Uint8Array.of(4) }, { kind: 'Subscribe', topic: new Uint8Array(32) }, { kind: 'Publish', topic: new Uint8Array(32), payload: Uint8Array.of(5) },
    { kind: 'Timer', atMs: 5000n }, { kind: 'Sign', request: 1n, message: new Uint8Array(32) }, { kind: 'Load', request: 2n, key: 'journal' },
    { kind: 'ReadSource', source: 3n, offset: 0n, len: 4 }, { kind: 'Http', request: 4n, endpoint: 'https://rpc.garden.test/', body: new Uint8Array() },
  ];
  const { runtime, calls, inputs } = harness([outputs]);
  await runtime.input({ kind: 'Tick' });
  await settle();
  assert.deepEqual(calls.map((call) => call[0]), ['send', 'dial', 'signal', 'close', 'event', 'subscribe', 'publish', 'timer', 'sign', 'load', 'readSource', 'http']);
  const answered = inputs.slice(1).map((input) => input.kind).sort();
  assert.deepEqual(answered, ['HttpResult', 'Loaded', 'Signed', 'SourceData']);
});

test('garden_runtime_runs_store_then_follow_ups_only_after_the_store_committed', async () => {
  const { runtime, calls, inputs } = harness([[{ kind: 'StoreThen', request: 9n, ops: [{ op: 'Put', key: 'journal', value: Uint8Array.of(1) }], then: [{ kind: 'Send', peer: 2n, bytes: Uint8Array.of(9) }] }]]);
  await runtime.input({ kind: 'Tick' });
  await settle();
  assert.deepEqual(calls.map((call) => call[0]), ['store', 'send']);
  assert.deepEqual(inputs.at(-1), { kind: 'Stored', request: 9n, ok: true });
});
