import { useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Download, LockKeyhole, ShieldCheck, Upload } from 'lucide-react';
import { asset, pageHref } from '../metadata';
import { GardenVault } from './vault';
import type { Profile } from './types';
import { Dialog, ErrorNotice, Spinner, bytesLabel, download, friendly } from './components';

export function AccountView({ saved, onUnlocked }: { saved: Profile | null; onUnlocked: (vault: GardenVault) => Promise<void> }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [backup, setBackup] = useState<File | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    if (!saved && !backup && password !== confirmation) { setError('The passphrases do not match.'); return; }
    setBusy(true);
    try {
      const vault = backup ? await GardenVault.restore(backup, password) : saved ? await GardenVault.unlock(password) : await GardenVault.create(name, password);
      setPassword(''); setConfirmation('');
      await onUnlocked(vault);
    } catch (cause) { setError(friendly(cause)); }
    finally { setBusy(false); }
  };
  return <div className="gd-gate">
    <a className="gd-back" href={pageHref()}><ArrowLeft size={16} />Back to Budlum</a>
    <div className="gd-gate-layout">
      <section className="gd-gate-intro">
        <span className="gd-eyebrow">GARDEN / WEB</span>
        <h1>A little world.<br /><em>For your people.</em></h1>
        <p>Create a private Garden. Bring your people.<br />Share a message, an idea, a moment.</p>
        <div className="gd-gate-art" aria-hidden="true"><img src={asset('hero-art-1536.webp')} alt="" /></div>
      </section>
      <section className="gd-access-card">
        <div className="gd-access-icon"><LockKeyhole size={24} /></div>
        <h2>{backup ? 'Restore your Garden' : saved ? `Welcome back, ${saved.name}.` : 'Make yourself at home.'}</h2>
        <p className="gd-muted">{backup ? 'Use the passphrase that protected this backup.' : saved ? 'Unlock the Gardens saved on this device.' : 'Your profile and content are saved on this device. Your passphrase keeps them private.'}</p>
        <form onSubmit={(event) => { void submit(event); }}>
          {!saved && !backup && <label className="gd-label">Display name<input name="display-name" autoComplete="nickname" value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required placeholder="How should people know you?" /></label>}
          <label className="gd-label">{saved || backup ? 'Passphrase' : 'Create a passphrase'}<input name="passphrase" type="password" autoComplete={saved || backup ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={saved || backup ? 1 : 10} maxLength={1024} required placeholder={saved || backup ? 'Your passphrase' : 'At least 10 characters'} /></label>
          {!saved && !backup && <label className="gd-label">Confirm passphrase<input name="confirm-passphrase" type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} minLength={10} maxLength={1024} required placeholder="Once more" /></label>}
          {backup && <p className="gd-file-note">{backup.name} · {bytesLabel(backup.size)}</p>}
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <button className="gd-button gd-button--primary gd-full" disabled={busy} type="submit">{busy ? <Spinner label={saved ? 'Unlocking…' : 'Opening your space…'} /> : <>{saved ? 'Unlock Garden' : backup ? 'Restore backup' : 'Create my profile'}<ArrowRight size={18} /></>}</button>
        </form>
        {!saved && <><input ref={file} className="gd-hidden" type="file" accept="application/json,.json" onChange={(event) => { setBackup(event.target.files?.[0] || null); setError(''); }} /><button className="gd-text-button gd-full" onClick={() => backup ? setBackup(null) : file.current?.click()} disabled={busy}><Upload size={16} />{backup ? 'Create a new profile instead' : 'I have a backup'}</button></>}
        <div className="gd-access-foot"><ShieldCheck size={16} /><span>No account server. Your private key stays on your device.</span></div>
        {!saved && !backup && <p className="gd-small">Keep your passphrase somewhere safe. It cannot be reset for you.</p>}
        {backup && <p className="gd-small">Restoring keeps the same identity and the content included in this backup. Use your latest backup and close Garden on your other device before hosting here.</p>}
      </section>
    </div>
  </div>;
}

export function AccountSettings({ vault, onClose, onName }: { vault: GardenVault; onClose: () => void; onName: (name: string) => Promise<void> }) {
  const [name, setName] = useState(vault.profile.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const save = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onName(name); setDone('Profile updated.'); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  const backup = async () => {
    setBusy(true); setError('');
    try { download(await vault.exportBackup(), `garden-backup-${new Date().toISOString().slice(0, 10)}.json`); setDone('Your encrypted backup is ready.'); }
    catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  return <Dialog title="Your profile" onClose={onClose}>
    <form onSubmit={(event) => { void save(event); }}>
      <label className="gd-label">Display name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={32} required /></label>
      <button className="gd-button gd-button--primary" type="submit" disabled={busy}>Save name</button>
      <p className="gd-small">Gardens you join from now on use this name. A Garden you already joined keeps the name its chain recorded.</p>
    </form>
    <div className="gd-divider" />
    <h3>Your backup</h3><p className="gd-muted">Keep a private copy of your profile, Gardens and shared content. Backups are encrypted with your passphrase.</p>
    <button className="gd-button gd-button--secondary" onClick={() => { void backup(); }} disabled={busy}><Download size={17} />Download encrypted backup</button>
    <p className="gd-small gd-fingerprint">Identity: {vault.profile.id.slice(0, 16)}…{vault.profile.id.slice(-8)}</p>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    {done && <p className="gd-success" role="status">{done}</p>}
  </Dialog>;
}
