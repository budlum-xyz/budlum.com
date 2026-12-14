import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Copy, LogOut, Share2, ShieldCheck } from 'lucide-react';
import { pageHref } from '../metadata';
import { inviteURL, parseInvite, type Invite } from './invite';
import type { BlockTrace, GardenRecord } from './types';
import type { GardenNode } from './node';
import { Dialog, ErrorNotice, Spinner, friendly, timeLabel } from './components';

export function CreateGardenDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, approval: boolean) => Promise<void> }) {
  const [name, setName] = useState('');
  const [approval, setApproval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onCreate(name, approval); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  return <Dialog title="Create a Garden" onClose={() => { if (!busy) onClose(); }}>
    <p className="gd-muted">A private chain for the people you invite. Everyone who joins becomes a validator.</p>
    <form onSubmit={(event) => { void submit(event); }}>
      <label className="gd-label">Garden name<input name="garden-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={64} placeholder="Give your Garden a name" required autoFocus /></label>
      <label className="gd-check-row"><input type="checkbox" checked={approval} onChange={(event) => setApproval(event.target.checked)} /><span><strong>Approve new members</strong><small>People with the invitation wait until you admit them. This is fixed when the Garden is created.</small></span></label>
      <p className="gd-small">You are the host. Blocks become final while you are online, signed by you and more than two thirds of the members.</p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <button className="gd-button gd-button--primary gd-full" disabled={busy} type="submit">{busy ? <Spinner label="Creating your Garden…" /> : <>Create Garden<ArrowRight size={18} /></>}</button>
    </form>
  </Dialog>;
}

export function JoinGardenDialog({ initial = '', onClose, onJoin }: { initial?: string; onClose: () => void; onJoin: (invite: Invite) => Promise<void> }) {
  const [text, setText] = useState(initial);
  const [preview, setPreview] = useState<Invite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => { try { setPreview(text.trim() ? parseInvite(text) : null); } catch { setPreview(null); } }, 150);
    return () => clearTimeout(timer);
  }, [text]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onJoin(parseInvite(text)); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  return <Dialog title="Join a Garden" onClose={() => { if (!busy) onClose(); }}>
    <p className="gd-muted">Paste the Web invitation you received.</p>
    <form onSubmit={(event) => { void submit(event); }}>
      <label className="gd-label">Invitation<textarea name="invitation" aria-label="Invitation" value={text} onChange={(event) => { setText(event.target.value); setError(''); }} maxLength={8000} rows={4} placeholder="Paste a Garden Web link or code" required autoFocus spellCheck={false} /></label>
      {preview && <div className="gd-invite-preview"><ShieldCheck size={21} /><div><strong>Garden {preview.chainId}</strong><span>{preview.peers.length === 1 ? 'Reachable through 1 member' : `Reachable through ${preview.peers.length} members`}</span></div></div>}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <button className="gd-button gd-button--primary gd-full" disabled={busy || !text.trim()} type="submit">{busy ? <Spinner label="Opening the Garden…" /> : <>Join Garden<ArrowRight size={18} /></>}</button>
    </form>
    <p className="gd-small">Any member listed in the invitation can bring you in. Your join is final once the host and more than two thirds of the members sign it. Android invitations are separate from Web invitations.</p>
  </Dialog>;
}

export function InviteDialog({ node, onClose }: { node: GardenNode; onClose: () => void }) {
  const [url, setURL] = useState('');
  const [image, setImage] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void (async () => {
      const link = inviteURL(await node.invite(), new URL(pageHref('garden/'), location.origin).href);
      const QRCode = await import('qrcode');
      const png = await QRCode.toDataURL(link, { width: 320, margin: 2, errorCorrectionLevel: 'L', color: { dark: '#10170d', light: '#f0f4e9' } });
      if (alive) { setURL(link); setImage(png); }
    })().catch((cause) => { if (alive) setError(friendly(cause)); });
    return () => { alive = false; };
  }, [node]);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setError('Select and copy the invitation link below.'); } };
  const share = async () => {
    try { await navigator.share({ title: node.snapshot.title + ' · Garden', text: 'Join my Garden', url }); }
    catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError('Use Copy invitation to share this link.'); }
  };
  return <Dialog title="Invite your people" onClose={onClose}>
    <p className="gd-muted">Anyone with this invitation can {node.snapshot.admission === 'host_approval' ? 'ask to join' : 'join'} <strong>{node.snapshot.title}</strong>.</p>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {image ? <div className="gd-qr"><img src={image} width="240" height="240" alt="Garden Web invitation QR code" /></div> : !error && <Spinner label="Preparing invitation…" />}
    {url && <>
      <button className="gd-button gd-button--primary gd-full" onClick={() => { void copy(); }}>{copied ? <Check size={18} /> : <Copy size={18} />}{copied ? 'Copied' : 'Copy invitation'}</button>
      {typeof navigator.share === 'function' && <button className="gd-button gd-button--secondary gd-full" onClick={() => { void share(); }}><Share2 size={17} />Share invitation</button>}
      <label className="gd-label gd-small-label">Invitation link<input aria-label="Invitation link" value={url} readOnly onFocus={(event) => event.currentTarget.select()} className="gd-invite-link" /></label>
      <p className="gd-small">The invitation lists the members it can reach first. Every member can invite; the invitation stays valid for the life of this Garden.</p>
    </>}
  </Dialog>;
}

export function TraceDialog({ node, id, onClose }: { node: GardenNode; id: string; onClose: () => void }) {
  const [trace, setTrace] = useState<BlockTrace | null | undefined>(undefined);
  useEffect(() => { let alive = true; void node.trace(id).then((value) => { if (alive) setTrace(value); }).catch(() => { if (alive) setTrace(null); }); return () => { alive = false; }; }, [node, id]);
  const short = (value?: string) => value ? `${value.slice(0, 10)}…${value.slice(-6)}` : '';
  return <Dialog title="Finality" onClose={onClose}>
    {trace === undefined ? <Spinner label="Reading the chain…" /> : !trace ? <p className="gd-muted">This item is not on this device’s chain yet.</p> : trace.stage === 'pending'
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

export function LeaveGardenDialog({ node, onClose, onLeave }: { node: GardenNode; onClose: () => void; onLeave: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const snapshot = node.snapshot;
  return <Dialog title="Leave this Garden?" onClose={() => { if (!busy) onClose(); }}>
    <p className="gd-muted">You sign a departure and the Garden records it in a block. Then this device removes <strong>{snapshot.title}</strong> and everything it kept for it.</p>
    {snapshot.isHost && <p className="gd-small">You are the host. While you are gone the Garden is frozen: nothing new becomes final until you return with the invitation.</p>}
    {!snapshot.hostPresent && <p className="gd-small">The host is away, so your departure cannot be finalized now. This device still removes the Garden.</p>}
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <div className="gd-dialog-actions"><button className="gd-button gd-button--secondary" onClick={onClose} disabled={busy}>Stay</button><button className="gd-button gd-button--danger" disabled={busy} onClick={() => { setBusy(true); void onLeave().catch((cause) => { setError(friendly(cause)); setBusy(false); }); }}>{busy ? <Spinner label="Leaving…" /> : <><LogOut size={16} />Leave Garden</>}</button></div>
  </Dialog>;
}

export function RemoveGardenDialog({ garden, onClose, onRemove }: { garden: GardenRecord; onClose: () => void; onRemove: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Dialog title="Remove from this device?" onClose={() => { if (!busy) onClose(); }}>
    <p className="gd-muted">This removes <strong>{garden.title || 'this Garden'}</strong> and what this browser kept for it. The other members keep the Garden; open the invitation again to return.</p>
    <p className="gd-small">To sign a departure the other members see, open the Garden and choose Leave Garden.</p>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <div className="gd-dialog-actions"><button className="gd-button gd-button--secondary" onClick={onClose} disabled={busy}>Keep Garden</button><button className="gd-button gd-button--danger" disabled={busy} onClick={() => { setBusy(true); void onRemove().catch((cause) => { setError(friendly(cause)); setBusy(false); }); }}>{busy ? 'Removing…' : 'Remove from this device'}</button></div>
  </Dialog>;
}
