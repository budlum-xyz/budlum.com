/**
 * The page before a garden: what it is, the app, and the way in. The same
 * garden carries every state of that way: bare while it is closed, growing
 * while the page is on its way, in flower when it is there.
 */
import { useEffect, useMemo, useState } from 'react';
import { LandingFooter } from '../components/Footer';
import { Header } from '../components/Header';
import { pageHref } from '../metadata';
import { Meadow } from '../own/Meadow';
import { Sign } from '../own/Sign';
import { Copy, Thinking, Washes } from './bits';
import { Field } from './Field';
import { gardenName } from './link';
import { pairingIntent } from './local';
import { size } from './media';
import { Pointers } from './Pointers';
import { qrPath } from './qr';
import { detect, NEEDS, newer, loadRelease, type DownloadState, type Release } from './release';
import { enter, leaveApp, useSession } from './session';
import { usePlan } from './tabs';
import { useWords } from './words';
import { useLook, writeLook } from '../look/look';

const SITE = 'https://budlum.com/garden/';
/** A code for another phone's camera, in the darkest step of the page's own colour. */
export function Code({ text, label }: { text: string; label: string }) {
  const code = useMemo(() => { try { return qrPath(text); } catch { return null; } }, [text]);
  if (!code) return null;
  return <svg className="qr" data-figma="qr" viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label={label} shapeRendering="crispEdges"><path d={code.d} /></svg>;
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
const FOUR = ['a', 'b', 'c', 'd'].map((id) => ({ id, here: true })); const NOBODY: { id: string; here: boolean }[] = [];

export function Outside({ invite }: { invite: string | null }) {
  const { t, language } = useWords(); const { phase } = useSession(); const device = useDevice(); const plan = usePlan(true); const look = useLook();
  // The page's first script has said how large a cell is before anything was painted; here it follows the window.
  useEffect(() => { const root = document.documentElement.style; root.setProperty('--c', `${plan.cell}px`); root.setProperty('--r', `${plan.row}px`); root.setProperty('--columns', String(plan.columns)); }, [plan]);
  const [release, setRelease] = useState<Release | null>(null); const [download, setDownload] = useState<DownloadState>('unpublished'); const [fetched, setFetched] = useState(false);
  useEffect(() => { void loadRelease(pageHref()).then(async (found) => { setRelease(found); setDownload(await detect(found)); }); }, []);

  const name = invite ? gardenName(invite) : null; const first = phase === 'outside'; const people = first ? FOUR : NOBODY;
  // An app this page cannot talk to is not offered: what it needs is on its way.
  const fits = release?.published && release.version ? !newer(NEEDS, release.version) : false;
  const file = fits && release?.file ? pageHref(`garden/${release.file}`) : null;
  const facts = fits ? t('get.facts', { version: release?.version ?? '', size: size(release?.bytes ?? 0, language) }) : t(release?.published ? 'way.soon' : 'get.none');
  const app = <a className="button" href={pairingIntent(invite)}>{t(phase === 'closed' ? 'way.openApp' : invite ? 'way.joinWithApp' : 'way.haveApp')}</a>;
  return <div className="outside"><Field look={writeLook(look)} plan={plan} /><Pointers /><Washes /><Header section="garden" />
    <main id="main-content" tabIndex={-1} data-bare="" className={`entry is-${phase}`}>
      <div className="entry-garden" data-bare=""><Meadow people={people} grows looks={first} /></div>
      <div className="entry-words" aria-live="polite"><h1>{name && first ? name : 'Garden'}</h1>
        {first && <><p>{t(invite ? 'entry.invited' : 'entry.lead')}</p>
          {device === 'iphone' ? <p className="quiet">{t('get.iphone')}</p>
            : device === 'computer' ? <div className="entry-computer"><Code text={invite ? `${SITE}#${invite.length === 14 ? '' : 'invite='}${invite}` : SITE} label={t('get.scanLabel')} /><span><span>{t('get.scan')}</span>{file && <a className="button" href={file} download>{t('get.file')}</a>}<span className="quiet">{facts}</span></span></div>
              : <><p className="actions">{file && download !== 'installed' && <a className="button is-lit" href={file} download onClick={() => setFetched(true)}>{t(download === 'update' ? 'get.update' : 'get.download')}</a>}{app}</p><p className="quiet">{fetched ? t('get.after') : facts}</p></>}</>}
        {phase === 'connecting' && <Thinking label={t('way.connecting')} />}
        {phase === 'asking' && <><p>{t('way.asking')}</p><p className="actions"><button type="button" className="button is-lit" onClick={() => void enter()}>{t('way.continue')}</button></p></>}
        {phase === 'blocked' && <><p>{t('way.blocked')}</p><p className="actions"><button type="button" className="button is-lit" onClick={() => void enter()}>{t('way.again')}</button></p></>}
        {phase === 'old' && <><p>{t('way.old')}</p>{file ? <p className="actions"><a className="button is-lit" href={file} download onClick={() => setFetched(true)}>{t('get.update')}</a></p> : release && <p className="quiet">{t('way.soon')}</p>}{fetched && <p className="quiet">{t('get.after')}</p>}</>}
        {phase === 'closed' && <><p>{t('way.closed')}</p><p className="actions">{app}<button type="button" className="link" onClick={() => leaveApp()}>{t('way.forget')}</button></p></>}
      </div>
      {first && <Know release={fits ? release : null} />}
    </main><LandingFooter /></div>;
}

/** For whoever wants to know: closed, each a line. */
function Know({ release }: { release: Release | null }) {
  const { t } = useWords(); const facts = ['page', 'film', 'reach', 'testnet', 'back', 'phones'] as const;
  return <section className="know"><details><summary>{t('know.title')}<Sign name="next" size={0.8} /></summary>
    <dl>{facts.map((fact) => <div key={fact}><dt>{t(`know.${fact}`)}</dt><dd>{t(`know.${fact}.text`)}</dd></div>)}</dl>
    {release?.published && <div className="know-check"><Digest label={t('check.file')} value={release.sha256 ?? ''} /><Digest label={t('check.certificate')} value={release.certificate ?? ''} /></div>}</details></section>;
}
const Digest = ({ label, value }: { label: string; value: string }) => <div className="digest"><span className="quiet">{label}</span><Copy text={value} shown={value} label={label} /></div>;
