/**
 * The main-thread proxy of the Garden core worker: one request id per call,
 * answers matched by id, and a clear error when the worker or the core
 * cannot start (for example under a page policy that blocks WebAssembly).
 */
import type { CoreAnswer, CoreRequest } from './core.worker.ts';
import { decodeOutputs, encodeInput, type Input, type Output } from './core.ts';

type Pending = { resolve: (value: Uint8Array | boolean) => void; reject: (error: Error) => void };
type Distribute<T> = T extends unknown ? Omit<T, 'id'> : never;

export class CoreClient {
  private worker: Worker;
  private next = 1;
  private pending = new Map<number, Pending>();
  constructor(worker?: Worker) {
    this.worker = worker ?? new Worker(new URL('./core.worker.ts', import.meta.url), { type: 'module', name: 'garden-core' });
    this.worker.onmessage = (event: MessageEvent<CoreAnswer>) => {
      const answer = event.data;
      const waiting = this.pending.get(answer.id);
      if (!waiting) return;
      this.pending.delete(answer.id);
      if (answer.ok) waiting.resolve(answer.value);
      else waiting.reject(new Error(answer.error));
    };
    this.worker.onerror = (event) => {
      const error = new Error(`The Garden core could not start: ${event.message || 'the worker failed'}.`);
      for (const waiting of this.pending.values()) waiting.reject(error);
      this.pending.clear();
    };
  }
  private call(request: Distribute<CoreRequest>, transfer: Transferable[] = []) {
    const id = this.next++;
    return new Promise<Uint8Array | boolean>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...request, id }, transfer);
    });
  }
  /** Feed one input to the core and get the outputs to execute, in order. */
  async handle(nowMs: number, input: Input): Promise<Output[]> {
    const bytes = encodeInput(input);
    const answer = await this.call({ call: 'handle', nowMs: Math.floor(nowMs), input: bytes }, [bytes.buffer]);
    if (!(answer instanceof Uint8Array)) throw new Error('The Garden core answered without outputs.');
    return decodeOutputs(answer);
  }
  /** The core's own reading of an invitation in any of its forms. */
  async parseInvite(text: string) { const answer = await this.call({ call: 'parseInvite', text }); if (!(answer instanceof Uint8Array)) throw new Error('The Garden core did not read the invitation.'); return answer; }
  /** Run the core's embedded vector anchors: true only when every one matches. */
  async selftest() { return (await this.call({ call: 'selftest' })) === true; }
  /** Strict, thresholded verification of a release manifest, done by the core. */
  async verifyRelease(manifest: Uint8Array, signatures: Uint8Array, keys: Uint8Array) { return (await this.call({ call: 'verifyRelease', manifest, signatures, keys })) === true; }
  close() { this.worker.terminate(); for (const waiting of this.pending.values()) waiting.reject(new Error('The Garden core was closed.')); this.pending.clear(); }
}
