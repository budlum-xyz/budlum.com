import { useCallback, useEffect, useRef, useState } from 'react';

const CORE = 'https://github.com/budlum-xyz/budlum';

type Host = {
  name: string;
  role: string;
  address: string;
  namespace: string;
  reachable: boolean;
  status: string;
  height: number | null;
  peers: number | null;
  validators: number | null;
};
type Check = { name: string; passed: boolean; detail: string };
type GardenSnapshot = {
  available: boolean;
  stale?: boolean;
  reason?: string;
  updatedAt: string | null;
  startedAt?: string;
  topology: string;
  sourceRevision?: string;
  chainId?: string;
  hosts: Host[];
  checks: Check[];
};

function Flower() {
  return <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <path d="M32 32C21 21 24 8 32 2c8 6 11 19 0 30Zm0 0C43 21 56 24 62 32c-6 8-19 11-30 0Zm0 0c11 11 8 24 0 30-8-6-11-19 0-30Zm0 0C21 43 8 40 2 32c6-8 19-11 30 0Z" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="32" cy="32" r="3" fill="currentColor" />
  </svg>;
}

function Header({ landing = false }: { landing?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);
  return <header className={`site-header${landing ? ' site-header--landing' : ''}`}>
    <a className="brand-emblem" href="/" aria-label="Budlum home">
      <img src="/assets/emblem.webp" alt="" width="260" height="106" />
    </a>
    <a className="brand-wordmark" href="/" aria-label="Budlum">
      <img src="/assets/wordmark.svg" alt="" width="462" height="56" />
    </a>
    <div className="header-actions">
      <a className="docs-link" href="/docs">Docs</a>
      <div className="navigation-disclosure" ref={wrapper}>
        <button ref={trigger} className={`flower-button${open ? ' is-open' : ''}`} aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="site-navigation" onClick={() => setOpen(!open)}>
          <Flower />
        </button>
        <nav id="site-navigation" aria-label="Main navigation" hidden={!open}>
          <span className="menu-eyebrow">EXPLORE BUDLUM</span>
          <a href="/">Home <span aria-hidden="true">01</span></a>
          <a href="/garden">Garden <span aria-hidden="true">02</span></a>
          <a href="/docs">Documentation <span aria-hidden="true">03</span></a>
          <a href={CORE} target="_blank" rel="noreferrer">Source code <span className="external-indicator" aria-hidden="true">↗</span></a>
        </nav>
      </div>
    </div>
  </header>;
}

function Home() {
  return <div className="landing">
    <Header landing />
    <main id="main-content" className="figma-scene">
      <img className="scene-cutouts" src="/assets/pattern-cutouts.webp" alt="" aria-hidden="true" width="3840" height="4320" />
      <h1 className="hero-heading">
        <span className="sr-only">Consensus of consensuses</span>
        <img src="/assets/headline.svg" alt="" width="1735" height="64" />
      </h1>
      <picture className="garden-art" aria-hidden="true">
        <source type="image/webp" srcSet="/assets/garden-art-1536.webp 1536w, /assets/garden-art-3072.webp 3072w" sizes="(max-width: 600px) 190vw, 107vw" />
        <img src="/assets/garden-art-3072.webp" alt="" width="3072" height="2565" fetchPriority="high" />
      </picture>
      <a className="cultivate-link" href="/garden" aria-label="Grow and cultivate. Explore Garden.">
        <img src="/assets/grow-cultivate.webp" alt="grow & cultivate" width="803" height="90" />
      </a>
    </main>
    <footer className="landing-footer"><span>Budlum</span><a href="/garden">Garden status</a><a href="/docs">Documentation</a></footer>
  </div>;
}

function useGarden() {
  const [snapshot, setSnapshot] = useState<GardenSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const controller = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    try {
      const response = await fetch('/api/garden', { signal: request.signal, cache: 'no-store' });
      const body = await response.json() as GardenSnapshot;
      if (!body || !Array.isArray(body.hosts) || !Array.isArray(body.checks)) throw new Error('The status service returned an invalid response.');
      setSnapshot(body);
      setError(response.ok && body.available ? null : body.reason || 'The Garden lab is not running.');
    } catch (cause) {
      if (request.signal.aborted) return;
      setSnapshot(null);
      setError(cause instanceof Error ? cause.message : 'The status service is unavailable.');
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 5000);
    return () => { window.clearInterval(timer); controller.current?.abort(); };
  }, [refresh]);
  return { snapshot, error, loading, refresh };
}

function Garden() {
  const { snapshot, error, loading, refresh } = useGarden();
  const healthy = Boolean(snapshot?.available && !snapshot.stale && !error);
  const passed = snapshot?.checks.filter((check) => check.passed).length ?? 0;
  return <div className="inner-page">
    <Header />
    <main id="main-content" className="page-content">
      <div className="page-intro">
        <p className="eyebrow">BUDLUM / GARDEN</p>
        <h1>A little world.<br /><em>A real network.</em></h1>
        <p className="intro-copy">Independent validators. One shared Garden.<br />Live observations from the actual Budlum node processes.</p>
      </div>
      <div className="status-toolbar">
        <span className={`status-pill ${healthy ? 'status-pill--live' : ''}`} role="status"><span className="status-dot" />{healthy ? 'Garden is running' : loading && !snapshot ? 'Connecting to Garden' : 'Garden unavailable'}</span>
        <button className="text-button" onClick={() => { void refresh(); }} disabled={loading}>{loading ? 'Checking…' : 'Refresh status'} <span aria-hidden="true">↻</span></button>
      </div>
      <div className="lab-notice"><Flower /><p><strong>Isolated development network.</strong> Each host has its own Linux network namespace. All hosts share this sandbox’s physical machine. This is not a public testnet or a multi-machine deployment.</p></div>
      {error && <div className="error-panel" role="alert"><strong>No live result is being claimed.</strong><p>{error}</p><a href="/docs#run-garden">Read the Garden setup instructions</a></div>}
      <section className="host-grid" aria-label="Garden hosts">
        {snapshot?.hosts.map((host) => <article className="host-card" key={host.name}>
          <div className="host-card-heading"><span className="eyebrow">{host.role}</span><span className={`tiny-status ${healthy && host.reachable ? 'tiny-status--online' : ''}`}>{healthy && host.reachable ? host.status : 'Not verified live'}</span></div>
          <h2>{host.name}</h2><p className="host-address">{host.address}</p>
          <dl><div><dt>Finalized height</dt><dd>{host.height ?? '—'}</dd></div><div><dt>Connected peers</dt><dd>{host.peers ?? '—'}</dd></div><div><dt>Active validators</dt><dd>{host.validators ?? '—'}</dd></div></dl>
          <p className="namespace-label">{host.namespace}</p>
        </article>)}
        {!snapshot?.hosts.length && <div className="empty-hosts"><Flower /><p>Waiting for the host and validators.</p><span>The page never substitutes simulated or cached success data.</span></div>}
      </section>
      <section className="verification-section" aria-labelledby="verification-heading">
        <div className="section-heading"><div><p className="eyebrow">END-TO-END EVIDENCE</p><h2 id="verification-heading">Beyond a green light.</h2></div>{Boolean(snapshot?.checks.length) && <span className="check-count">{passed} / {snapshot?.checks.length} checks passed</span>}</div>
        {snapshot?.checks.length ? <ul className="check-list">{snapshot.checks.map((check) => <li key={check.name}><span className={`check-symbol ${check.passed ? '' : 'check-symbol--failed'}`} aria-label={check.passed ? 'Passed' : 'Failed'}>{check.passed ? '✓' : '!'}</span><div><h3>{check.name}</h3><p>{check.detail}</p></div></li>)}</ul> : <p className="muted">Verification results appear here only after the real network has been exercised.</p>}
        <dl className="evidence-meta"><div><dt>Last observation</dt><dd>{snapshot?.updatedAt ? new Date(snapshot.updatedAt).toLocaleString() : 'Not observed'}</dd></div><div><dt>Source revision</dt><dd>{snapshot?.sourceRevision ? <a href={`${CORE}/commit/${snapshot.sourceRevision}`} target="_blank" rel="noreferrer">{snapshot.sourceRevision.slice(0, 12)}</a> : 'Not available'}</dd></div>{snapshot?.chainId && <div><dt>Garden chain</dt><dd className="mono">{snapshot.chainId}</dd></div>}</dl>
      </section>
      <PageFooter />
    </main>
  </div>;
}

function CopyCommand({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true); setFailed(false);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch { setFailed(true); }
  };
  return <div className="command-block"><pre><code>{children}</code></pre><button onClick={() => { void copy(); }} aria-label={`Copy command: ${children}`}>{copied ? 'Copied' : 'Copy'}</button>{failed && <span role="status">Select and copy the command manually.</span>}</div>;
}

function Docs() {
  return <div className="inner-page"><Header /><main id="main-content" className="page-content docs-content">
    <div className="page-intro"><p className="eyebrow">BUDLUM / DOCUMENTATION</p><h1>Start small.<br /><em>Grow together.</em></h1><p className="intro-copy">Run the website. Bring up a Garden.<br />Verify what actually happened.</p></div>
    <nav className="docs-index" aria-label="Documentation sections"><a href="#website">Website</a><a href="#run-garden">Garden lab</a><a href="#verification">Verification</a><a href="#architecture">Architecture</a></nav>
    <section className="doc-section" id="website"><span className="eyebrow">01 / WEBSITE</span><h2>React, without the guesswork.</h2><p>The landing page uses the original Figma artwork, vector wordmark and headline. Navigation, documentation, and live status are accessible React components, not a screenshot of a website.</p><CopyCommand>{'npm ci\nnpm run dev'}</CopyCommand><p>Use the separate read-only status service for the Garden dashboard.</p><CopyCommand>{'npm run api'}</CopyCommand><p>For a production build:</p><CopyCommand>{'npm run build\nnpm run preview'}</CopyCommand></section>
    <section className="doc-section" id="run-garden"><span className="eyebrow">02 / GARDEN LAB</span><h2>Separate networks. Real nodes.</h2><p>Garden is Budlum’s temporary, invite-based validator network. The lab starts one host and two validators in independent Linux network namespaces. Each validator sits behind its own address-translating router.</p><p>You need Linux, passwordless permission for the lab’s network tools, the pinned Rust toolchain, and a compiled Budlum node. Run this only in a disposable development environment.</p><CopyCommand>{'npm run garden:lab -- --core ../budlum'}</CopyCommand><p>The lab keeps operator listeners on namespace-local loopback. The website receives only a filtered, read-only observation file. Stopping the lab removes only the namespaces created by that run.</p><p><strong>This verifies separate network stacks on one machine.</strong> It does not claim to prove behaviour across independent physical machines or public internet providers.</p></section>
    <section className="doc-section" id="verification"><span className="eyebrow">03 / VERIFICATION</span><h2>Evidence, not a simulation.</h2><p>Run the upstream Garden acceptance suite and network-namespace NAT suite against the pinned source. The runner preserves exit codes and writes an evidence report.</p><CopyCommand>{'npm run garden:verify -- --core ../budlum'}</CopyCommand><p>The live lab additionally checks admission, shared chain identity, message finality, and exact content delivery between the isolated validators.</p><CopyCommand>{'npm test\nnpm run build\nnpm run test:e2e'}</CopyCommand><a className="inline-link" href="/garden">View the live Garden observations</a></section>
    <section className="doc-section" id="architecture"><span className="eyebrow">04 / ARCHITECTURE</span><h2>A small, explicit boundary.</h2><div className="architecture-list"><article><span>React website</span><p>Original Figma assets, responsive layout, keyboard navigation.</p></article><article><span>Read-only status service</span><p>Same-origin browser requests. No operator RPC forwarding. No credentials in the bundle.</p></article><article><span>Garden lab supervisor</span><p>Independent node processes, namespaces, local operator calls, timestamped observations.</p></article><article><span>Budlum core</span><p>The unmodified Garden service, chain, storage and peer-to-peer implementation.</p></article></div><a className="inline-link" href={`${CORE}/tree/consensus-of-consensuses/src/garden`} target="_blank" rel="noreferrer">Read the Garden source code</a></section>
    <PageFooter />
  </main></div>;
}

function PageFooter() {
  return <footer className="page-footer"><a href="/" aria-label="Budlum home"><img src="/assets/wordmark.svg" width="132" height="16" alt="Budlum" /></a><span>grow & cultivate</span><a href={CORE} target="_blank" rel="noreferrer">GitHub</a></footer>;
}

function NotFound() {
  return <div className="inner-page"><Header /><main id="main-content" className="page-content"><div className="page-intro"><p className="eyebrow">404 / A PATH NOT YET GROWN</p><h1>Back to<br /><em>the Garden.</em></h1><a className="inline-link" href="/">Return home</a></div></main></div>;
}

export function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  useEffect(() => {
    document.title = path === '/garden' ? 'Garden · Budlum' : path === '/docs' ? 'Documentation · Budlum' : path === '/' ? 'Budlum · Consensus of consensuses' : 'Page not found · Budlum';
  }, [path]);
  return <><a href="#main-content" className="skip-link">Skip to content</a>{path === '/' ? <Home /> : path === '/garden' ? <Garden /> : path === '/docs' ? <Docs /> : <NotFound />}</>;
}
