import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Copy, Link2, RefreshCw, Share2, ShieldCheck } from 'lucide-react';
import { pageHref } from '../metadata';
import { invitationURL, parseInvitation } from './protocol';
import type { Invitation, RoomRecord } from './types';
import type { GardenSession } from './session';
import { Dialog, ErrorNotice, Spinner, friendly } from './components';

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
    <p className="gd-muted">A private place for the people you invite.</p>
    <form onSubmit={(event) => { void submit(event); }}>
      <label className="gd-label">Garden name<input name="garden-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={64} placeholder="Give your Garden a name" required autoFocus /></label>
      <label className="gd-check-row"><input type="checkbox" checked={approval} onChange={(event) => setApproval(event.target.checked)} /><span><strong>Approve new members</strong><small>Review people before they join.</small></span></label>
      <p className="gd-small">Keep this Garden open while hosting. Its content stays saved on your device.</p>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <button className="gd-button gd-button--primary gd-full" disabled={busy} type="submit">{busy ? <Spinner label="Creating your Garden…" /> : <>Create Garden<ArrowRight size={18} /></>}</button>
    </form>
  </Dialog>;
}

export function JoinGardenDialog({ initial = '', onClose, onJoin }: { initial?: string; onClose: () => void; onJoin: (invitation: Invitation) => Promise<void> }) {
  const [text, setText] = useState(initial);
  const [preview, setPreview] = useState<Invitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => { if (text.trim()) void parseInvitation(text).then((value) => { if (alive) setPreview(value); }).catch(() => { if (alive) setPreview(null); }); else setPreview(null); }, 200);
    return () => { alive = false; clearTimeout(timer); };
  }, [text]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onJoin(await parseInvitation(text)); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  return <Dialog title="Join a Garden" onClose={() => { if (!busy) onClose(); }}>
    <p className="gd-muted">Paste the Web invitation you received.</p>
    <form onSubmit={(event) => { void submit(event); }}>
      <label className="gd-label">Invitation<textarea name="invitation" aria-label="Invitation" value={text} onChange={(event) => { setText(event.target.value); setError(''); }} maxLength={6000} rows={4} placeholder="Paste a Garden Web link or code" required autoFocus spellCheck={false} /></label>
      {preview && <div className="gd-invite-preview"><ShieldCheck size={21} /><div><strong>{preview.room.name}</strong><span>Invitation signature checked</span></div></div>}
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <button className="gd-button gd-button--primary gd-full" disabled={busy || !text.trim()} type="submit">{busy ? <Spinner label="Opening the Garden…" /> : <>Join Garden<ArrowRight size={18} /></>}</button>
    </form>
    <p className="gd-small">The host needs to be online to welcome you. Android invitations are separate from Web invitations.</p>
  </Dialog>;
}

export function InviteDialog({ session, onClose }: { session: GardenSession; onClose: () => void }) {
  const [url, setURL] = useState('');
  const [image, setImage] = useState('');
  const [expires, setExpires] = useState(0);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void (async () => {
      const invitation = await session.invitation();
      const link = invitationURL(invitation, new URL(pageHref('garden/'), location.origin).href);
      const QRCode = await import('qrcode');
      const png = await QRCode.toDataURL(link, { width: 300, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#10170d', light: '#f0f4e9' } });
      if (alive) { setURL(link); setImage(png); setExpires(invitation.expiresAt); }
    })().catch((cause) => { if (alive) setError(friendly(cause)); });
    return () => { alive = false; };
  }, [session]);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setError('Select and copy the invitation link below.'); } };
  const share = async () => {
    try { await navigator.share({ title: session.snapshot.room.name + ' · Garden', text: 'Join my Garden', url }); }
    catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError('Use Copy invitation to share this link.'); }
  };
  return <Dialog title="Invite your people" onClose={onClose}>
    <p className="gd-muted">Anyone with this invitation can request access to <strong>{session.snapshot.room.name}</strong>.</p>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {image ? <div className="gd-qr"><img src={image} width="240" height="240" alt="Garden Web invitation QR code" /></div> : !error && <Spinner label="Preparing invitation…" />}
    {url && <>
      <button className="gd-button gd-button--primary gd-full" onClick={() => { void copy(); }}>{copied ? <Check size={18} /> : <Copy size={18} />}{copied ? 'Copied' : 'Copy invitation'}</button>
      {typeof navigator.share === 'function' && <button className="gd-button gd-button--secondary gd-full" onClick={() => { void share(); }}><Share2 size={17} />Share invitation</button>}
      <label className="gd-label gd-small-label">Invitation link<input aria-label="Invitation link" value={url} readOnly onFocus={(event) => event.currentTarget.select()} className="gd-invite-link" /></label>
      <p className="gd-small">Valid until {new Date(expires).toLocaleDateString()}. Keep your hosting tab open while people join.</p>
    </>}
  </Dialog>;
}

export function GardenSettings({ session }: { session: GardenSession }) {
  const [name, setName] = useState(session.snapshot.room.name);
  const [approval, setApproval] = useState(session.record.requireApproval);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await session.changeSettings(name, approval); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  const rotate = async () => {
    if (!window.confirm('Replace the invitation? Existing members stay connected, but previous links will no longer admit new people.')) return;
    setBusy(true); setError('');
    try { await session.changeSettings(name, approval, true); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  return <div className="gd-settings-content">
    <h2>Garden settings</h2>
    {session.isHost ? <>
      <form className="gd-settings-card" onSubmit={(event) => { void save(event); }}>
        <label className="gd-label">Garden name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={64} required /></label>
        <label className="gd-check-row"><input type="checkbox" checked={approval} onChange={(event) => setApproval(event.target.checked)} /><span><strong>Approve new members</strong><small>Only people you approve can see shared content.</small></span></label>
        <button className="gd-button gd-button--primary" disabled={busy}>Save settings</button>
      </form>
      <div className="gd-settings-card"><Link2 size={22} /><h3>Invitation link</h3><p>Replace your link when you want to stop new people joining with an older invitation.</p><button className="gd-button gd-button--secondary" onClick={() => { void rotate(); }} disabled={busy}><RefreshCw size={16} />Reset invitation</button></div>
    </> : <div className="gd-settings-card"><p>Only the host can change this Garden’s name and invitation settings.</p></div>}
    <div className="gd-settings-card gd-about"><h3>Garden Web</h3><p>Web invitations connect browser sessions. Keep the host’s Garden open to share live.</p><p>Private content is encrypted between members and saved in your encrypted local vault. Connection discovery uses PeerJS Cloud. This Web edition does not join Android Garden invitations or validate the native Budlum chain.</p></div>
    {error && <ErrorNotice>{error}</ErrorNotice>}
  </div>;
}

export function RemoveGardenDialog({ room, onClose, onRemove }: { room: RoomRecord; onClose: () => void; onRemove: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Dialog title="Remove from this device?" onClose={() => { if (!busy) onClose(); }}>
    <p className="gd-muted">This removes <strong>{room.invitation.room.name}</strong> and its saved content from this browser. Copies already shared with other members are not deleted.</p>
    <p className="gd-small">Download a backup first if you want to keep this data.</p>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <div className="gd-dialog-actions"><button className="gd-button gd-button--secondary" onClick={onClose} disabled={busy}>Keep Garden</button><button className="gd-button gd-button--danger" disabled={busy} onClick={() => { setBusy(true); void onRemove().catch((cause) => { setError(friendly(cause)); setBusy(false); }); }}>{busy ? 'Removing…' : 'Remove from this device'}</button></div>
  </Dialog>;
}
