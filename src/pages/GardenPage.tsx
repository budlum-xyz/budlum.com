import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Leaf, Link2, LockKeyhole, Sprout } from 'lucide-react';
import { asset, pageHref } from '../metadata';
import { ErrorNotice, Spinner, friendly } from '../garden/components';
import { secureBrowserAvailable } from '../garden/crypto';
import { GardenVault, STALE_GARDEN_MS, deviceName, legacyDataPresent, removeLegacyData, sweepOrphans } from '../garden/vault';
import { createGarden, GardenNode, joinGarden } from '../garden/node';
import { looksLikeInvite, parseInvite, type Invite } from '../garden/invite';
import { InviteDialog, JoinPanel, LeaveGardenDialog, PairingDialog } from '../garden/RoomDialogs';
import { RoomWorkspace } from '../garden/RoomWorkspace';
import { SelfTestList } from '../garden/StatusPanel';
import { runSelfTest, type SelfTestStep } from '../garden/selftest';
import '../garden/garden.css';

const emptySubscribe = () => () => {};
type TestHooks = { __gardenLimits?: Record<string, unknown> };
/** Limits a test harness sets before the page loads; a real visitor never has them. */
const testLimits = () => (window as unknown as TestHooks).__gardenLimits;
/** A Garden this device started that nobody joined and nothing was shared in: it can give way to an invitation. */
async function untouched(vault: GardenVault) {
  const record = await vault.garden();
  return Boolean(record?.genesis && record.genesis.host === vault.publicKey && (await vault.keys('commit/')).length === 0);
}
type Phase = 'boot' | 'unsupported' | 'welcome' | 'join' | 'garden';

/** Read an invitation from the address, then take it out of the address bar and history. */
function takeInvite(): { invite: Invite | null; problem: string } {
  const hash = location.hash;
  if (!hash) return { invite: null, problem: '' };
  history.replaceState(null, '', location.pathname + location.search);
  if (hash.startsWith('#invite=')) return { invite: null, problem: 'This invitation is from the earlier Garden Web and cannot open the new Gardens. Ask for a new one.' };
  if (!hash.startsWith('#join=')) return { invite: null, problem: '' };
  try { return { invite: parseInvite(location.origin + location.pathname + hash), problem: '' }; }
  catch (cause) { return { invite: null, problem: friendly(cause) }; }
}

export function GardenPage() {
  const [phase, setPhase] = useState<Phase>('boot');
  const [name, setName] = useState('');
  const [session, setSession] = useState<GardenNode | null>(null);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [steps, setSteps] = useState<SelfTestStep[]>([]);
  const [testPassed, setTestPassed] = useState<boolean | null>(null);
  const [legacy, setLegacy] = useState(false);
  const [modal, setModal] = useState<'invite' | 'pair' | 'leave' | null>(null);
  const [title, setTitle] = useState('');
  const [approval, setApproval] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [clipboard, setClipboard] = useState<Invite | null>(null);
  const activeRef = useRef<GardenNode | null>(null);
  const readSnapshot = useCallback(() => session?.snapshot || null, [session]);
  const live = useSyncExternalStore(session?.subscribe || emptySubscribe, readSnapshot, () => null);

  const open = useCallback(async (vault: GardenVault, deviceLabel: string) => {
    const record = await vault.garden();
    if (!record) { await vault.destroy(); throw new Error('This device held an incomplete Garden. It was removed.'); }
    const node = new GardenNode(vault, record, deviceLabel);
    activeRef.current?.stop();
    activeRef.current = node; setSession(node); setPhase('garden');
    // The test harness, and only it, reads the node directly.
    if (testLimits()) (window as unknown as { __gardenNode?: GardenNode }).__gardenNode = node;
    await node.start();
  }, []);
  const selfTest = useCallback(async () => {
    setTestPassed(null);
    const result = await runSelfTest(setSteps);
    setTestPassed(result.ok);
    return result.ok;
  }, []);

  useEffect(() => {
    let alive = true;
    if (!secureBrowserAvailable()) { setPhase('unsupported'); return; }
    const taken = takeInvite();
    if (taken.problem) setError(taken.problem);
    void (async () => {
      const label = await deviceName();
      if (!alive) return;
      setName(label);
      setLegacy(await legacyDataPresent().catch(() => false));
      const vault = await GardenVault.current();
      await sweepOrphans();
      if (vault && taken.invite && taken.invite.chainId !== vault.chainId && await untouched(vault)) await vault.destroy();
      else if (vault) {
        const record = await vault.garden();
        // A member nobody could reach for a week treats its Garden as over; the host keeps its own Garden.
        if (record && record.genesis?.host !== vault.publicKey && Date.now() - record.lastContact > STALE_GARDEN_MS) {
          await vault.destroy();
          setNotice('This device had not reached its Garden for a week, so the Garden was removed from it.');
        } else {
          if (taken.invite && taken.invite.chainId !== vault.chainId) setNotice('This device already belongs to a Garden. Leave it first to join another one.');
          await open(vault, label);
          return;
        }
      }
      if (!alive) return;
      setInvite(taken.invite);
      setPhase(taken.invite ? 'join' : 'welcome');
      const passed = await selfTest();
      // Opened without an invitation and bound to nothing: start a Garden and show its invitation.
      if (alive && passed && !taken.invite && !(await GardenVault.current())) {
        const created = await createGarden(label, { limits: testLimits() });
        if (!alive) return;
        await open(created, label);
        setModal('invite');
      }
    })().catch((cause) => { if (alive) { setError(friendly(cause)); setPhase('welcome'); } });
    const close = () => activeRef.current?.stop();
    const network = () => activeRef.current?.networkChanged();
    window.addEventListener('pagehide', close);
    window.addEventListener('online', network);
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
    connection?.addEventListener('change', network);
    return () => { alive = false; close(); window.removeEventListener('pagehide', close); window.removeEventListener('online', network); connection?.removeEventListener('change', network); };
  }, [open, selfTest]);
  useEffect(() => {
    // A single package: Garden installs as an app and opens offline.
    const manifest = document.createElement('link');
    manifest.rel = 'manifest'; manifest.href = pageHref('garden/manifest.webmanifest');
    document.head.append(manifest);
    if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register(pageHref('garden/sw.js'), { scope: pageHref('garden/') }).catch(() => {});
    return () => manifest.remove();
  }, []);
  useEffect(() => {
    // The Garden ended for this device: it left, or every member did.
    if (!session || !session.hasEnded) return;
    const ended = session.hasEnded;
    activeRef.current = null; setSession(null); setModal(null); setPhase('welcome');
    setNotice(ended === 'retired' ? 'This Garden has ended. Everyone has left, and nothing of it remains on this device.' : 'You left the Garden. Nothing of it remains on this device.');
    void selfTest();
  }, [live, session, selfTest]);

  const start = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (testPassed === false) throw new Error('This device did not pass its self-test, so it cannot keep a Garden.');
      const vault = await createGarden(name, { title: title.trim() || undefined, approval, limits: testLimits() });
      await open(vault, name);
    } catch (cause) { setError(friendly(cause)); } finally { setBusy(false); }
  };
  const join = async (chosen: Invite) => {
    if (testPassed === false) throw new Error('This device did not pass its self-test, so it cannot keep a Garden.');
    setNotice('');
    const vault = await joinGarden(chosen);
    await open(vault, name);
  };
  /** Join another Garden from inside an untouched Garden of this device's own. */
  const switchTo = async (chosen: Invite) => {
    const current = activeRef.current;
    if (!current || !await untouched(current.vault)) throw new Error('This device already belongs to a Garden. Leave it first to join another one.');
    current.stop(); activeRef.current = null; setSession(null); setModal(null); setClipboard(null);
    await current.vault.destroy();
    setPhase('boot');
    try { await join(chosen); } catch (cause) { setPhase('welcome'); setError(friendly(cause)); }
  };
  useEffect(() => {
    // The clipboard is read when the page comes forward, only where the browser already allows it.
    const check = async () => {
      if (document.visibilityState !== 'visible' || !navigator.clipboard?.readText || !navigator.permissions?.query) return;
      try {
        const permission = await navigator.permissions.query({ name: 'clipboard-read' as PermissionName });
        if (permission.state !== 'granted') return;
        const text = await navigator.clipboard.readText();
        if (!looksLikeInvite(text)) return;
        const found = parseInvite(text);
        if (found.chainId !== activeRef.current?.vault.chainId) setClipboard(found);
      } catch { /* Nothing else on the clipboard is read or kept. */ }
    };
    void check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, []);
  const leave = async () => {
    const node = session;
    if (!node) return;
    const finalized = await node.leave();
    activeRef.current = null; setSession(null); setModal(null); setPhase('welcome');
    setNotice(finalized ? 'You left the Garden. Nothing of it remains on this device.' : 'This Garden was deleted from this device. The other members did not record your departure yet; they will see you as away.');
    void selfTest();
  };

  return <div className="gd-app">
    <header className="gd-app-header">
      <a className="gd-budlum" href={pageHref()} aria-label="Budlum home"><img src={asset('wordmark.svg')} width="142" height="18" alt="Budlum" /></a>
      <a className="gd-brand" href={pageHref('garden/')}><Leaf size={22} /><span>Garden</span><small>WEB</small></a>
      <a className="gd-site-return" href={pageHref()} aria-label="Return to Budlum"><ArrowLeft size={16} /><span>Budlum</span></a>
    </header>
    {phase === 'boot' ? <main id="main-content" tabIndex={-1} className="gd-boot"><Leaf size={40} /><Spinner label="Opening Garden…" /><noscript>Enable JavaScript to use Garden.</noscript></main>
      : phase === 'unsupported' ? <main id="main-content" tabIndex={-1} className="gd-boot"><LockKeyhole size={36} /><h1>Open Garden securely.</h1><p>Garden needs HTTPS and a browser with private storage, Web Crypto and peer connections.</p><a className="gd-button gd-button--primary" href="https://budlum.com/garden/">Open the secure site</a></main>
        : phase === 'garden' && session ? <main id="main-content" tabIndex={-1} className="gd-workspace-shell">
          {notice && <div className="gd-room-notice" role="status">{notice}</div>}
          {clipboard && <div className="gd-room-notice" role="status">The clipboard holds an invitation to Garden {clipboard.chainId}. <button className="gd-text-button" onClick={() => { const chosen = clipboard; setClipboard(null); void switchTo(chosen).catch((cause) => setError(friendly(cause))); }}>Join it</button> <button className="gd-text-button" onClick={() => setClipboard(null)}>Dismiss</button></div>}
          {error && <ErrorNotice onClose={() => setError('')}>{error}</ErrorNotice>}
          <RoomWorkspace node={session} name={name} onName={setName} onSwitch={switchTo} onBack={() => { location.href = pageHref(); }} onLeave={() => setModal('leave')} onInvite={() => setModal('invite')} onPair={() => setModal('pair')} />
        </main>
          : <main id="main-content" tabIndex={-1} className="gd-library">
            <div className="gd-library-hero"><div><span className="gd-eyebrow">GARDEN</span><h1>A network<br /><em>of your own.</em></h1><p>Start a Garden and everyone you invite becomes a validator. What you share is kept by your members, on their devices, never on a server.</p></div><div className="gd-library-art" aria-hidden="true"><img src={asset('hero-art-1536.webp')} alt="" /></div></div>
            {notice && <div className="gd-room-notice" role="status">{notice}</div>}
            {error && <ErrorNotice onClose={() => setError('')}>{error}</ErrorNotice>}
            {legacy && <div className="gd-room-notice" role="status">This browser still holds data from the earlier Garden Web, which kept spaces behind a passphrase. It cannot join the new Gardens. <button className="gd-text-button" onClick={() => { void removeLegacyData().then(() => setLegacy(false)).catch((cause) => setError(friendly(cause))); }}>Remove the old data</button></div>}
            <div className="gd-welcome">
              {clipboard && phase !== 'join' && <div className="gd-room-notice" role="status">The clipboard holds a Garden invitation. <button className="gd-text-button" onClick={() => { setInvite(clipboard); setClipboard(null); setPhase('join'); }}>Use it</button></div>}
              {phase === 'join' ? <JoinPanel initial={invite} onJoin={join} onCancel={() => { setInvite(null); setPhase('welcome'); }} />
                : <section className="gd-panel" aria-label="Start a Garden">
                  <h2>Start a Garden</h2>
                  <form onSubmit={(event) => { void start(event); }}>
                    <label className="gd-label">Garden name<input name="garden-name" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={64} placeholder={`${name || 'Member'}'s Garden`} /></label>
                    <label className="gd-check-row"><input type="checkbox" checked={approval} onChange={(event) => setApproval(event.target.checked)} /><span><strong>Approve new members</strong><small>People with an invitation wait until you admit them.</small></span></label>
                    <button className="gd-button gd-button--primary gd-full" disabled={busy || testPassed === false} type="submit">{busy ? <Spinner label="Starting…" /> : <><Sprout size={18} />Start a Garden<ArrowRight size={18} /></>}</button>
                  </form>
                  <button className="gd-button gd-button--secondary gd-full" onClick={() => { setInvite(null); setPhase('join'); }}><Link2 size={18} />Join with an invitation</button>
                  <p className="gd-small">You join as <strong>{name}</strong>. A device belongs to one Garden at a time.</p>
                </section>}
              <section className="gd-panel" aria-label="This device">
                <h2>This device</h2>
                {steps.length ? <SelfTestList steps={steps} /> : <Spinner label="Testing this device…" />}
                {testPassed === false && <ErrorNotice>This device cannot keep a Garden: {steps.find((step) => step.ok === false)?.label.toLowerCase()} failed.</ErrorNotice>}
              </section>
            </div>
            <p className="gd-library-foot">Every member keeps the chain, holds a share of the content and signs blocks. There is no Garden server.</p>
          </main>}
    {session && modal === 'invite' && <InviteDialog node={session} onClose={() => setModal(null)} onPair={() => setModal('pair')} />}
    {session && modal === 'pair' && <PairingDialog node={session} onClose={() => setModal(null)} />}
    {session && modal === 'leave' && <LeaveGardenDialog node={session} onClose={() => setModal(null)} onLeave={leave} />}
  </div>;
}
