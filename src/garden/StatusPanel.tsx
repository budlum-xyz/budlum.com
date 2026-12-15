import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, CircleDashed, Download, LogOut, QrCode, RefreshCw, XCircle } from 'lucide-react';
import type { GardenNode } from './node';
import type { GardenSnapshot } from './types';
import type { Invite } from './invite';
import { JoinPanel } from './RoomDialogs';
import { partCounts } from './bud/index';
import { readDomain, type DomainView } from './settlement';
import { runSelfTest, type SelfTestStep } from './selftest';
import { setDeviceName } from './vault';
import { ErrorNotice, Spinner, SuccessNotice, bytesLabel, download, friendly } from './components';

export function SelfTestList({ steps }: { steps: SelfTestStep[] }) {
  return <ul className="gd-selftest" aria-label="Device self-test">{steps.map((step) => <li key={step.id} data-step={step.id} data-ok={step.ok === null ? 'running' : String(step.ok)}>
    {step.ok === null ? <CircleDashed size={16} /> : step.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}<strong>{step.label}</strong><span>{step.detail || 'Running…'}</span>
  </li>)}</ul>;
}

/** The status screen: what this validator does, keeps and serves, and its link to Budlum. */
export function StatusPanel({ node, snapshot, onLeave, onPair, name, onName, onSwitch }: { node: GardenNode; snapshot: GardenSnapshot; onLeave: () => void; onPair: () => void; name: string; onName: (name: string) => void; onSwitch: (invite: Invite) => Promise<void> }) {
  const [steps, setSteps] = useState<SelfTestStep[]>([]);
  const [testing, setTesting] = useState(false);
  const [draft, setDraft] = useState(name);
  const [saved, setSaved] = useState(false);
  const [endpoint, setEndpoint] = useState('');
  const [domain, setDomain] = useState<DomainView | null>(null);
  const [error, setError] = useState('');
  const [rendezvous, setRendezvous] = useState(node.rendezvous);
  const [rendezvousDraft, setRendezvousDraft] = useState('');
  const chooseRendezvous = (next: string[]) => {
    setError('');
    void node.setRendezvous(next).then(() => { setRendezvous(node.rendezvous); setRendezvousDraft(''); }, (cause) => setError(friendly(cause)));
  };
  const [parts, setParts] = useState(partCounts());
  useEffect(() => { const timer = setInterval(() => setParts(partCounts()), 2000); return () => clearInterval(timer); }, []);
  const test = async () => { setTesting(true); try { await runSelfTest(setSteps); } finally { setTesting(false); } };
  const rename = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setSaved(false);
    try { onName(await setDeviceName(draft)); setSaved(true); } catch (cause) { setError(friendly(cause)); }
  };
  const exportSettlement = async () => {
    setError('');
    try { download(new Blob([JSON.stringify(await node.settlement(), null, 2)], { type: 'application/json' }), `garden-${snapshot.chainId}-budlum.json`); }
    catch (cause) { setError(friendly(cause)); }
  };
  const check = async (event: FormEvent) => {
    event.preventDefault(); setError(''); setDomain(null);
    const state = node.state;
    if (!state) return;
    try { setDomain(await readDomain(endpoint, state.genesis, state.genesisHash)); } catch (cause) { setError(friendly(cause)); }
  };
  const storage = snapshot.storage;
  return <div className="gd-settings"><div className="gd-settings-content">
    <h2>This validator</h2>
    <div className="gd-settings-card"><dl className="gd-trace" aria-label="Validator counters">
      <dt>Status</dt><dd>{snapshot.membership === 'Active' ? 'Active validator' : snapshot.membership}</dd>
      <dt>Blocks executed here</dt><dd data-counter="executed">{snapshot.counters.executedBlocks}</dd>
      <dt>Symbols held</dt><dd data-counter="held">{snapshot.counters.heldSymbols}</dd>
      <dt>Symbols served</dt><dd data-counter="served">{snapshot.counters.servedSymbols}</dd>
      <dt>Objects in the Garden</dt><dd>{storage.objects} · {storage.recipes} recipes here</dd>
      <dt>Storage</dt><dd>{bytesLabel(storage.usedBytes)} of {bytesLabel(storage.quotaBytes)}{storage.staging ? ` · ${storage.staging} uploads waiting for their holders` : ''}{storage.repairing ? ` · repairing ${storage.repairing}` : ''}</dd>
      <dt>Network</dt><dd>{snapshot.metered ? 'Metered: serving is limited' : 'Unmetered'} · {snapshot.connectedPeers} peers connected</dd>
    </dl></div>
    <div className="gd-settings-card"><h3>Connections</h3>
      <p className="gd-small">Members connect device to device. No helper is used unless the members choose one: members already connected introduce each other, and two devices can always pair directly by QR code. A rendezvous you add here introduces devices by their signed keys; it learns their network addresses and when they are online, never content or the Garden key.</p>
      {rendezvous.length ? <ul className="gd-helper-list">{rendezvous.map((relay) => <li key={relay}><code>{relay}</code> <button className="gd-button gd-button--secondary" aria-label={`Stop using ${relay}`} onClick={() => chooseRendezvous(rendezvous.filter((item) => item !== relay))}>Remove</button></li>)}</ul> : <p className="gd-small">No rendezvous: nothing leaves this device for a server.</p>}
      <label className="gd-field"><span>Rendezvous address</span><input aria-label="Rendezvous address" placeholder="peerjs://[host]/[path]?key=[key]" value={rendezvousDraft} onChange={(event) => setRendezvousDraft(event.target.value)} /></label>
      <button className="gd-button gd-button--secondary" disabled={!rendezvousDraft.trim()} onClick={() => chooseRendezvous([...rendezvous, rendezvousDraft])}>Use this rendezvous</button>
      <button className="gd-button gd-button--secondary" onClick={onPair}><QrCode size={16} />Pair directly</button>
    </div>
    <div className="gd-settings-card"><h3>Device self-test</h3>
      {steps.length ? <SelfTestList steps={steps} /> : <p className="gd-small">Checks storage, keys, a peer channel and the whole B.U.D. path on this device.</p>}
      <button className="gd-button gd-button--secondary" disabled={testing} onClick={() => { void test(); }}>{testing ? <Spinner label="Testing…" /> : <><RefreshCw size={16} />Run self-test</>}</button>
    </div>
    <div className="gd-settings-card"><h3>B.U.D. parts in use</h3>
      <ul className="gd-parts">{Object.entries(parts).map(([part, value]) => <li key={part} data-part={part}><span>{part}</span><b>{value}</b></li>)}</ul>
    </div>
    <div className="gd-settings-card"><h3>Your name</h3>
      <form className="gd-inline-form" onSubmit={(event) => { void rename(event); }}><input aria-label="Your name" value={draft} maxLength={32} onChange={(event) => { setDraft(event.target.value); setSaved(false); }} /><button className="gd-button gd-button--secondary" disabled={!draft.trim() || draft === name}>Save</button></form>
      <p className="gd-small">Members see the name you joined with; a new name is used in the next Garden you join.</p>
      {saved && <SuccessNotice>Saved on this device.</SuccessNotice>}
    </div>
    <div className="gd-settings-card"><h3>Budlum</h3>
      <p className="gd-small">A Garden is a sovereign PoA domain of Budlum, without a bridge. A Budlum node registers it with this record and follows its finality with these packets.</p>
      <button className="gd-button gd-button--secondary" disabled={!node.state} onClick={() => { void exportSettlement(); }}><Download size={16} />Export domain record and finality</button>
      <form className="gd-inline-form" onSubmit={(event) => { void check(event); }}><input aria-label="Budlum RPC endpoint" type="url" placeholder="https://rpc.example/" value={endpoint} onChange={(event) => setEndpoint(event.target.value)} /><button className="gd-button gd-button--secondary" disabled={!endpoint.trim()}>Check</button></form>
      {domain && <p className="gd-small" role="status">{domain.known ? `Budlum records this Garden: ${domain.status ?? 'unknown status'}, final to block ${domain.lastCommittedHeight ?? '?'}${domain.configMatches === false ? ', but with another genesis' : ''}.` : 'This Budlum node does not record this Garden.'}</p>}
    </div>
    {error && <ErrorNotice onClose={() => setError('')}>{error}</ErrorNotice>}
    {snapshot.isHost && snapshot.height === 0 && <JoinPanel initial={null} onJoin={onSwitch} />}
    <div className="gd-settings-card"><h3>Leave this Garden</h3><p>Sign a departure for the other members, then delete this Garden from your device.</p><button className="gd-button gd-button--danger" onClick={onLeave}><LogOut size={16} />Leave Garden</button></div>
  </div></div>;
}
