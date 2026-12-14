import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, Camera, Check, ClipboardPaste, Copy, Download, FileText, Link2, LogOut, QrCode, Share2, ShieldCheck } from 'lucide-react';
import { pageHref } from '../metadata';
import { inviteLink, inviteProblem, parseInvite, shareText, type Invite } from './invite';
import { VideoReader } from './bud/index';
import type { Content } from './content';
import type { BlockTrace, FeedEntry } from './types';
import type { GardenNode } from './node';
import { Dialog, ErrorNotice, Spinner, SuccessNotice, bytesLabel, download, friendly, timeLabel } from './components';
import { CameraScanner, QrImage, QrVideo } from './QrTools';

export const gardenBase = () => new URL(pageHref('garden/'), location.origin).href;
const short = (value?: string | null) => value ? `${value.slice(0, 10)}…${value.slice(-6)}` : '';
const decoder = new TextDecoder();

function expiryLabel(expiresAt: number) {
  const left = expiresAt - Date.now();
  if (left <= 0) return 'expired';
  if (left < 60 * 60 * 1000) return `${Math.max(1, Math.round(left / 60000))} minutes left`;
  return `${Math.round(left / (60 * 60 * 1000))} hours left`;
}

/** The join screen: scan the invitation, paste it, or take it from the clipboard, then confirm. */
export function JoinPanel({ initial, onJoin, onCancel }: { initial: Invite | null; onJoin: (invite: Invite) => Promise<void>; onCancel?: () => void }) {
  const [text, setText] = useState('');
  const [invite, setInvite] = useState<Invite | null>(initial);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const read = (value: string) => {
    try { const parsed = parseInvite(value); setInvite(parsed); setError(''); setScanning(false); return true; }
    catch (cause) { setError(friendly(cause)); return false; }
  };
  const fromClipboard = async () => {
    try { const value = await navigator.clipboard.readText(); setText(value); read(value); }
    catch { setError('The clipboard could not be read. Paste the invitation into the box.'); }
  };
  const problem = invite ? inviteProblem(invite) : null;
  const confirm = async () => {
    if (!invite) return;
    setBusy(true); setError('');
    try { await onJoin(invite); } catch (cause) { setError(friendly(cause)); setBusy(false); }
  };
  if (invite) return <section className="gd-panel" aria-label="Confirm the invitation">
    <h2>Join this Garden?</h2>
    <div className="gd-invite-preview"><ShieldCheck size={21} /><div><strong>Garden {invite.chainId}</strong><span>Invited by {short(invite.owner)} · {invite.uses === 1 ? 'one use' : `${invite.uses} uses`} · {expiryLabel(invite.expiresAt)}</span><span>{invite.peers.length === 1 ? 'Reachable through 1 member' : `Reachable through ${invite.peers.length} members`}{invite.relays.length ? ` and ${invite.relays.length === 1 ? 'a relay' : `${invite.relays.length} relays`}` : ''}</span></div></div>
    <p className="gd-small">This device becomes a validator of the Garden: it keeps the chain, holds its share of the content and signs blocks. Its keys are made here and never leave it.</p>
    {problem && <ErrorNotice>{problem}</ErrorNotice>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <div className="gd-dialog-actions"><button className="gd-button gd-button--secondary" disabled={busy} onClick={() => { setInvite(null); setText(''); }}>Use another invitation</button><button className="gd-button gd-button--primary" disabled={busy || Boolean(problem)} onClick={() => { void confirm(); }}>{busy ? <Spinner label="Joining…" /> : <>Join Garden<ArrowRight size={18} /></>}</button></div>
  </section>;
  return <section className="gd-panel" aria-label="Join with an invitation">
    <h2>Join with an invitation</h2>
    <p className="gd-muted">Scan the code a member shows you, or paste the link they sent.</p>
    {scanning ? <CameraScanner label="Point the camera at the invitation code" onCode={(bytes) => read(decoder.decode(bytes))} /> : <button className="gd-button gd-button--secondary gd-full" onClick={() => setScanning(true)}><Camera size={18} />Scan the code</button>}
    <form onSubmit={(event) => { event.preventDefault(); read(text); }}>
      <label className="gd-label">Invitation<textarea name="invitation" aria-label="Invitation" value={text} onChange={(event) => { setText(event.target.value); setError(''); }} maxLength={4000} rows={3} placeholder="Paste a Garden invitation link" spellCheck={false} /></label>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <div className="gd-dialog-actions">
        {typeof navigator.clipboard?.readText === 'function' && <button type="button" className="gd-button gd-button--secondary" onClick={() => { void fromClipboard(); }}><ClipboardPaste size={17} />Paste</button>}
        <button className="gd-button gd-button--primary" disabled={!text.trim()} type="submit">Continue<ArrowRight size={18} /></button>
      </div>
    </form>
    {onCancel && <button className="gd-text-button" onClick={onCancel}>Back</button>}
  </section>;
}

const TTL_CHOICES = [{ label: '1 hour', ms: 60 * 60 * 1000 }, { label: '24 hours', ms: 24 * 60 * 60 * 1000 }, { label: '7 days', ms: 7 * 24 * 60 * 60 * 1000 }];
/** The invite screen: a signed invitation as a link and a QR code; the screen stays on while it is open. */
export function InviteDialog({ node, onClose, onPair }: { node: GardenNode; onClose: () => void; onPair: () => void }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [uses, setUses] = useState(1);
  const [ttl, setTtl] = useState(TTL_CHOICES[1].ms);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const base = useMemo(gardenBase, []);
  useEffect(() => {
    let alive = true;
    setInvite(null); setCopied(false);
    void node.invite({ uses, ttlMs: ttl, base }).then((value) => { if (alive) setInvite(value); }).catch((cause) => { if (alive) setError(friendly(cause)); });
    return () => { alive = false; };
  }, [node, uses, ttl, base]);
  useEffect(() => {
    // Keep the screen on while someone scans the code.
    let lock: { release: () => Promise<void> } | null = null;
    let alive = true;
    const wake = (navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    const acquire = () => { if (wake && document.visibilityState === 'visible') void wake.request('screen').then((value) => { if (alive) lock = value; else void value.release(); }).catch(() => {}); };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => { alive = false; document.removeEventListener('visibilitychange', acquire); void lock?.release().catch(() => {}); };
  }, []);
  const link = invite ? inviteLink(invite, base) : '';
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setError('Select and copy the invitation link below.'); } };
  const share = async () => {
    try { await navigator.share({ title: node.snapshot.title + ' · Garden', text: invite ? shareText(invite, base) : link }); }
    catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError('Use Copy invitation to share this link.'); }
  };
  const max = node.state?.genesis.limits.maxValidators ?? 8;
  return <Dialog title="Invite your people" onClose={onClose}>
    <p className="gd-muted">Whoever scans this code {node.snapshot.admission === 'host_approval' ? 'can ask to join' : 'joins'} <strong>{node.snapshot.title}</strong> as a validator.</p>
    <div className="gd-invite-options">
      <label className="gd-label gd-small-label">People<select aria-label="How many people may use it" value={uses} onChange={(event) => setUses(Number(event.target.value))}>{[1, 2, 5, max].filter((value, index, all) => value <= max && all.indexOf(value) === index).map((value) => <option key={value} value={value}>{value === 1 ? 'One person' : `Up to ${value}`}</option>)}</select></label>
      <label className="gd-label gd-small-label">Valid for<select aria-label="How long it stays valid" value={ttl} onChange={(event) => setTtl(Number(event.target.value))}>{TTL_CHOICES.map((choice) => <option key={choice.ms} value={choice.ms}>{choice.label}</option>)}</select></label>
    </div>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {link ? <QrImage text={link} label="Garden invitation QR code" /> : !error && <Spinner label="Signing the invitation…" />}
    {link && <>
      <button className="gd-button gd-button--primary gd-full" onClick={() => { void copy(); }}>{copied ? <Check size={18} /> : <Copy size={18} />}{copied ? 'Copied' : 'Copy invitation'}</button>
      {typeof navigator.share === 'function' && <button className="gd-button gd-button--secondary gd-full" onClick={() => { void share(); }}><Share2 size={17} />Share invitation</button>}
      <label className="gd-label gd-small-label">Invitation link<input aria-label="Invitation link" value={link} readOnly onFocus={(event) => event.currentTarget.select()} className="gd-invite-link" /></label>
      <p className="gd-small">Signed by you and checked by every validator: it works {uses === 1 ? 'once' : `${uses} times`} until {timeLabel(invite!.expiresAt)}{ttl > 24 * 60 * 60 * 1000 ? ` on ${new Date(invite!.expiresAt).toLocaleDateString()}` : ''}.</p>
      <button className="gd-text-button" onClick={onPair}><Link2 size={15} />No connection to the relay? Pair directly</button>
    </>}
  </Dialog>;
}

/**
 * Direct pairing: two devices exchange an offer and an answer by QR code or by
 * copying text, and connect without any rendezvous server.
 */
export function PairingDialog({ node, onClose }: { node: GardenNode; onClose: () => void }) {
  const [role, setRole] = useState<'choose' | 'offer' | 'answer'>('choose');
  const [mine, setMine] = useState('');
  const [theirs, setTheirs] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const start = async () => {
    setRole('offer'); setBusy(true); setError('');
    try { setMine((await node.pairingOffer()).text); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  const submit = async (value = theirs) => {
    setBusy(true); setError('');
    try {
      if (role === 'offer') { await node.completePairing(value); setDone(true); }
      else { setMine(await node.acceptPairing(value)); setDone(true); }
      setScanning(false);
      return true;
    } catch (cause) { setError(friendly(cause)); return false; } finally { setBusy(false); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(mine); } catch { setError('Select and copy the code below.'); } };
  return <Dialog title="Pair directly" onClose={onClose}>
    {role === 'choose' && <>
      <p className="gd-muted">Two devices of this Garden can connect without the relay: one shows a code, the other answers it.</p>
      <div className="gd-dialog-actions"><button className="gd-button gd-button--primary" onClick={() => { void start(); }}><QrCode size={17} />Show my code</button><button className="gd-button gd-button--secondary" onClick={() => setRole('answer')}><Camera size={17} />Answer a code</button></div>
    </>}
    {role !== 'choose' && <>
      {mine && <><p className="gd-small">{role === 'offer' ? 'Step 1: show this code to the other device.' : 'Step 2: show this answer to the device that showed the first code.'}</p><QrImage text={mine} label="Pairing code" size={260} /><button className="gd-button gd-button--secondary gd-full" onClick={() => { void copy(); }}><Copy size={16} />Copy code</button><textarea aria-label="Your pairing code" className="gd-invite-link" readOnly rows={2} value={mine} onFocus={(event) => event.currentTarget.select()} /></>}
      {busy && !mine && <Spinner label="Gathering this device's addresses…" />}
      {!done && (role === 'answer' || mine) && <>
        <p className="gd-small">{role === 'offer' ? 'Step 2: scan or paste the answer the other device shows.' : 'Step 1: scan or paste the code the other device shows.'}</p>
        {scanning ? <CameraScanner label="Point the camera at the pairing code" onCode={(bytes) => { const value = decoder.decode(bytes); setTheirs(value); void submit(value); return true; }} /> : <button className="gd-button gd-button--secondary gd-full" onClick={() => setScanning(true)}><Camera size={17} />Scan</button>}
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); void submit(); }}><label className="gd-label">Code<textarea aria-label="Their pairing code" value={theirs} onChange={(event) => setTheirs(event.target.value)} rows={3} spellCheck={false} /></label><button className="gd-button gd-button--primary gd-full" disabled={busy || !theirs.trim()}>Connect</button></form>
      </>}
      {done && <SuccessNotice>{role === 'offer' ? 'Paired. The devices connect in a moment.' : 'Answered. Show this code to the other device to finish.'}</SuccessNotice>}
    </>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
  </Dialog>;
}

export function TraceDialog({ node, id, onClose }: { node: GardenNode; id: string; onClose: () => void }) {
  const [trace, setTrace] = useState<BlockTrace | null | undefined>(undefined);
  useEffect(() => { let alive = true; void node.trace(id).then((value) => { if (alive) setTrace(value); }).catch(() => { if (alive) setTrace(null); }); return () => { alive = false; }; }, [node, id]);
  return <Dialog title="Finality" onClose={onClose}>
    {trace === undefined ? <Spinner label="Reading the chain…" /> : !trace ? <p className="gd-muted">This item is not on this device's chain yet.</p> : trace.stage === 'pending'
      ? <p className="gd-muted">Signed by {trace.senderName || 'you'} and waiting for its block.</p>
      : <dl className="gd-trace">
        <dt>Block</dt><dd>#{trace.height} · round {trace.round} · position {trace.index! + 1}</dd>
        <dt>Proposed by</dt><dd>{trace.proposerName}</dd>
        <dt>Time</dt><dd>{timeLabel(trace.timestamp!)}</dd>
        <dt>Signatures</dt><dd>{trace.signers!.length} of {trace.electorate} (needed {trace.needed}, host included)</dd>
        <dt>Signed by</dt><dd>{trace.signers!.map((signer) => signer.name).join(', ')}</dd>
        <dt>Block hash</dt><dd><code>{short(trace.hash)}</code></dd>
        <dt>State root</dt><dd><code>{short(trace.stateRoot)}</code></dd>
        <dt>Transaction</dt><dd><code>{short(trace.txId)}</code></dd>
      </dl>}
  </Dialog>;
}

type Holdings = Awaited<ReturnType<GardenNode['holdings']>>;
/** How shared content is kept: its recipe, who holds which symbols, its QR video and its text form. */
export function ObjectDialog({ node, entry, onClose }: { node: GardenNode; entry: FeedEntry; onClose: () => void }) {
  const [holdings, setHoldings] = useState<Holdings | null>(null);
  const [frames, setFrames] = useState<Uint8Array[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { let alive = true; void node.holdings(entry.contentId).then((value) => { if (alive) setHoldings(value); }).catch((cause) => { if (alive) setError(friendly(cause)); }); return () => { alive = false; }; }, [node, entry.contentId]);
  const names = new Map(node.snapshot.validators.map((validator) => [validator.key, validator.name]));
  const video = async () => { setBusy('video'); setError(''); try { setFrames(await node.qrVideo(entry.contentId)); } catch (cause) { setError(friendly(cause)); } finally { setBusy(''); } };
  const text = async () => {
    setBusy('text'); setError('');
    try { download(new Blob([await node.objectText(entry.contentId)], { type: 'text/plain' }), `garden-${entry.contentId.slice(0, 12)}.bud.txt`); }
    catch (cause) { setError(friendly(cause)); } finally { setBusy(''); }
  };
  const mine = holdings?.segments.reduce((sum, segment) => sum + segment.esis.length, 0) ?? 0;
  return <Dialog title="How this is kept" wide onClose={onClose}>
    <dl className="gd-trace">
      <dt>Content id</dt><dd><code>{short(entry.contentId)}</code></dd>
      <dt>Sealed size</dt><dd>{bytesLabel(entry.size)}</dd>
      {holdings?.recipe ? <>
        <dt>Segments</dt><dd>{holdings.shapes.length} · {holdings.shapes.reduce((sum, shape) => sum + shape.k, 0)} source symbols of {holdings.recipe.symbolSize} bytes</dd>
        <dt>Holders</dt><dd>{holdings.holders.map((key, rank) => `${rank + 1}. ${names.get(key) ?? short(key)}`).join(' · ')}</dd>
        <dt>On this device</dt><dd data-held-symbols={mine}>{mine} symbols{holdings.segments.length ? ` (${holdings.segments.map((segment) => `segment ${segment.index}: ${segment.esis.join(', ')}`).join('; ')})` : ''}</dd>
      </> : <><dt>Recipe</dt><dd>{holdings ? 'Not on this device yet' : 'Reading…'}</dd></>}
    </dl>
    <p className="gd-small">The chain names only the content id. Each validator holds the symbols the placement gives it; any k of a segment's symbols rebuild it, and every symbol is checked against the recipe before it is used.</p>
    {frames ? <QrVideo frames={frames} /> : null}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <div className="gd-dialog-actions">
      <button className="gd-button gd-button--secondary" disabled={Boolean(busy)} onClick={() => { void video(); }}>{busy === 'video' ? <Spinner label="Gathering…" /> : <><QrCode size={16} />Play QR video</>}</button>
      <button className="gd-button gd-button--secondary" disabled={Boolean(busy)} onClick={() => { void text(); }}>{busy === 'text' ? <Spinner label="Gathering…" /> : <><FileText size={16} />Save text form</>}</button>
    </div>
  </Dialog>;
}

/** Read content back from a QR video on another screen or from its text form, checked against this Garden's chain. */
export function ReadBackDialog({ node, onClose }: { node: GardenNode; onClose: () => void }) {
  const [mode, setMode] = useState<'video' | 'text'>('video');
  const [reader] = useState(() => new VideoReader());
  const [progress, setProgress] = useState(0);
  const [text, setText] = useState('');
  const [result, setResult] = useState<Content | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const finish = async (work: () => Promise<{ content: Content }>) => {
    setBusy(true); setError('');
    try { setResult((await work()).content); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  const onFrame = (bytes: Uint8Array) => {
    if (!reader.add(bytes)) return false;
    setProgress(reader.progress());
    if (reader.complete() && !busy) { void finish(() => node.readVideo(reader)); return true; }
    return false;
  };
  const file = async (input?: File) => { if (input) setText(await input.text()); };
  return <Dialog title="Read content back" onClose={onClose}>
    <div className="gd-segmented" role="group" aria-label="Read from"><button aria-pressed={mode === 'video'} onClick={() => setMode('video')}><QrCode size={15} />QR video</button><button aria-pressed={mode === 'text'} onClick={() => setMode('text')}><FileText size={15} />Text form</button></div>
    {result ? <div className="gd-readback" role="status"><SuccessNotice>Rebuilt and checked against this Garden's chain.</SuccessNotice>{result.kind === 'image' ? <p>An image of {bytesLabel(result.image.length)}{result.caption ? `: ${result.caption}` : ''}</p> : <p>{result.text}</p>}</div>
      : mode === 'video' ? <><CameraScanner binary label="Point the camera at the playing QR video" onCode={onFrame} /><progress max={1} value={progress} aria-label="Frames read" /><p className="gd-small">{Math.round(progress * 100)}% of the symbols read</p></>
        : <form onSubmit={(event) => { event.preventDefault(); void finish(() => node.readText(text)); }}><label className="gd-label">Text form<textarea aria-label="Text form" rows={6} value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} /></label><input type="file" accept=".txt,text/plain" aria-label="Open a text form file" onChange={(event) => { void file(event.target.files?.[0]); }} /><button className="gd-button gd-button--primary gd-full" disabled={busy || !text.trim()}>{busy ? <Spinner label="Rebuilding…" /> : <><Download size={16} />Read</>}</button></form>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
  </Dialog>;
}

export function LeaveGardenDialog({ node, onClose, onLeave }: { node: GardenNode; onClose: () => void; onLeave: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const snapshot = node.snapshot;
  return <Dialog title="Leave this Garden?" onClose={() => { if (!busy) onClose(); }}>
    <p className="gd-muted">You sign a departure and the Garden records it in a block; the other validators take over what this device held. Then this device deletes <strong>{snapshot.title}</strong>: the chain, the symbols, the recipes, and last the keys, so nothing left behind can be opened.</p>
    {snapshot.isHost && <p className="gd-small">You are the host. Without you the Garden is frozen: nothing new becomes final.</p>}
    {!snapshot.hostPresent && <p className="gd-small">The host is away, so your departure cannot be finalized now. This device still deletes the Garden.</p>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <div className="gd-dialog-actions"><button className="gd-button gd-button--secondary" onClick={onClose} disabled={busy}>Stay</button><button className="gd-button gd-button--danger" disabled={busy} onClick={() => { setBusy(true); void onLeave().catch((cause) => { setError(friendly(cause)); setBusy(false); }); }}>{busy ? <Spinner label="Leaving…" /> : <><LogOut size={16} />Leave Garden</>}</button></div>
  </Dialog>;
}
