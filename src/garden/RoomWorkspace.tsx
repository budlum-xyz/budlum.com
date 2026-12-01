import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ArrowLeft, CheckCheck, Clock3, Download, ImagePlus, Images, Leaf, LogOut, MessageCircle, Plus, Reply, Search, Send, Settings2, ShieldCheck, UserPlus, Users, X } from 'lucide-react';
import type { Entry, GardenSnapshot } from './types';
import type { GardenSession } from './session';
import { Avatar, Dialog, ErrorNotice, Spinner, dateLabel, download, friendly, timeLabel } from './components';
import { GardenSettings } from './RoomDialogs';

type Tab = 'chat' | 'posts' | 'photos' | 'people' | 'settings';
const tabs = [
  { id: 'chat' as const, title: 'Chat', icon: MessageCircle },
  { id: 'posts' as const, title: 'Posts', icon: Leaf },
  { id: 'photos' as const, title: 'Photos', icon: Images },
  { id: 'people' as const, title: 'People', icon: Users },
  { id: 'settings' as const, title: 'Settings', icon: Settings2 },
];
function connectionLabel(snapshot: GardenSnapshot) {
  return snapshot.connection === 'online' ? snapshot.role === 'host' ? 'Hosting' : 'Connected'
    : snapshot.connection === 'connecting' ? 'Connecting' : snapshot.connection === 'waiting' ? 'Waiting for host'
      : snapshot.connection === 'error' ? 'Needs attention' : 'Offline';
}

function SharedImage({ entry, session, ready }: { entry: Entry; session: GardenSession; ready: boolean }) {
  const [url, setURL] = useState('');
  const [broken, setBroken] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const asset = entry.payload.asset!;
  useEffect(() => {
    let alive = true;
    let current = '';
    setBroken(false);
    if (ready) void session.image(asset.hash, asset.mime).then((blob) => {
      if (!alive || !blob) return;
      current = URL.createObjectURL(blob); setURL(current);
    }).catch(() => { if (alive) setBroken(true); });
    return () => { alive = false; if (current) URL.revokeObjectURL(current); };
  }, [asset.hash, asset.mime, ready, session]);
  const save = async () => {
    const blob = await session.image(asset.hash, asset.mime);
    if (blob) download(blob, asset.name);
  };
  if (!url || broken) return <div className="gd-image-wait"><Images size={26} /><span>{broken ? 'This image could not be opened.' : ready ? 'Opening image…' : 'Image is arriving…'}</span></div>;
  return <>
    <button className="gd-image-button" aria-label="Open shared image" onClick={() => setExpanded(true)}><img src={url} alt={entry.payload.text || 'Shared image'} onError={() => setBroken(true)} loading="lazy" /></button>
    <button className="gd-small-action" onClick={() => { void save(); }}><Download size={14} />Download image</button>
    {expanded && <Dialog title={asset.name} wide onClose={() => setExpanded(false)}><img className="gd-expanded-image" src={url} alt={entry.payload.text || 'Shared image'} /><button className="gd-button gd-button--secondary" onClick={() => { void save(); }}><Download size={16} />Download image</button></Dialog>}
  </>;
}

function EntryCard({ entry, session, snapshot, onReply, post = false }: { entry: Entry; session: GardenSession; snapshot: GardenSnapshot; onReply: (entry: Entry) => void; post?: boolean }) {
  const mine = entry.payload.author === session.vault.profile.publicKey;
  const quoted = entry.payload.replyTo ? snapshot.entries.find((item) => item.id === entry.payload.replyTo) : null;
  return <article className={`gd-entry${mine ? ' gd-entry--mine' : ''}${post ? ' gd-entry--post' : ''}`} data-entry={entry.id}>
    <Avatar name={entry.payload.name} identity={entry.payload.author} small />
    <div className="gd-entry-body">
      <div className="gd-entry-meta"><strong>{mine ? 'You' : entry.payload.name}</strong><time dateTime={new Date(entry.payload.createdAt).toISOString()}>{post ? dateLabel(entry.payload.createdAt) + ' · ' : ''}{timeLabel(entry.payload.createdAt)}</time><span className="gd-signature" title="Sender signature checked" aria-label="Sender signature checked"><ShieldCheck size={13} /></span></div>
      <div className="gd-entry-content">
        {entry.payload.replyTo && <div className="gd-quote"><strong>{quoted?.payload.name || 'Earlier message'}</strong><span>{quoted?.payload.text.slice(0, 160) || 'Shared content'}</span></div>}
        {entry.payload.asset && <SharedImage entry={entry} session={session} ready={snapshot.assetReady.includes(entry.payload.asset.hash)} />}
        {entry.payload.text && <p>{entry.payload.text}</p>}
      </div>
      <div className="gd-entry-foot"><button className="gd-small-action" onClick={() => onReply(entry)}><Reply size={13} />Reply</button>{mine && <span className="gd-delivery">{entry.receipt ? <><CheckCheck size={13} />{snapshot.role === 'host' && snapshot.connection !== 'online' ? 'Saved' : 'Shared'}</> : <><Clock3 size={12} />Waiting to share</>}</span>}</div>
    </div>
  </article>;
}

function PostDialog({ session, onClose }: { session: GardenSession; onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await session.publish('post', text); onClose(); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  return <Dialog title="Share a post" onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={(event) => { void submit(event); }}>
      <label className="gd-label">Your post<textarea aria-label="Your post" value={text} onChange={(event) => setText(event.target.value)} rows={7} maxLength={12000} placeholder="An idea, an update, something worth keeping…" required autoFocus /></label>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <button className="gd-button gd-button--primary gd-full" disabled={busy || !text.trim()}>{busy ? <Spinner label="Sharing…" /> : <><Leaf size={17} />Publish post</>}</button>
    </form>
  </Dialog>;
}

export function RoomWorkspace({ session, onBack, onLeave, onInvite }: { session: GardenSession; onBack: () => void; onLeave: () => void; onInvite: () => void }) {
  const snapshot = useSyncExternalStore(session.subscribe, () => session.snapshot, () => session.snapshot);
  const [tab, setTab] = useState<Tab>('chat');
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<File | null>(null);
  const [selectedURL, setSelectedURL] = useState('');
  const [reply, setReply] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [postOpen, setPostOpen] = useState(false);
  const [visible, setVisible] = useState(100);
  const file = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const online = snapshot.members.filter((member) => member.online).length;
  const canSend = session.canPublish;
  const oldest = Math.min(...snapshot.entries.filter((entry) => entry.receipt).map((entry) => entry.receipt!.sequence));
  const hasEarlier = !search && (snapshot.entries.filter((entry) => tab === 'chat' ? entry.payload.kind !== 'post' : tab === 'posts' ? entry.payload.kind !== 'message' : entry.payload.kind === 'image').length > visible || (!session.isHost && Number.isFinite(oldest) && oldest > 1));
  const filtered = snapshot.entries.filter((entry) => (!search || (entry.payload.text + ' ' + entry.payload.name).toLowerCase().includes(search.toLowerCase())) && (tab === 'chat' ? entry.payload.kind !== 'post' : tab === 'posts' ? entry.payload.kind !== 'message' : entry.payload.kind === 'image'));
  useEffect(() => {
    if (!selected) { setSelectedURL(''); return; }
    const url = URL.createObjectURL(selected); setSelectedURL(url);
    return () => URL.revokeObjectURL(url);
  }, [selected]);
  useEffect(() => {
    if (tab === 'chat' && nearBottom.current && messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [snapshot.entries.length, snapshot.assetReady.length, tab]);
  const respond = (entry: Entry) => { setReply(entry); setTab('chat'); setTimeout(() => textarea.current?.focus(), 0); };
  const send = async (event: FormEvent) => {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try {
      await session.publish(selected ? 'image' : 'message', text, selected || undefined, reply?.id || null);
      setText(''); setSelected(null); setReply(null); nearBottom.current = true;
      textarea.current?.focus();
    } catch (cause) { setError(friendly(cause)); }
    finally { setBusy(false); }
  };
  const chooseFile = (candidate?: File) => {
    if (!candidate) return;
    if (candidate.size > 4 * 1024 * 1024) { setError('Choose an image smaller than 4 MB.'); return; }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(candidate.type)) { setError('Choose a PNG, JPEG or WebP image.'); return; }
    setSelected(candidate); setTab('chat'); setError('');
  };
  const more = async () => {
    if (filtered.length > visible) setVisible(visible + 100);
    else { try { await session.loadOlder(); setVisible(visible + 50); } catch (cause) { setError(friendly(cause)); } }
  };
  return <div className="gd-workspace">
    <aside className="gd-sidebar">
      <button className="gd-back-button" onClick={onBack}><ArrowLeft size={16} />My Gardens</button>
      <div className="gd-room-mark"><Leaf size={28} /><strong>{snapshot.room.name}</strong><span>{session.isHost ? 'Your Garden' : 'Member'}</span></div>
      <nav className="gd-workspace-nav" aria-label="Garden sections">{tabs.map((item) => <button key={item.id} className={tab === item.id ? 'is-active' : ''} aria-pressed={tab === item.id} onClick={() => { setTab(item.id); setSearch(''); }}><item.icon size={19} /><span>{item.title}</span>{item.id === 'people' && snapshot.requests.length > 0 && <b>{snapshot.requests.length}</b>}</button>)}</nav>
      <div className="gd-sidebar-foot"><span><ShieldCheck size={15} />Private, by invitation</span><button onClick={onLeave}>{session.isHost ? 'Pause hosting' : 'Leave session'}</button></div>
    </aside>
    <section className="gd-room-main" aria-label={snapshot.room.name}>
      <div className="gd-room-head">
        <div><span className="gd-eyebrow">YOUR SHARED SPACE</span><h1>{snapshot.room.name}</h1><div className="gd-room-status"><span className={`gd-dot ${snapshot.connection === 'online' ? 'is-online' : ''}`} /><span role="status">{connectionLabel(snapshot)}</span><span className="gd-status-separator">·</span><span>{online} online</span></div></div>
        <div className="gd-room-head-actions">{session.isHost && <button className="gd-button gd-button--primary gd-invite-button" aria-label="Invite people" disabled={!session.canManage} onClick={onInvite}><UserPlus size={17} /><span>Invite people</span></button>}<button className="gd-icon-button gd-mobile-leave" aria-label={session.isHost ? 'Pause hosting' : 'Leave session'} onClick={onLeave}><LogOut size={18} /></button></div>
      </div>
      {snapshot.error && <div className="gd-alert-row"><ErrorNotice onClose={snapshot.connection === 'error' ? undefined : () => session.clearError()}>{snapshot.error}</ErrorNotice><button className="gd-text-button" onClick={() => session.retry()}>Try again</button></div>}
      {!snapshot.error && snapshot.notice && <div className="gd-room-notice" role="status">{snapshot.notice}{snapshot.connection === 'waiting' && <button className="gd-text-button" onClick={() => session.retry()}>Check again</button>}</div>}
      {snapshot.requests.length > 0 && tab !== 'people' && <button className="gd-request-notice" onClick={() => setTab('people')}><Users size={17} />{snapshot.requests.length === 1 ? 'Someone is waiting to join.' : `${snapshot.requests.length} people are waiting to join.`}<span>Review requests</span></button>}
      {['chat', 'posts', 'photos'].includes(tab) && <div className="gd-content-toolbar"><h2>{tab === 'chat' ? 'Conversation' : tab === 'posts' ? 'The noticeboard' : 'Shared photos'}</h2><label className="gd-search"><Search size={16} /><input aria-label="Search this Garden" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" /></label>{tab === 'posts' && <button className="gd-icon-button" aria-label="Write a post" disabled={!canSend} onClick={() => setPostOpen(true)}><Plus size={20} /></button>}{tab === 'photos' && <button className="gd-icon-button" aria-label="Share a photo" disabled={!canSend} onClick={() => file.current?.click()}><ImagePlus size={20} /></button>}</div>}
      {tab === 'chat' && <>
        <div className="gd-messages" ref={messages} role="log" aria-label="Garden conversation" aria-live="polite" onScroll={(event) => { const node = event.currentTarget; nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 120; }}>
          {hasEarlier && <button className="gd-load-earlier" onClick={() => { void more(); }}>Load earlier content</button>}
          {filtered.length ? filtered.slice(-visible).map((entry) => <EntryCard key={entry.id} entry={entry} session={session} snapshot={snapshot} onReply={respond} />) : <div className="gd-empty"><MessageCircle size={36} /><h3>{search ? 'No matches yet.' : 'Say the first hello.'}</h3><p>{search ? 'Try another word or name.' : 'This is your conversation. Invite someone and make it yours.'}</p></div>}
        </div>
        <form className="gd-composer" onSubmit={(event) => { void send(event); }}>
          {reply && <div className="gd-composer-reply"><Reply size={16} /><div><strong>Replying to {reply.payload.name}</strong><span>{reply.payload.text.slice(0, 120) || 'Shared image'}</span></div><button type="button" className="gd-icon-button" aria-label="Cancel reply" onClick={() => setReply(null)}><X size={17} /></button></div>}
          {selected && <div className="gd-selected-image"><img src={selectedURL} alt="Image ready to share" /><span>{selected.name}</span><button type="button" className="gd-icon-button" aria-label="Remove selected image" onClick={() => setSelected(null)}><X size={17} /></button></div>}
          {error && <ErrorNotice onClose={() => setError('')}>{error}</ErrorNotice>}
          <div className="gd-composer-row"><button className="gd-icon-button" type="button" aria-label="Attach image" disabled={!canSend || busy} onClick={() => file.current?.click()}><ImagePlus size={21} /></button><textarea ref={textarea} aria-label="Message" placeholder={selected ? 'Add a caption…' : canSend ? 'Write a message…' : session.isHost ? 'Connect this host to start sharing' : 'Join the Garden to start sharing'} value={text} onChange={(event) => setText(event.target.value)} rows={2} maxLength={12000} disabled={!canSend || busy} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (text.trim() || selected) void send(event); } }} /><button className="gd-send" type="submit" aria-label="Send message" disabled={!canSend || busy || (!text.trim() && !selected)}>{busy ? <span className="gd-spinner" /> : <Send size={20} />}</button></div>
          <div className="gd-composer-foot"><span>{snapshot.transfer ? 'Sharing an image…' : <><ShieldCheck size={12} />Encrypted between members</>}</span><span>Shift + Enter for a new line</span></div>
        </form>
      </>}
      {tab === 'posts' && <div className="gd-posts">{hasEarlier && <button className="gd-load-earlier" onClick={() => { void more(); }}>Load earlier content</button>}<button className="gd-post-prompt" onClick={() => setPostOpen(true)} disabled={!canSend}><Avatar name={session.vault.profile.name} identity={session.vault.profile.publicKey} /><span>What’s growing in your Garden?</span><Plus size={20} /></button>{filtered.length ? filtered.slice(-visible).reverse().map((entry) => <EntryCard key={entry.id} post entry={entry} session={session} snapshot={snapshot} onReply={respond} />) : <div className="gd-empty"><Leaf size={36} /><h3>{search ? 'No matching posts.' : 'Plant the first idea.'}</h3><p>Updates, thoughts and things worth keeping together.</p></div>}</div>}
      {tab === 'photos' && <div className="gd-photos">{hasEarlier && <button className="gd-load-earlier" onClick={() => { void more(); }}>Load earlier content</button>}{filtered.length ? filtered.slice(-visible).reverse().map((entry) => <article className="gd-photo-card" key={entry.id}><SharedImage entry={entry} session={session} ready={snapshot.assetReady.includes(entry.payload.asset!.hash)} /><div><strong>{entry.payload.name}</strong><p>{entry.payload.text}</p></div></article>) : <div className="gd-empty"><Images size={36} /><h3>{search ? 'No matching photos.' : 'A little more colour.'}</h3><p>Photos shared in this Garden will gather here.</p><button className="gd-button gd-button--secondary" disabled={!canSend} onClick={() => file.current?.click()}><ImagePlus size={17} />Share a photo</button></div>}</div>}
      {tab === 'people' && <div className="gd-people">
        {snapshot.requests.length > 0 && <section className="gd-join-requests"><h2>Waiting to join</h2>{snapshot.requests.map((request) => <div className="gd-person" key={request.peerId}><Avatar name={request.name} identity={request.publicKey} /><div><strong>{request.name}</strong><span>Wants to join your Garden</span></div><button className="gd-button gd-button--primary" onClick={() => { void session.approve(request.peerId, true).catch((cause) => setError(friendly(cause))); }}>Approve</button><button className="gd-icon-button" aria-label={`Decline ${request.name}`} onClick={() => { void session.approve(request.peerId, false).catch((cause) => setError(friendly(cause))); }}><X size={18} /></button></div>)}</section>}
        <div className="gd-section-title"><h2>Your people</h2><span>{snapshot.members.length} members</span></div>
        {snapshot.members.map((member) => <div className="gd-person" key={member.publicKey}><Avatar name={member.name} identity={member.publicKey} /><div><strong>{member.name}{member.publicKey === session.vault.profile.publicKey ? ' (you)' : ''}{member.publicKey === snapshot.room.owner && <small className="gd-host-label">Host</small>}</strong><span><i className={`gd-dot ${member.online ? 'is-online' : ''}`} />{member.online ? 'Online' : 'Offline'}</span><code>{member.publicKey.slice(0, 8)}…{member.publicKey.slice(-6)}</code></div>{session.isHost && member.publicKey !== session.vault.profile.publicKey && <button className="gd-text-button gd-danger-text" onClick={() => { if (window.confirm(`Remove ${member.name}? The invitation link will also be replaced.`)) void session.removeMember(member.publicKey).catch((cause) => setError(friendly(cause))); }}>Remove</button>}</div>)}
        {error && <ErrorNotice onClose={() => setError('')}>{error}</ErrorNotice>}
      </div>}
      {tab === 'settings' && <div className="gd-settings"><GardenSettings session={session} /></div>}
      <input ref={file} className="gd-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = ''; }} />
    </section>
    {postOpen && <PostDialog session={session} onClose={() => setPostOpen(false)} />}
  </div>;
}
