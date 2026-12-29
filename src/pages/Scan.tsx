/**
 * The scan of the testnet. Phones carry it and no server does, so there is
 * nobody to ask but a node: the one on this device, through the garden that is
 * open in this browser. It shows how high the chain is, its last blocks as
 * cubes of the ground, and whatever one looks up in it. Without a node it says
 * so, and how to have one.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Header, useMenu } from '../components/Header';
import { Copy, Figure } from '../garden/bits';
import { thisDevice } from '../garden/device';
import { CubeOf } from '../garden/Me';
import { pairingIntent, pairingLink } from '../garden/local';
import type { Block } from '../garden/types';
import { spanOf, WordsProvider } from '../garden/words';
import { WRITTEN } from '../garden/l10n';
import { useSite } from '../lib/site';
import { useHref } from '../look/look';
import { pageHref } from '../metadata';
import { Ground } from '../own/Ground';
import { Pointers } from '../own/Pointers';
import { Duo, Light, Sign, Thinks } from '../own/Sign';
import { Asking, type Chain, type Entry, type Found } from '../scan/bridge';
import '../garden/garden.css';
import '../scan/scan.css';

/** How often it is looked again, and for how long nobody answers before it is said. */
const AGAIN = 3000; const NOBODY = 1200; const SHOWN = 32; const ROWS = 9;
const short = (name: string) => { const bare = name.replace(/^0x/, ''); return `${bare.slice(0, 6)}\u2026${bare.slice(-6)}`; };
type Looked = { what: string; found: Found | null | undefined };

/** What was found, or a block that was touched: one thing under the other, and every address leads on. */
function Shown({ one, onFind }: { one: Found; onFind: (what: string) => void }) {
  const { t, language } = useSite(); const count = (n: number) => new Intl.NumberFormat(WRITTEN[language]).format(n); const bud = (n: number | null) => (n === null ? '\u2026' : `${new Intl.NumberFormat(WRITTEN[language], { maximumFractionDigits: 6 }).format(n / 1e6)} BUD`);
  const name = (what: string | null, leads = true) => (what ? <span className="scan-name">{leads ? <button type="button" className="link" onClick={() => onFind(what)}>{short(what)}</button> : null}<Copy text={what} shown={leads ? '' : short(what)} label={t('scan.name')} /></span> : <span>{'\u2013'}</span>);
  const line = (label: string, value: ReactNode) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>;
  if (one.is === 'account') return <><h2><Sign name="person" size={24} />{t('scan.account')}</h2><dl>{line(t('scan.name'), name(one.address, false))}{line(t('scan.balance'), bud(one.balance))}</dl></>;
  if (one.is === 'transaction') return <><h2><Sign name="send" size={24} />{t('scan.transaction')}</h2><dl>{line(t('scan.hash'), name(one.hash, false))}{line(t('scan.from'), name(one.from))}{line(t('scan.to'), name(one.to))}{line(t('scan.amount'), bud(one.amount))}{one.kind && line(t('scan.kind'), one.kind)}</dl></>;
  const all = one.transactions; const some: Entry[] = Array.isArray(all) ? all : [];
  return <><h2><CubeOf state="full" />{t('scan.block', { number: count(one.number) })}</h2><dl>
    {line(t('scan.when'), one.at ? <time dateTime={new Date(one.at).toISOString()}>{new Intl.DateTimeFormat(WRITTEN[language], { dateStyle: 'medium', timeStyle: 'medium' }).format(one.at)}</time> : '\u2013')}{line(t('scan.producer'), name(one.producer))}{line(t('scan.hash'), name(one.hash, false))}{one.before && line(t('scan.before'), <button type="button" className="link" onClick={() => onFind(String(one.number - 1))}>{short(one.before)}</button>)}{line(t('scan.transactions'), count(Array.isArray(all) ? all.length : all))}</dl>
    {some.length > 0 && <ul className="scan-entries">{some.slice(0, 12).map((entry, i) => <li key={entry.hash ?? i}><button type="button" onClick={() => entry.hash && onFind(entry.hash)}><Sign name="send" size={18} /><span>{entry.hash ? short(entry.hash) : entry.kind}</span><strong>{entry.amount ? bud(entry.amount) : entry.kind}</strong></button></li>)}</ul>}</>;
}

export function Scan() { const { language } = useSite(); return <WordsProvider language={language}><Scanning /></WordsProvider>; }
function Scanning() {
  const { t, language } = useSite(); const href = useHref(); const menu = useMenu(); const [chain, setChain] = useState<Chain | null>(null); const [nobody, setNobody] = useState(false); const [text, setText] = useState(''); const [looked, setLooked] = useState<Looked | null>(null); const [, tick] = useState(0); const asking = useRef<Asking | null>(null); const [device, setDevice] = useState<ReturnType<typeof thisDevice>>('unknown');
  useEffect(() => {
    setDevice(thisDevice()); let over = false; let timer = 0; let turn = 0; const look = async () => { const mine = ++turn; window.clearTimeout(timer); const now = await asking.current?.chain(); if (over || mine !== turn) return; setChain(now ?? null); setNobody(!now); timer = window.setTimeout(() => void look(), document.visibilityState === 'hidden' ? AGAIN * 4 : AGAIN); };
    asking.current = new Asking(() => void look()); void look(); const said = window.setTimeout(() => setNobody(true), NOBODY); const shown = () => { if (document.visibilityState === 'visible') void look(); }; document.addEventListener('visibilitychange', shown);
    return () => { over = true; window.clearTimeout(timer); window.clearTimeout(said); document.removeEventListener('visibilitychange', shown); asking.current?.end(); };
  }, []);
  // How long ago the blocks were is said anew each second, while there are some and somebody sees them.
  const live = chain !== null; useEffect(() => { if (!live) return; const second = window.setInterval(() => { if (document.visibilityState === 'visible') tick((n) => n + 1); }, 1000); return () => window.clearInterval(second); }, [live]);
  const count = (n: number) => new Intl.NumberFormat(WRITTEN[language]).format(n); const blocks = chain?.view.blocks ?? []; const height = chain ? chain.net.height ?? chain.view.height : null; const newest = blocks[0]; const ago = newest?.at ? Math.max(0, Math.round((Date.now() - newest.at) / 1000)) : null; const known = useMemo(() => new Map(blocks.map((one) => [one.number, one])), [blocks]);
  const ofBlock = (one: Block): Found => ({ is: 'block', number: one.number, hash: one.hash, before: known.get(one.number - 1)?.hash ?? null, producer: one.producer?.address ?? null, at: one.at, transactions: one.transactions });
  /** What was read already is there at once; the rest the node looks for. */
  const find = useCallback((what: string) => {
    const asked = what.trim(); if (!asked) { setLooked(null); return; } setText(asked); const bare = asked.replace(/[.\s,]/g, '').toLowerCase(); const near = blocks.find((one) => String(one.number) === bare || one.hash?.toLowerCase().replace(/^0x/, '') === bare.replace(/^0x/, '')); setLooked({ what: asked, found: near ? ofBlock(near) : undefined });
    if (near && !chain?.whole) return; const mine = asking.current; if (!mine) return; void mine.find(/^\d+$/.test(bare) ? bare : asked).then((found) => setLooked((now) => (now?.what === asked ? { what: asked, found: found ?? (near ? ofBlock(near) : null) } : now)));
  }, [blocks, chain?.whole]);
  const first = (event: FormEvent) => { event.preventDefault(); find(text); }; const open = looked?.found ?? (looked ? null : newest ? ofBlock(newest) : null); const chosen = open?.is === 'block' ? open.number : null; const paid = blocks.reduce((sum, one) => sum + one.transactions, 0); const pace = blocks.length > 1 && blocks[0].at && blocks[blocks.length - 1].at ? ((blocks[0].at ?? 0) - (blocks[blocks.length - 1].at ?? 0)) / 1000 / (blocks.length - 1) : null;
  const facts: [string, string][] = chain ? [[t('scan.here'), chain.net.members === null ? '\u2026' : `${chain.net.here ?? 0} / ${chain.net.members}`], [t('scan.pace'), pace === null ? '\u2026' : t('time.seconds', { count: Math.round(pace) })], [t('scan.recent'), count(paid)], [t('scan.month'), chain.net.month ?? '\u2026']] : [];
  const app = device === 'android' ? pairingIntent() : pairingLink();
  return <div className={`page is-scan${menu ? ' has-menu' : ''}${chain ? ' is-live' : ''}`}><Ground long /><Pointers /><Light /><Header here="scan" /><main id="main-content" tabIndex={-1}>
    <div className="scan-head" data-hole=""><h1 aria-label="Scan"><span aria-hidden="true">scan</span></h1><span>{t('scan.of')}</span></div>
    <form className="docs-find scan-find" role="search" onSubmit={first}><label><Sign name="lens" size={19} /><input type="search" value={text} maxLength={80} disabled={!chain} aria-label={t('scan.find')} placeholder={t('scan.find')} enterKeyHint="search" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(event) => { setText(event.target.value); if (!event.target.value) setLooked(null); }} /></label><button type="submit" aria-label={t('scan.look')} disabled={!text.trim() || !chain}><Duo name="send" on={text.trim() !== '' && chain !== null} size={20} /></button></form>
    {chain ? <>
      <section className="scan-height" data-hole="" aria-label={t('scan.height')}><p className="figure"><Figure>{height === null ? '\u2026' : count(height)}</Figure></p><p className="quiet" role="status">{ago === null ? t('blocks.none') : t('blocks.last', { ago: spanOf(ago, t) })}</p></section>
      <dl className="scan-facts" data-hole="">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <ol className="scan-cubes" data-hole="" aria-label={t('scan.blocks')}>{Array.from({ length: SHOWN }, (_, i) => { const number = (height ?? 0) - (SHOWN - 1 - i); const one = known.get(number); return <li key={number}>{one ? <button type="button" aria-label={t('scan.block', { number: count(number) })} title={count(number)} aria-pressed={chosen === number} onClick={() => find(String(number))}><CubeOf state={chosen === number ? 'full' : one.transactions > 0 ? 'flower' : 'open'} /></button> : <span />}</li>; })}</ol>
      <section className="scan-list" data-hole="" aria-label={t('scan.blocks')}><table><thead><tr><th scope="col">{t('scan.number')}</th><th scope="col">{t('scan.producer')}</th><th scope="col">{t('scan.transactions')}</th><th scope="col">{t('scan.when')}</th></tr></thead><tbody>{blocks.slice(0, ROWS).map((one) => <tr key={one.number} className={chosen === one.number ? 'is-chosen' : ''} onClick={() => find(String(one.number))}><td><button type="button" onClick={(event) => { event.stopPropagation(); find(String(one.number)); }}>{count(one.number)}</button></td><td>{one.producer ? short(one.producer.address) : '\u2013'}</td><td>{one.transactions || '\u2013'}</td><td>{one.at ? spanOf(Math.max(0, Math.round((Date.now() - one.at) / 1000)), t) : '\u2013'}</td></tr>)}</tbody></table></section>
      <section className="scan-one" data-hole="" aria-live="polite">{open ? <Shown one={open} onFind={find} /> : looked && looked.found === undefined ? <span className="scan-waits"><Thinks size={22} /></span> : <p className="scan-none">{t(looked ? (chain.whole ? 'scan.none' : 'scan.older') : 'blocks.none')}</p>}</section></>
      : <><section className="scan-alone" data-hole="">{nobody ? <><p>{t('scan.where')}</p><p className="quiet">{t('scan.how')}</p><div className="scan-ways">{device !== 'iphone' && <a className="button" href={app} target="_blank" rel="opener">{t('way.openApp')}</a>}<a className="button is-line" href={href(pageHref('garden/'))}>Garden</a></div></> : <span className="scan-waits" role="status"><Thinks size={30} /><span className="sr-only">{t('way.connecting')}</span></span>}</section><div className="scan-cubes is-waiting" data-hole="" aria-hidden="true">{Array.from({ length: SHOWN }, (_, i) => <span key={i} style={{ '--i': i } as React.CSSProperties}><CubeOf state="open" /></span>)}</div></>}
  </main></div>;
}
