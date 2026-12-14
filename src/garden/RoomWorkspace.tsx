import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Activity, ArrowLeft, Blocks, Boxes, Clock3, Download, ImagePlus, Images, Leaf, MessageCircle, Plus, QrCode, Reply, ScanLine, Search, Send, ShieldCheck, UserPlus, Users, X } from 'lucide-react';
import type { FeedEntry, GardenSnapshot } from './types';
import type { GardenNode } from './node';
import type { Invite } from './invite';
import { Avatar, Dialog, ErrorNotice, Spinner, bytesLabel, dateLabel, download, friendly, timeLabel } from './components';
import { ObjectDialog, ReadBackDialog, TraceDialog } from './RoomDialogs';
import { StatusPanel } from './StatusPanel';

type Tab = 'chat' | 'posts' | 'photos' | 'people' | 'chain' | 'status';
const tabs = [
  { id: 'chat' as const, title: 'Chat', icon: MessageCircle },
  { id: 'posts' as const, title: 'Posts', icon: Leaf },
  { id: 'photos' as const, title: 'Photos', icon: Images },
  { id: 'people' as const, title: 'People', icon: Users },
  { id: 'chain' as const, title: 'Chain', icon: Blocks },
  { id: 'status' as const, title: 'Status', icon: Activity },
];
export function connectionLabel(snapshot: GardenSnapshot) {
  if (snapshot.connection === 'error') return 'Needs attention';
  if (snapshot.membership === 'waiting') return 'Waiting for approval';
  if (snapshot.membership === 'turned-away') return 'Request declined';
  if (snapshot.membership === 'refused') return 'Cannot join';
  const seated = snapshot.membership === 'Active' || snapshot.membership === 'Suspended';
  if (!snapshot.isHost && seated && !snapshot.hostPresent && snapshot.status !== 'Unknown') return 'Waiting for host';
  if (snapshot.connection === 'online') {
    if (snapshot.isHost) return 'Hosting';
    if (snapshot.membership !== 'Active' && snapshot.membership !== 'Suspended') return 'Joining';
    return snapshot.hostPresent ? 'Connected' : 'Waiting for host';
  }
  return snapshot.connection === 'connecting' ? 'Connecting' : 'Offline';
}
const entryText = (entry: FeedEntry) => (entry.kind === 'image' ? entry.caption : entry.text) ?? '';

function SharedImage({ entry, node }: { entry: FeedEntry; node: GardenNode }) {
  const [url, setURL] = useState('');
  const [broken, setBroken] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    let alive = true;
    let current = '';
    setBroken(false); setURL('');
    void node.image(entry.contentId).then((blob) => {
      if (!alive) return;
      current = URL.createObjectURL(blob); setURL(current);
    }).catch(() => { if (alive) setBroken(true); });
    return () => { alive = false; if (current) URL.revokeObjectURL(current); };
  }, [entry.contentId, entry.mime, node, entry.ready]);
  const save = async () => { const blob = await node.image(entry.contentId); download(blob, `garden-${entry.contentId.slice(0, 12)}.${blob.type.split('/')[1] || 'img'}`); };
  if (!url || broken) return <div className="gd-image-wait"><Images size={26} /><span>{broken ? 'Not enough of the members holding this image are online.' : 'Rebuilding the image from its symbols…'}</span></div>;
  return <>
    <button className="gd-image-button" aria-label="Open shared image" onClick={() => setExpanded(true)}><img src={url} alt={entry.caption || 'Shared image'} onError={() => setBroken(true)} loading="lazy" /></button>
    <button className="gd-small-action" onClick={() => { void save(); }}><Download size={14} />Download image</button>
    {expanded && <Dialog title={entry.caption || 'Shared image'} wide onClose={() => setExpanded(false)}><img className="gd-expanded-image" src={url} alt={entry.caption || 'Shared image'} /><button className="gd-button gd-button--secondary" onClick={() => { void save(); }}><Download size={16} />Download image</button></Dialog>}
  </>;
}

function EntryCard({ entry, node, snapshot, onReply, onTrace, onInspect, post = false }: { entry: FeedEntry; node: GardenNode; snapshot: GardenSnapshot; onReply: (entry: FeedEntry) => void; onTrace: (id: string) => void; onInspect: (entry: FeedEntry) => void; post?: boolean }) {
  const mine = entry.author === snapshot.me;
  const quoted = entry.replyTo ? snapshot.entries.find((item) => item.contentId === entry.replyTo) : null;
  const time = entry.stage === 'final' ? entry.time : Date.now();
  return <article className={`gd-entry${mine ? ' gd-entry--mine' : ''}${post ? ' gd-entry--post' : ''}`} data-entry={entry.id}>
    <Avatar name={entry.name} identity={entry.author} small />
    <div className="gd-entry-body">
      <div className="gd-entry-meta"><strong>{mine ? 'You' : entry.name}</strong><time dateTime={new Date(time).toISOString()}>{post ? dateLabel(time) + ' · ' : ''}{timeLabel(time)}</time><span className="gd-signature" role="img" title="Signed by its author" aria-label="Signed by its author"><ShieldCheck size={13} /></span></div>
      <div className="gd-entry-content">
        {entry.replyTo && <div className="gd-quote"><strong>{quoted?.name || 'Earlier message'}</strong><span>{quoted ? entryText(quoted).slice(0, 160) || 'Shared image' : 'Shared content'}</span></div>}
        {entry.kind === 'image' && <SharedImage entry={entry} node={node} />}
        {entry.kind === 'image' ? entry.caption && <p>{entry.caption}</p> : entry.text !== null ? <p>{entry.text}</p> : <p className="gd-muted">Rebuilding from the members who hold it…</p>}
      </div>
      <div className="gd-entry-foot">
        <button className="gd-small-action" onClick={() => onReply(entry)}><Reply size={13} />Reply</button>
        <button className="gd-small-action" aria-label="How this is kept" onClick={() => onInspect(entry)}><Boxes size={13} />B.U.D.</button>
        {entry.stage === 'final'
          ? <button className="gd-small-action gd-final" onClick={() => onTrace(entry.id)} aria-label={`Final in block ${entry.height}`}><ShieldCheck size={13} />Final · block {entry.height}</button>
          : <span className="gd-delivery"><Clock3 size={12} />Waiting for finality</span>}
      </div>
    </div>
  </article>;
}

function PostDialog({ node, onClose }: { node: GardenNode; onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await node.publish('post', text); onClose(); } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  return <Dialog title="Share a post" onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={(event) => { void submit(event); }}>
      <label className="gd-label">Your post<textarea aria-label="Your post" value={text} onChange={(event) => setText(event.target.value)} rows={7} maxLength={12000} placeholder="An idea, an update, something worth keeping…" required autoFocus /></label>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      <button className="gd-button gd-button--primary gd-full" disabled={busy || !text.trim()}>{busy ? <Spinner label="Sharing…" /> : <><Leaf size={17} />Publish post</>}</button>
    </form>
  </Dialog>;
}

function statusLabel(status: string) { return status === 'Active' ? 'Validator' : status === 'Suspended' ? 'Away' : status === 'Left' ? 'Left' : 'Waiting for approval'; }

export function RoomWorkspace({ node, onBack, onLeave, onInvite, onPair, name, onName, onSwitch }: { node: GardenNode; onBack: () => void; onLeave: () => void; onInvite: () => void; onPair: () => void; name: string; onName: (name: string) => void; onSwitch: (invite: Invite) => Promise<void> }) {
  const snapshot = useSyncExternalStore(node.subscribe, () => node.snapshot, () => node.snapshot);
  const [tab, setTab] = useState<Tab>('chat');
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<File | null>(null);
  const [selectedURL, setSelectedURL] = useState('');
  const [reply, setReply] = useState<FeedEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [postOpen, setPostOpen] = useState(false);
  const [trace, setTrace] = useState<string | null>(null);
  const [inspect, setInspect] = useState<FeedEntry | null>(null);
  const [readBack, setReadBack] = useState(false);
  const [visible, setVisible] = useState(100);
  const file = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const online = snapshot.validators.filter((validator) => validator.status === 'Active' && validator.present).length;
  const waiting = snapshot.validators.filter((validator) => validator.status === 'Waiting');
  const canSend = node.canPublish;
  const inTab = (entry: FeedEntry) => tab === 'chat' ? entry.kind !== 'post' : tab === 'posts' ? entry.kind !== 'message' : entry.kind === 'image';
  const filtered = snapshot.entries.filter((entry) => inTab(entry) && (!search || (entryText(entry) + ' ' + entry.name).toLowerCase().includes(search.toLowerCase())));
  const hasEarlier = filtered.length > visible;
  useEffect(() => {
    if (!selected) { setSelectedURL(''); return; }
    const url = URL.createObjectURL(selected); setSelectedURL(url);
    return () => URL.revokeObjectURL(url);
  }, [selected]);
  useEffect(() => {
    if (tab === 'chat' && nearBottom.current && messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [snapshot.entries.length, tab]);
  const respond = (entry: FeedEntry) => { setReply(entry); setTab('chat'); setTimeout(() => textarea.current?.focus(), 0); };
  const send = async (event: FormEvent) => {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try {
      await node.publish(selected ? 'image' : 'message', text, selected || undefined, reply?.contentId || null);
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
  const placeholder = selected ? 'Add a short caption…' : canSend ? 'Write a message…' : snapshot.membership === 'waiting' ? 'Waiting for the host to approve you' : snapshot.membership === 'refused' ? 'This device cannot join this Garden' : 'Join the Garden to start sharing';
  return <div className="gd-workspace">
    <aside className="gd-sidebar">
      <button className="gd-back-button" onClick={onBack}><ArrowLeft size={16} />Budlum</button>
      <div className="gd-room-mark"><Leaf size={28} /><strong>{snapshot.title}</strong><span>{snapshot.isHost ? 'Your Garden' : 'Member'}</span></div>
      <nav className="gd-workspace-nav" aria-label="Garden sections">{tabs.map((item) => <button key={item.id} className={tab === item.id ? 'is-active' : ''} aria-pressed={tab === item.id} onClick={() => { setTab(item.id); setSearch(''); }}><item.icon size={19} /><span>{item.title}</span>{item.id === 'people' && snapshot.isHost && waiting.length > 0 && <b>{waiting.length}</b>}</button>)}</nav>
      <div className="gd-sidebar-foot"><span><ShieldCheck size={15} />Kept by its members</span><button onClick={onLeave}>Leave Garden</button></div>
    </aside>
    <section className="gd-room-main" aria-label={snapshot.title}>
      <div className="gd-room-head">
        <div><span className="gd-eyebrow">YOUR SHARED SPACE</span><h1>{snapshot.title}</h1><div className="gd-room-status"><span className={`gd-dot ${snapshot.connection === 'online' && (snapshot.hostPresent || snapshot.isHost) ? 'is-online' : ''}`} /><span role="status">{connectionLabel(snapshot)}</span><span className="gd-status-separator">·</span><span>{online} online</span><span className="gd-status-separator">·</span><span>Block {snapshot.height}</span></div></div>
        <div className="gd-room-head-actions"><button className="gd-button gd-button--primary gd-invite-button" aria-label="Invite people" disabled={snapshot.status === 'Unknown'} onClick={onInvite}><UserPlus size={17} /><span>Invite people</span></button>{snapshot.connectedPeers === 0 && !(snapshot.isHost && snapshot.validators.filter((validator) => validator.status === 'Active').length <= 1) && <button className="gd-button gd-button--secondary" aria-label="Pair directly" title="Connect to a member by QR code, without any server" onClick={onPair}><QrCode size={17} /><span>Pair directly</span></button>}<button className="gd-icon-button" aria-label="Read content back" title="Read content back" disabled={snapshot.status === 'Unknown'} onClick={() => setReadBack(true)}><ScanLine size={18} /></button><button className="gd-icon-button gd-mobile-leave" aria-label="Status of this validator" onClick={() => setTab('status')}><Activity size={18} /></button></div>
      </div>
      {snapshot.error && <div className="gd-alert-row"><ErrorNotice onClose={snapshot.connection === 'error' ? undefined : () => node.clearError()}>{snapshot.error}</ErrorNotice><button className="gd-text-button" onClick={() => node.retry()}>Try again</button></div>}
      {!snapshot.error && snapshot.notice && <div className="gd-room-notice" role="status">{snapshot.notice}</div>}
      {snapshot.isHost && waiting.length > 0 && tab !== 'people' && <button className="gd-request-notice" onClick={() => setTab('people')}><Users size={17} />{waiting.length === 1 ? 'Someone is waiting to join.' : `${waiting.length} people are waiting to join.`}<span>Review requests</span></button>}
      {['chat', 'posts', 'photos'].includes(tab) && <div className="gd-content-toolbar"><h2>{tab === 'chat' ? 'Conversation' : tab === 'posts' ? 'The noticeboard' : 'Shared photos'}</h2><label className="gd-search"><Search size={16} /><input aria-label="Search this Garden" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" /></label>{tab === 'posts' && <button className="gd-icon-button" aria-label="Write a post" disabled={!canSend} onClick={() => setPostOpen(true)}><Plus size={20} /></button>}{tab === 'photos' && <button className="gd-icon-button" aria-label="Share a photo" disabled={!canSend} onClick={() => file.current?.click()}><ImagePlus size={20} /></button>}</div>}
      {tab === 'chat' && <>
        <div className="gd-messages" ref={messages} role="log" aria-label="Garden conversation" aria-live="polite" onScroll={(event) => { const element = event.currentTarget; nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 120; }}>
          {hasEarlier && <button className="gd-load-earlier" onClick={() => setVisible(visible + 100)}>Load earlier content</button>}
          {filtered.length ? filtered.slice(-visible).map((entry) => <EntryCard key={entry.id} entry={entry} node={node} snapshot={snapshot} onReply={respond} onTrace={setTrace} onInspect={setInspect} />) : <div className="gd-empty"><MessageCircle size={36} /><h3>{search ? 'No matches yet.' : 'Say the first hello.'}</h3><p>{search ? 'Try another word or name.' : 'This is your conversation. Invite someone and make it yours.'}</p></div>}
        </div>
        <form className="gd-composer" onSubmit={(event) => { void send(event); }}>
          {reply && <div className="gd-composer-reply"><Reply size={16} /><div><strong>Replying to {reply.name}</strong><span>{entryText(reply).slice(0, 120) || 'Shared image'}</span></div><button type="button" className="gd-icon-button" aria-label="Cancel reply" onClick={() => setReply(null)}><X size={17} /></button></div>}
          {selected && <div className="gd-selected-image"><img src={selectedURL} alt="Image ready to share" /><span>{selected.name}</span><button type="button" className="gd-icon-button" aria-label="Remove selected image" onClick={() => setSelected(null)}><X size={17} /></button></div>}
          {error && <ErrorNotice onClose={() => setError('')}>{error}</ErrorNotice>}
          <div className="gd-composer-row"><button className="gd-icon-button" type="button" aria-label="Attach image" disabled={!canSend || busy} onClick={() => file.current?.click()}><ImagePlus size={21} /></button><textarea ref={textarea} aria-label="Message" placeholder={placeholder} value={text} onChange={(event) => setText(event.target.value)} rows={2} maxLength={selected ? 128 : 12000} disabled={!canSend || busy} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (text.trim() || selected) void send(event); } }} /><button className="gd-send" type="submit" aria-label="Send message" disabled={!canSend || busy || (!text.trim() && !selected)}>{busy ? <span className="gd-spinner" /> : <Send size={20} />}</button></div>
          <div className="gd-composer-foot"><span>{snapshot.transfer ? 'Fetching content from members…' : <><ShieldCheck size={12} />Signed by you, final by the Garden</>}</span><span>Shift + Enter for a new line</span></div>
        </form>
      </>}
      {tab === 'posts' && <div className="gd-posts">{hasEarlier && <button className="gd-load-earlier" onClick={() => setVisible(visible + 100)}>Load earlier content</button>}<button className="gd-post-prompt" onClick={() => setPostOpen(true)} disabled={!canSend}><Avatar name={name} identity={snapshot.me} /><span>What’s growing in your Garden?</span><Plus size={20} /></button>{filtered.length ? filtered.slice(-visible).reverse().map((entry) => <EntryCard key={entry.id} post entry={entry} node={node} snapshot={snapshot} onReply={respond} onTrace={setTrace} onInspect={setInspect} />) : <div className="gd-empty"><Leaf size={36} /><h3>{search ? 'No matching posts.' : 'Plant the first idea.'}</h3><p>Updates, thoughts and things worth keeping together.</p></div>}</div>}
      {tab === 'photos' && <div className="gd-photos">{hasEarlier && <button className="gd-load-earlier" onClick={() => setVisible(visible + 100)}>Load earlier content</button>}{filtered.length ? filtered.slice(-visible).reverse().map((entry) => <article className="gd-photo-card" key={entry.id}><SharedImage entry={entry} node={node} /><div><strong>{entry.name}</strong><p>{entry.caption}</p></div></article>) : <div className="gd-empty"><Images size={36} /><h3>{search ? 'No matching photos.' : 'A little more colour.'}</h3><p>Photos shared in this Garden will gather here.</p><button className="gd-button gd-button--secondary" disabled={!canSend} onClick={() => file.current?.click()}><ImagePlus size={17} />Share a photo</button></div>}</div>}
      {tab === 'people' && <div className="gd-people">
        {snapshot.isHost && waiting.length > 0 && <section className="gd-join-requests"><h2>Waiting to join</h2>{waiting.map((request) => <div className="gd-person" key={request.key}><Avatar name={request.name} identity={request.key} /><div><strong>{request.name}</strong><span>Asked to join with the invitation</span></div><button className="gd-button gd-button--primary" disabled={!node.canManage} onClick={() => { void node.admit(request.key, true).catch((cause) => setError(friendly(cause))); }}>Approve</button><button className="gd-icon-button" aria-label={`Decline ${request.name}`} disabled={!node.canManage} onClick={() => { void node.admit(request.key, false).catch((cause) => setError(friendly(cause))); }}><X size={18} /></button></div>)}</section>}
        <div className="gd-section-title"><h2>Your people</h2><span>{snapshot.validators.filter((validator) => validator.status !== 'Waiting').length} validators</span></div>
        {snapshot.validators.filter((validator) => validator.status !== 'Waiting').map((validator) => <div className="gd-person" key={validator.key}><Avatar name={validator.name} identity={validator.key} /><div><strong>{validator.name}{validator.key === snapshot.me ? ' (you)' : ''}{validator.host && <small className="gd-host-label">Host</small>}</strong><span><i className={`gd-dot ${validator.present && validator.status === 'Active' ? 'is-online' : ''}`} />{validator.status !== 'Active' ? statusLabel(validator.status) : validator.present ? validator.connected ? 'Online · connected' : 'Online' : 'Offline'}</span><code>{validator.key.slice(0, 8)}…{validator.key.slice(-6)}</code></div>{validator.publishedBytes > 0 && <span className="gd-small">{bytesLabel(validator.publishedBytes)} shared</span>}</div>)}
        {error && <ErrorNotice onClose={() => setError('')}>{error}</ErrorNotice>}
      </div>}
      {tab === 'chain' && <div className="gd-settings"><div className="gd-settings-content">
        <h2>This Garden’s chain</h2>
        <div className="gd-settings-card"><dl className="gd-trace">
          <dt>Status</dt><dd>{snapshot.status === 'Unknown' ? 'Not connected yet' : snapshot.status}</dd>
          <dt>Height</dt><dd>{snapshot.height}</dd>
          <dt>Chain id</dt><dd><code>{snapshot.chainId}</code></dd>
          <dt>Validators</dt><dd>{snapshot.validators.filter((validator) => validator.status === 'Active').length} active · {snapshot.connectedPeers} connected to this device</dd>
          <dt>Admission</dt><dd>{snapshot.admission === 'host_approval' ? 'The host approves new members' : snapshot.admission === 'direct' ? 'The invitation is enough' : 'Unknown'}</dd>
          <dt>Rendezvous</dt><dd>{snapshot.rendezvous === 'online' ? 'Reachable for first contact' : snapshot.rendezvous === 'taken' ? 'In use by another device' : snapshot.rendezvous === 'off' ? 'Off; members relay connections and devices pair directly' : 'Unavailable; members relay connections'}</dd>
          <dt>Content</dt><dd>{snapshot.storage.objects} objects · {snapshot.counters.heldSymbols} symbols held here</dd>
        </dl></div>
        <div className="gd-settings-card gd-about"><h3>How this Garden works</h3><p>Every member is a validator. A message is a signed transaction; a leader that rotates between members proposes it in a block, the members sign the block, and the host signs last. A block is final with the host and more than two thirds of the validators.</p><p>Content is kept with B.U.D.: sealed with the Garden's key, cut into segments and coded into symbols. Every active validator holds its share, the chain names only the content id, and any validators holding enough symbols rebuild it, so it outlives any one device. There is no Garden server: a relay only introduces two browsers, members relay introductions too, and two devices can pair directly by QR code.</p></div>
      </div></div>}
      {tab === 'status' && <StatusPanel node={node} snapshot={snapshot} onLeave={onLeave} onPair={onPair} name={name} onName={onName} onSwitch={onSwitch} />}
      <input ref={file} className="gd-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = ''; }} />
    </section>
    {postOpen && <PostDialog node={node} onClose={() => setPostOpen(false)} />}
    {trace && <TraceDialog node={node} id={trace} onClose={() => setTrace(null)} />}
    {inspect && <ObjectDialog node={node} entry={inspect} onClose={() => setInspect(null)} />}
    {readBack && <ReadBackDialog node={node} onClose={() => setReadBack(false)} />}
  </div>;
}
