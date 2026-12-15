/**
 * The web host's event loop (Garden Protocol v4, section 5.20): it turns
 * network, storage, timer and page events into core `Input`s, one at a
 * time and in order, and executes the `Output`s the core returns. It holds
 * no protocol logic: what is valid, final or due is decided by the core.
 *
 * Executors are injected, so a test can check that every output kind
 * reaches exactly its executor and that `StoreThen` follow-ups run only
 * after their operations were stored.
 */
import type { Input, Output, StoreOp } from '../core/core.ts';

export const HTTP_TIMEOUT_MS = 15_000;
export const MAX_HTTP_ANSWER = 64 * 1024;

export type Core = { handle(nowMs: number, input: Input): Promise<Output[]> };
export type Executors = {
  send(peer: bigint, bytes: Uint8Array): void;
  dial(key: Uint8Array, contacts: Uint8Array): void;
  signal(to: Uint8Array, path: 1 | 2 | 3, envelope: Uint8Array): void;
  close(peer: bigint, code: number): void;
  sign(message: Uint8Array): Promise<Uint8Array>;
  load(key: string): Promise<Uint8Array | null>;
  store(ops: StoreOp[]): Promise<void>;
  readSource(source: bigint, offset: bigint, len: number): Promise<Uint8Array>;
  event(event: Uint8Array): void;
  subscribe(topic: Uint8Array): void;
  publish(topic: Uint8Array, payload: Uint8Array): void;
  http(endpoint: string, body: Uint8Array): Promise<{ status: number; body: Uint8Array }>;
  timer(atMs: number, wake: () => void): void;
  now(): number;
};

export class Runtime {
  private chain: Promise<void> = Promise.resolve();
  private stopped = false;
  private readonly core: Core;
  private readonly run: Executors;
  constructor(core: Core, executors: Executors) { this.core = core; this.run = executors; }

  /** Queue one input; inputs reach the core strictly in the order they were given. */
  input(input: Input): Promise<void> {
    const next = this.chain.then(async () => {
      if (this.stopped) return;
      const outputs = await this.core.handle(this.run.now(), input);
      for (const output of outputs) await this.execute(output);
    });
    this.chain = next.catch(() => undefined);
    return next;
  }
  stop() { this.stopped = true; }

  private async execute(output: Output): Promise<void> {
    switch (output.kind) {
      case 'Send': this.run.send(output.peer, output.bytes); return;
      case 'Dial': this.run.dial(output.key, output.contacts); return;
      case 'Signal': this.run.signal(output.to, output.path, output.envelope); return;
      case 'Close': this.run.close(output.peer, output.code); return;
      case 'Sign': {
        const { request } = output;
        void this.run.sign(output.message).then((sig) => this.input({ kind: 'Signed', request, sig }));
        return;
      }
      case 'Load': {
        const { request } = output;
        void this.run.load(output.key).then((value) => this.input({ kind: 'Loaded', request, value }), () => this.input({ kind: 'Loaded', request, value: null }));
        return;
      }
      case 'StoreThen': {
        // Durable first: the follow-ups (a vote to send, a block to announce) run only once the store committed.
        let ok = true;
        try { await this.run.store(output.ops); } catch { ok = false; }
        if (ok) for (const then of output.then) await this.execute(then);
        void this.input({ kind: 'Stored', request: output.request, ok });
        return;
      }
      case 'ReadSource': {
        const { source, offset } = output;
        void this.run.readSource(source, offset, output.len).then((bytes) => this.input({ kind: 'SourceData', source, offset, bytes }));
        return;
      }
      case 'Event': this.run.event(output.event); return;
      case 'Subscribe': this.run.subscribe(output.topic); return;
      case 'Publish': this.run.publish(output.topic, output.payload); return;
      case 'Http': {
        const { request } = output;
        void this.run.http(output.endpoint, output.body).then(
          (answer) => this.input({ kind: 'HttpResult', request, status: answer.status, body: answer.body }),
          () => this.input({ kind: 'HttpResult', request, status: 0, body: new Uint8Array() }),
        );
        return;
      }
      case 'Timer': this.run.timer(Number(output.atMs), () => { void this.input({ kind: 'Tick' }); }); return;
    }
  }
}

/** `Output::Http` on the web: a JSON-RPC POST with a 15 s timeout and a 64 KiB answer cap. */
export async function httpPost(endpoint: string, body: Uint8Array): Promise<{ status: number; body: Uint8Array }> {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('A Budlum RPC endpoint is an https:// address.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body as Uint8Array<ArrayBuffer>, signal: controller.signal, credentials: 'omit', redirect: 'error' });
    const reader = response.body?.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_HTTP_ANSWER) { controller.abort(); throw new Error('The Budlum RPC answer is larger than 64 KiB.'); }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return { status: response.status, body: out };
  } finally {
    clearTimeout(timer);
  }
}
