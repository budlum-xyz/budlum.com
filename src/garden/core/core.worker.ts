/**
 * The module worker that owns one Garden core (WebAssembly). It loads the
 * site's own `garden/core/garden_wasm_bg.wasm` (allowed by the page policy's
 * 'wasm-unsafe-eval' source and nothing else), and answers requests from
 * `client.ts`: `handle` passes GCE input bytes and a time to the core and
 * returns its GCE output bytes; `parseInvite` and `selftest` call the
 * stateless helpers. The worker holds no protocol logic of its own.
 */
type CoreModule = {
  default: (options: { module_or_path: Response | Promise<Response> | URL }) => Promise<unknown>;
  GardenCore: new () => { handle(nowMs: number, input: Uint8Array): Uint8Array; free(): void };
  parse_invite(text: string): Uint8Array;
  vectors_selftest(): boolean;
  verify_release_manifest(manifest: Uint8Array, signatures: Uint8Array, keys: Uint8Array): boolean;
};
export type CoreRequest =
  | { id: number; call: 'handle'; nowMs: number; input: Uint8Array }
  | { id: number; call: 'parseInvite'; text: string }
  | { id: number; call: 'selftest' }
  | { id: number; call: 'verifyRelease'; manifest: Uint8Array; signatures: Uint8Array; keys: Uint8Array };
export type CoreAnswer = { id: number; ok: true; value: Uint8Array | boolean } | { id: number; ok: false; error: string };

const scope = self as unknown as { postMessage(message: CoreAnswer, transfer?: Transferable[]): void; onmessage: ((event: MessageEvent<CoreRequest>) => void) | null; location: Location };
const base = new URL('../../garden/core/', scope.location.href.includes('/assets/') ? new URL('../garden/', scope.location.href) : scope.location.href);
let loaded: Promise<{ module: CoreModule; core: InstanceType<CoreModule['GardenCore']> }> | null = null;

function load() {
  loaded ??= (async () => {
    const url = new URL('garden_wasm.js', base).href;
    const module = await import(/* @vite-ignore */ url) as CoreModule;
    await module.default({ module_or_path: fetch(new URL('garden_wasm_bg.wasm', base)) });
    return { module, core: new module.GardenCore() };
  })();
  return loaded;
}

scope.onmessage = (event) => {
  const request = event.data;
  void (async () => {
    try {
      const { module, core } = await load();
      let value: Uint8Array | boolean;
      if (request.call === 'handle') {
        // The core takes integer milliseconds; a fractional or unsafe time is a host bug.
        if (!Number.isSafeInteger(request.nowMs) || request.nowMs < 0) throw new Error('The time given to the Garden core is not a whole number of milliseconds.');
        value = core.handle(request.nowMs, request.input);
      } else if (request.call === 'parseInvite') value = module.parse_invite(request.text);
      else if (request.call === 'verifyRelease') value = module.verify_release_manifest(request.manifest, request.signatures, request.keys);
      else value = module.vectors_selftest();
      scope.postMessage({ id: request.id, ok: true, value }, value instanceof Uint8Array ? [value.buffer] : []);
    } catch (cause) {
      scope.postMessage({ id: request.id, ok: false, error: cause instanceof Error ? cause.message : String(cause) });
    }
  })();
};
