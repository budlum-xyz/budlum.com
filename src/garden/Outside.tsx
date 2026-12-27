/**
 * The page before a garden: what it is, the app, and the way in. The same
 * drawing carries every state of that way: bare while the garden is closed,
 * green while the page is on its way, in flower when it is there.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PageFooter } from '../components/Footer';
import { Header } from '../components/Header';
import { pageHref } from '../metadata';
import { Drawing, useBlooming } from './Drawing';
import { Field } from './Field';
import { LANGUAGES, type Language } from './l10n';
import { pairingIntent } from './local';
import { size } from './media';
import { qrPath } from './qr';
import { detect, NEEDS, newer, loadRelease, type DownloadState, type Release } from './release';
import { enter, leaveApp, useSession } from './session';
import { useWords } from './words';

const SITE = 'https://budlum.com/garden/';

/** What an invite says by itself, before any app has read it: the garden's name. */
export function gardenName(invite: string): string | null {
  try {
    // The form is that of garden/ffi/src/link.rs: its version, flags, the
    // garden's number, when it was founded, and its name.
    const raw = Uint8Array.from(atob(invite.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    if (raw[0] !== 1) return null;
    let at = 10;
    const count = () => { let n = 0; for (let place = 1; ; place *= 128) { const byte = raw[at++]; if (byte === undefined || place > 2 ** 49) throw new Error('cut'); n += (byte & 127) * place; if (byte < 128) return n; } };
    count();
    const length = count(); const name = raw.subarray(at, at + length);
    if (length === 0 || length > 64 || name.length !== length) return null;
    return new TextDecoder('utf-8', { fatal: true }).decode(name).trim() || null;
  } catch { return null; }
}

export function Code({ text, label }: { text: string; label: string }) {
  const code = useMemo(() => { try { return qrPath(text); } catch { return null; } }, [text]);
  if (!code) return null;
  return <svg className="qr" viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width="100%" height="100%" fill="#fbfcfa" /><path d={code.d} fill="#060705" /></svg>;
}

type Device = 'unknown' | 'android' | 'iphone' | 'computer';
function useDevice(): Device {
  const [device, setDevice] = useState<Device>('unknown');
  useEffect(() => {
    const agent = navigator.userAgent;
    setDevice(/Android/.test(agent) ? 'android' : /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1) ? 'iphone' : 'computer');
  }, []);
  return device;
}

export function Outside({ invite, language, setLanguage }: { invite: string | null; language: Language; setLanguage: (language: Language) => void }) {
  const { t } = useWords();
  const { phase } = useSession();
  const device = useDevice();
  const [release, setRelease] = useState<Release | null>(null);
  const [download, setDownload] = useState<DownloadState>('unpublished');
  const [fetched, setFetched] = useState(false);
  useEffect(() => { void loadRelease(pageHref()).then(async (found) => { setRelease(found); setDownload(await detect(found)); }); }, []);

  const name = invite ? gardenName(invite) : null;
  const growing = phase === 'outside' || phase === 'connecting' || phase === 'asking';
  const flowers = useBlooming(phase === 'outside');
  // An app this page cannot talk to is not offered: what it needs is on its way.
  const fits = release?.published && release.version ? !newer(NEEDS, release.version) : false;
  const file = fits && release?.file ? pageHref(`garden/${release.file}`) : null;
  // Until the release file has been read, the page does not say whether there is an app.
  const facts = !release ? '\u00a0' : fits ? t('get.facts', { version: release.version ?? '', size: size(release.bytes ?? 0, language) }) : t(release.published ? 'way.soon' : 'get.none');
  const app = <a className="button" href={pairingIntent(invite)}>{t(phase === 'closed' ? 'way.openApp' : invite ? 'way.joinWithApp' : 'way.haveApp')}</a>;
  const other = LANGUAGES.find((one) => one !== language) ?? 'en';

  return <div className="entry"><Field look="site" cells />
    <Header section="garden" />
    <main id="main-content" tabIndex={-1} className={`outside is-${phase}`}>
      <section className="hero" aria-labelledby="garden-title">
        <div className="hero-art-garden"><Drawing className="hero-drawing" soil={growing} grass={growing} flowers={flowers} /></div>
        <div className="hero-words">
          <h1 id="garden-title" className={name && phase === 'outside' ? 'is-invite' : 'garden-heading'}>{name && phase === 'outside' ? name : 'Garden'}</h1>
          <div aria-live="polite">
            {phase === 'outside' && <>
              <p className="hero-lead">{name ? t('entry.invited') : t('entry.lead')}</p>
              {device === 'iphone' ? <p className="way-note">{t('get.iphone')}</p>
                : device === 'computer' ? <div className="way-computer">
                  <Code text={invite ? `${SITE}#invite=${invite}` : SITE} label={t('get.scanLabel')} />
                  <div><p>{t(invite ? 'get.scanInvite' : 'get.scan')}</p>{file && <a className="link" href={file} download>{t('get.file')}</a>}<p className="way-facts">{facts}</p></div>
                </div>
                  : <><div className="actions">
                    {file && download !== 'installed' && <a className="button is-main" href={file} download onClick={() => setFetched(true)}>{t(download === 'update' ? 'get.update' : 'get.download')}</a>}{app}</div>
                    <p className="way-facts">{facts}</p>{fetched && <p className="way-note">{t('get.after')}</p>}</>}
            </>}
            {phase === 'connecting' && <p className="hero-lead">{t('way.connecting')}</p>}
            {phase === 'asking' && <><p className="hero-lead">{t('way.asking')}</p><div className="actions"><button type="button" className="button is-main" onClick={() => void enter()}>{t('way.continue')}</button></div></>}
            {phase === 'blocked' && <><p className="hero-lead">{t('way.blocked')}</p><div className="actions"><button type="button" className="button is-main" onClick={() => void enter()}>{t('way.again')}</button></div></>}
            {phase === 'old' && <><p className="hero-lead">{t('way.old', { needs: NEEDS })}</p>{file ? <div className="actions"><a className="button is-main" href={file} download onClick={() => setFetched(true)}>{t('get.update')}</a></div> : release && <p className="way-note">{t('way.soon')}</p>}{fetched && <p className="way-note">{t('get.after')}</p>}</>}
            {phase === 'closed' && <><p className="hero-lead">{t('way.closed')}</p><div className="actions">{app}<button type="button" className="button is-quiet" onClick={() => leaveApp()}>{t('way.forget')}</button></div></>}
          </div>
        </div>
      </section>
      {phase === 'outside' && <><Layers /><Steps /><Know release={fits ? release : null} /></>}
      <div className="entry-foot"><button type="button" className="link" lang={other} onClick={() => setLanguage(other)}>{t(`language.${other}`)}</button><PageFooter /></div>
    </main></div>;
}

/** What a garden is made of: the drawing, taken apart. */
function Layers() {
  const { t } = useWords();
  const stage = useRef<HTMLDivElement>(null);
  const [apart, setApart] = useState(false);
  useEffect(() => {
    if (!stage.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setApart(true); return; }
    const watcher = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setApart(true); watcher.disconnect(); } }, { threshold: 0.45 });
    watcher.observe(stage.current);
    return () => watcher.disconnect();
  }, []);
  const parts = ['flowers', 'grass', 'soil', 'base'] as const;
  return <section className="layers" aria-labelledby="layers-title">
    <h2 id="layers-title" className="garden-heading">{t('heading.layers')}</h2>
    <div className="layers-stage">
      <div ref={stage} className={`layers-stack${apart ? ' is-apart' : ''}`} aria-hidden="true">{[...parts].reverse().map((part) => <Drawing key={part} className={`layer is-${part}`} layer={part} flowers={part === 'flowers' ? [0, 1, 2, 3].map(() => ({ open: apart })) : []} />)}</div>
      <dl className="layers-words">{parts.map((part) => <div key={part}><dt>{t(`layer.${part}`)}</dt><dd>{t(`layer.${part}.text`)}</dd></div>)}</dl>
    </div>
  </section>;
}

function Steps() {
  const { t } = useWords();
  return <section className="steps" aria-labelledby="steps-title">
    <h2 id="steps-title" className="garden-heading">{t('heading.steps')}</h2>
    <ol>
      <li><Drawing soil={false} grass={false} /><h3>{t('step.app')}</h3><p>{t('step.app.text')}</p></li>
      <li><Drawing flowers={[{ open: true }]} /><h3>{t('step.open')}</h3><p>{t('step.open.text')}</p></li>
      <li><Drawing flowers={[0, 1, 2, 3, 4].map((i) => ({ open: i !== 3, bud: true }))} /><h3>{t('step.people')}</h3><p>{t('step.people.text')}</p></li>
    </ol>
  </section>;
}

function Know({ release }: { release: Release | null }) {
  const { t } = useWords();
  const facts = ['page', 'film', 'reach', 'testnet', 'back', 'phones'] as const;
  return <section className="know" aria-labelledby="know-title">
    <h2 id="know-title" className="garden-heading">{t('heading.know')}</h2>
    <dl>{facts.map((fact) => <div key={fact}><dt>{t(`know.${fact}`)}</dt><dd>{t(`know.${fact}.text`)}</dd></div>)}</dl>
    {release?.published && <div className="know-check">
      <h3>{t('check.title')}</h3><p>{t('check.text')}</p>
      <Digest label={t('check.file')} value={release.sha256 ?? ''} /><Digest label={t('check.certificate')} value={release.certificate ?? ''} />
    </div>}
  </section>;
}

function Digest({ label, value }: { label: string; value: string }) {
  const { t } = useWords(); const [copied, setCopied] = useState(false);
  return <p className="digest"><span>{label}</span><code>{value}</code><button type="button" className="link" onClick={() => void navigator.clipboard?.writeText(value).then(() => setCopied(true))}>{t(copied ? 'copied' : 'copy')}</button></p>;
}
