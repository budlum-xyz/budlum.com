import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowUpRight, Leaf, Link2, LockKeyhole, Plus, Settings2, Trash2, Users } from 'lucide-react';
import { asset, pageHref } from '../metadata';
import { AccountSettings, AccountView } from '../garden/AccountView';
import { Avatar, ErrorNotice, Spinner, dateLabel, friendly } from '../garden/components';
import { secureBrowserAvailable } from '../garden/crypto';
import { GardenVault, deleteSavedData, savedProfile } from '../garden/vault';
import { createGarden, GardenNode, joinGarden } from '../garden/node';
import { CreateGardenDialog, InviteDialog, JoinGardenDialog, LeaveGardenDialog, RemoveGardenDialog } from '../garden/RoomDialogs';
import { RoomWorkspace } from '../garden/RoomWorkspace';
import type { Invite } from '../garden/invite';
import type { GardenRecord, Profile } from '../garden/types';
import '../garden/garden.css';

const emptySubscribe = () => () => {};

export function GardenPage() {
  const [booting, setBooting] = useState(true);
  const [supported, setSupported] = useState(true);
  const [saved, setSaved] = useState<Profile | null>(null);
  const [vault, setVault] = useState<GardenVault | null>(null);
  const [rooms, setRooms] = useState<GardenRecord[]>([]);
  const [legacy, setLegacy] = useState(0);
  const [session, setSession] = useState<GardenNode | null>(null);
  const [screen, setScreen] = useState<'library' | 'room'>('library');
  const [modal, setModal] = useState<'create' | 'join' | 'account' | 'invite' | 'leave' | null>(null);
  const [pendingInvite, setPendingInvite] = useState('');
  const [removing, setRemoving] = useState<GardenRecord | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const activeRef = useRef<GardenNode | null>(null);
  const readSnapshot = useCallback(() => session?.snapshot || null, [session]);
  const live = useSyncExternalStore(session?.subscribe || emptySubscribe, readSnapshot, () => null);

  useEffect(() => {
    let alive = true;
    if (!secureBrowserAvailable()) { setSupported(false); setBooting(false); return; }
    const fragment = new URLSearchParams(location.hash.slice(1)).get('invite');
    if (fragment) {
      setPendingInvite(fragment);
      history.replaceState(null, '', location.pathname + location.search);
    }
    void savedProfile().then((profile) => { if (alive) setSaved(profile); }).catch(() => { if (alive) setError('Saved Garden data could not be opened. You can restore an encrypted backup in a fresh browser.'); }).finally(() => { if (alive) setBooting(false); });
    const close = () => activeRef.current?.stop();
    const resume = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      close(); activeRef.current = null; setSession(null); setVault(null); setRooms([]); setScreen('library'); setModal(null);
    };
    window.addEventListener('pagehide', close);
    window.addEventListener('pageshow', resume);
    return () => { alive = false; close(); window.removeEventListener('pagehide', close); window.removeEventListener('pageshow', resume); };
  }, []);
  useEffect(() => { activeRef.current = session; return () => { session?.stop(); }; }, [session]);

  const refreshRooms = async (current = vault) => { if (current) { setRooms(await current.gardens()); setLegacy(await current.legacyCount()); } };
  const unlocked = async (current: GardenVault) => {
    const records = await current.gardens();
    setVault(current); setSaved({ ...current.profile }); setRooms(records); setLegacy(await current.legacyCount()); setError('');
    if (pendingInvite) setModal('join');
  };
  const open = async (record: GardenRecord) => {
    if (!vault) return;
    if (session?.snapshot.chainId === record.chainId) { setScreen('room'); return; }
    if (session?.isHost && session.snapshot.validators.some((validator) => validator.present && validator.key !== vault.profile.publicKey) && !window.confirm('Switch Gardens? Nothing new becomes final in your current Garden while you, its host, are away.')) return;
    session?.stop(); setBusy(true); setError('');
    const next = new GardenNode(vault, record);
    setSession(next); activeRef.current = next; setScreen('room');
    try { await next.start(); }
    catch (cause) { next.stop(); setSession(null); activeRef.current = null; setScreen('library'); setError(friendly(cause)); }
    finally { setBusy(false); }
  };
  const create = async (name: string, approval: boolean) => {
    if (!vault) return;
    const record = await createGarden(vault, name, approval);
    await refreshRooms(); setModal(null); await open(record);
  };
  const join = async (invite: Invite) => {
    if (!vault) return;
    const record = await joinGarden(vault, invite);
    await refreshRooms(); setModal(null); setPendingInvite(''); await open(record);
  };
  const lock = () => {
    session?.stop(); activeRef.current = null; setSession(null); setVault(null); setRooms([]);
    setModal(null); setScreen('library'); setPendingInvite(''); setError('');
  };
  const leave = async () => {
    if (!session) return;
    const finalized = await session.leave();
    activeRef.current = null; setSession(null); setModal(null); setScreen('library');
    if (!finalized) setError('This Garden was removed from this device. The other members did not record your departure yet; they will see you as away.');
    await refreshRooms();
  };
  const goBack = () => { setScreen('library'); void refreshRooms().catch((cause) => setError(friendly(cause))); };
  const remove = async () => {
    if (!removing || !vault) return;
    if (session?.snapshot.chainId === removing.chainId) { session.stop(); setSession(null); activeRef.current = null; }
    await vault.removeGarden(removing.chainId); setRemoving(null); await refreshRooms();
  };
  const rename = async (name: string) => {
    if (!vault) return;
    await vault.renameProfile(name);
    setSaved({ ...vault.profile });
  };
  const clearCorruptData = async () => {
    if (!window.confirm('Remove all Garden data from this browser? This cannot be undone. Keep an encrypted backup before continuing.')) return;
    try { await deleteSavedData(); setSaved(null); setError(''); }
    catch (cause) { setError(friendly(cause)); }
  };

  return <div className="gd-app">
    <header className="gd-app-header">
      <a className="gd-budlum" href={pageHref()} aria-label="Budlum home"><img src={asset('wordmark.svg')} width="142" height="18" alt="Budlum" /></a>
      <a className="gd-brand" href={pageHref('garden/')} onClick={(event) => { if (vault) { event.preventDefault(); goBack(); } }}><Leaf size={22} /><span>Garden</span><small>WEB</small></a>
      {vault ? <div className="gd-app-actions"><button className="gd-account-button" aria-label="Your profile" onClick={() => setModal('account')}><Avatar name={saved?.name || vault.profile.name} identity={vault.profile.publicKey} small /><span>{saved?.name || vault.profile.name}</span><Settings2 size={16} /></button><button className="gd-icon-button" aria-label="Lock Garden" title="Lock Garden" onClick={lock}><LockKeyhole size={19} /></button></div> : <a className="gd-site-return" href={pageHref()} aria-label="Return to Budlum"><ArrowLeft size={16} /><span>Budlum</span></a>}
    </header>
    {booting ? <main id="main-content" tabIndex={-1} className="gd-boot"><Leaf size={40} /><Spinner label="Opening Garden…" /><noscript>Enable JavaScript to use Garden.</noscript></main>
      : !supported ? <main id="main-content" tabIndex={-1} className="gd-boot"><LockKeyhole size={36} /><h1>Open Garden securely.</h1><p>Garden needs HTTPS and a browser with private storage and Web Crypto.</p><a className="gd-button gd-button--primary" href="https://budlum.com/garden/">Open the secure site</a></main>
        : !vault ? <main id="main-content" tabIndex={-1}>{error && <div className="gd-boot-error"><ErrorNotice>{error}</ErrorNotice><button className="gd-text-button gd-danger-text" onClick={() => { void clearCorruptData(); }}>Remove unusable local data</button></div>}<AccountView saved={saved} onUnlocked={unlocked} /></main>
          : screen === 'room' && session ? <main id="main-content" tabIndex={-1} className="gd-workspace-shell"><RoomWorkspace node={session} onBack={goBack} onLeave={() => setModal('leave')} onInvite={() => setModal('invite')} /></main>
            : <main id="main-content" tabIndex={-1} className="gd-library">
              <div className="gd-library-hero"><div><span className="gd-eyebrow">YOUR GARDENS</span><h1>Good things<br /><em>grow together.</em></h1><p>Your people, your conversations, your shared space.</p><div className="gd-library-actions"><button className="gd-button gd-button--primary" onClick={() => setModal('create')} disabled={busy}><Plus size={18} />Create a Garden</button><button className="gd-button gd-button--secondary" onClick={() => { setPendingInvite(''); setModal('join'); }} disabled={busy}><Link2 size={18} />Join a Garden</button></div></div><div className="gd-library-art" aria-hidden="true"><img src={asset('hero-art-1536.webp')} alt="" /></div></div>
              {error && <ErrorNotice onClose={() => setError('')}>{error}</ErrorNotice>}
              <div className="gd-library-heading"><h2>Your spaces</h2><span>{rooms.length ? `${rooms.length} saved on this device` : 'A little room to begin'}</span></div>
              {legacy > 0 && <div className="gd-room-notice" role="status">This browser still holds {legacy === 1 ? 'a space' : `${legacy} spaces`} from the earlier Garden Web, which depended on one host's browser. They cannot join the new decentralized Gardens. <button className="gd-text-button" onClick={() => { void vault.removeLegacy().then(() => refreshRooms()).catch((cause) => setError(friendly(cause))); }}>Remove old spaces</button></div>}
              {rooms.length ? <div className="gd-gardens">{rooms.map((record) => {
                const title = record.title || 'Garden ' + record.chainId.slice(0, 8);
                const hosted = record.genesis?.host === vault.profile.publicKey;
                const active = live?.chainId === record.chainId && live.connection === 'online';
                return <article className="gd-garden-card" key={record.chainId}><div className="gd-garden-card-cover"><Leaf size={36} /><span>{active ? <><i className="gd-dot is-online" />Active now</> : hosted ? 'YOUR GARDEN' : 'INVITED SPACE'}</span><button className="gd-icon-button" aria-label={`Remove ${title} from this device`} onClick={() => setRemoving(record)}><Trash2 size={17} /></button></div><div className="gd-garden-card-body"><h3>{title}</h3><p><Users size={15} />{hosted ? 'Hosted by you' : record.genesis ? 'Member' : 'Invitation saved'}<span>Opened {dateLabel(record.updatedAt)}</span></p><button className="gd-open-garden" onClick={() => { void open(record); }} disabled={busy}>Open Garden<ArrowUpRight size={19} /></button></div></article>;
              })}</div> : <div className="gd-library-empty"><div className="gd-empty-leaf"><Leaf size={30} /></div><h3>Make a little space.</h3><p>Create a Garden for your circle, or open an invitation from someone you know.</p><button className="gd-text-button" onClick={() => setModal('create')}>Create your first Garden<ArrowUpRight size={17} /></button></div>}
              <p className="gd-library-foot">Every member's browser keeps the Garden's chain and validates it. There is no Garden server.</p>
            </main>}
    {vault && modal === 'create' && <CreateGardenDialog onClose={() => setModal(null)} onCreate={create} />}
    {vault && modal === 'join' && <JoinGardenDialog initial={pendingInvite} onClose={() => { setModal(null); setPendingInvite(''); }} onJoin={join} />}
    {vault && modal === 'account' && <AccountSettings vault={vault} onClose={() => setModal(null)} onName={rename} />}
    {session && modal === 'invite' && <InviteDialog node={session} onClose={() => setModal(null)} />}
    {session && modal === 'leave' && <LeaveGardenDialog node={session} onClose={() => setModal(null)} onLeave={leave} />}
    {vault && removing && <RemoveGardenDialog garden={removing} onClose={() => setRemoving(null)} onRemove={remove} />}
  </div>;
}
