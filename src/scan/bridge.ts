/**
 * The scan and the garden are two pages of one site. The garden's page is
 * with the user's app, and the app's node carries the testnet: so whatever the
 * scan wants to know of the chain it asks that page, inside this browser. The
 * secret the page has stays with it, and nothing is answered but what every
 * node of the testnet shows to everybody.
 */
import { call, isRenewed, LocalError, paired } from '../garden/local';
import type { NodeView, Status, Testnet } from '../garden/types';

const NAME = 'budlum-scan';
export type Chain = { net: Testnet; view: NodeView; /** Whether anything in the chain can be looked up, or only what was read last. */ whole: boolean };
export type Entry = { hash: string | null; from: string | null; to: string | null; amount: number | null; kind: string | null };
export type Found = ({ is: 'block'; number: number; hash: string | null; before: string | null; producer: string | null; at: number | null; transactions: Entry[] | number }) | ({ is: 'transaction' } & Entry) | { is: 'account'; address: string; balance: number | null };
type Asked = { ask: 'chain' | 'find'; id: number; what?: string }; type Said = { id: number; chain?: Chain | null; found?: Found | null } | { here: true };

/** The garden's page answers, as long as it is open and with the app. */
export function answerScans(): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined; const way = new BroadcastChannel(NAME); const say = (said: Said) => way.postMessage(said);
  way.onmessage = ({ data }: MessageEvent<Asked>) => {
    if (!paired() || typeof data?.id !== 'number') return;
    if (data.ask === 'chain') void Promise.all([call<Status>('status'), call<NodeView>('node', { garden: 'budlum' })]).then(([{ testnet }, view]) => say({ id: data.id, chain: { net: testnet, view: { ...view, blocks: view.blocks.map((one) => ({ ...one, producer: one.producer && { address: one.producer.address, name: null, about: '', avatar: null } })) }, whole: isRenewed() } }), () => say({ id: data.id, chain: null }));
    if (data.ask === 'find') void call<{ found: Found | null }>('scan', { what: String(data.what ?? '').slice(0, 80) }).then(({ found }) => say({ id: data.id, found }), (error) => { if (!(error instanceof LocalError)) return; say({ id: data.id, found: null }); });
  };
  say({ here: true }); return () => way.close();
}

/** The scan asks. Nobody answers when no garden is open in this browser. */
export class Asking {
  private readonly way = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(NAME); private readonly waits = new Map<number, (said: { chain?: Chain | null; found?: Found | null } | null) => void>(); private numbered = Math.floor(Math.random() * 1e9);
  constructor(onHere: () => void) { if (this.way) this.way.onmessage = ({ data }: MessageEvent<Said>) => { if ('here' in data) { onHere(); return; } const one = this.waits.get(data.id); this.waits.delete(data.id); one?.(data); }; }
  private ask(what: Omit<Asked, 'id'>, long: number) { return new Promise<{ chain?: Chain | null; found?: Found | null } | null>((resolve) => { if (!this.way) { resolve(null); return; } const id = ++this.numbered; this.waits.set(id, resolve); this.way.postMessage({ ...what, id }); window.setTimeout(() => { if (this.waits.delete(id)) resolve(null); }, long); }); }
  async chain(): Promise<Chain | null> { return (await this.ask({ ask: 'chain' }, 6000))?.chain ?? null; }
  async find(what: string): Promise<Found | null> { return (await this.ask({ ask: 'find', what }, 9000))?.found ?? null; }
  end() { this.way?.close(); }
}
