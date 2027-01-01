/**
 * The page before a garden. It says in one line what it is for, shows it, and
 * hands over the app; there is a code for a phone where this is none. On the
 * way in there is one thing at a time: a sign, a word, and what to press.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Header, useMenu } from '../components/Header';
import { pageHref } from '../metadata';
import type { Cells } from '../own/cells';
import type { Hole } from '../own/ground';
import { Ground } from '../own/Ground';
import { laid } from '../own/place';
import { Pointers } from '../own/Pointers';
import { Light, Sign, Thinks } from '../own/Sign';
import type { SignName } from '../own/signs';
import { Becomes } from './Becomes';
import { Code } from './bits';
import { Film } from './Film';
import { gardenName } from './link';
import { isSystem, SYSTEMS, thisDevice, type Device, type System } from './device';
import { pairingIntent, pairingLink, reachesApp } from './local';
import { size } from './media';
import { Phones } from './Phones';
import { PLAYS } from './plays';
import { detect, fileFor, NEEDS, newer, loadRelease, type Desktop, type DesktopFile, type DownloadState, type Release } from './release';
import { enter, knock, leaveApp, useSession } from './session';
import { usePlan } from './tabs';
import { useWords } from './words';

const SITE = 'https://budlum.com/garden/';
function useDevice(): Device {
  const [device, setDevice] = useState<Device>('unknown');
  useEffect(() => { setDevice(thisDevice()); }, []);
  return device;
}
/** The way to the app on this computer. The page asks for it, and stays: only where a browser lets no page reach the app does the app open another one. */
function ToApp({ goes, line = false, children }: { goes: string | null; line?: boolean; children: ReactNode }) { return <a className={`button${line ? ' is-line' : ''}`} href={pairingLink(goes)} onClick={(event) => { if (!reachesApp()) return; event.preventDefault(); void knock(goes); }}>{children}</a>; }
/** The app for a computer: this one's own first, then the way for whoever has it, and under them the files for every other system. */
function Desk({ desktop, system, invite, joins, installed, android, onFetch }: { desktop: Desktop; system: System; invite: string | null; joins: boolean; installed: boolean; android: string | null; onFetch: () => void }) {
  const { t, language } = useWords(); const mine = desktop.files.find((one) => one.system === system); const at = (one: DesktopFile) => pageHref(`garden/${one.file}`);
  // A computer whose own file is not there yet is offered the phone's, which the code leads to as well.
  const first = mine ? { href: at(mine), title: `${desktop.version} \u00b7 ${size(mine.bytes, language)}`, system: SYSTEMS[system] } : android ? { href: android, title: undefined, system: 'Android' } : null;
  const others = [...desktop.files.filter((one) => one !== mine && one.system === system).map((one) => ({ name: `.${one.kind}`, href: at(one) })), ...(Object.keys(SYSTEMS) as System[]).filter((one) => one !== system).flatMap((one) => { const file = desktop.files.find((each) => each.system === one); return file ? [{ name: SYSTEMS[one], href: at(file) }] : []; }), ...(android && mine ? [{ name: 'Android', href: android }] : [])];
  return <><div className="entry-both">{first && !installed && <a className="button" href={first.href} download title={first.title} onClick={onFetch}>{t('get.for', { system: first.system })}</a>}{(mine || installed) && <ToApp goes={invite} line={!installed}>{t(joins ? 'way.joinWithApp' : 'way.haveApp')}</ToApp>}</div>
    {others.length > 0 && <nav className="entry-others" aria-label={t('get.others')}>{others.map(({ name, href }) => <a key={name} href={href} download>{name}</a>)}</nav>}</>;
}
/** Cubes that are missing round the words, the phones and the code. */
const WIDE: readonly Hole[] = [[17, 9, 2, 3], [45, 8, 2, 2], [47, 9, 1, 1], [25, 21, 2, 4], [37, 24, 2, 3], [39, 25, 1, 1], [19, 32, 2, 1], [43, 31, 3, 1], [0, 5, 3, 7], [3, 6, 2, 3], [61, 6, 3, 9], [59, 7, 2, 4], [0, 26, 2, 6], [2, 28, 2, 3], [61, 27, 3, 6], [6, 24, 2, 1], [56, 9, 2, 1]];
const PHONE: readonly Hole[] = [[0, 8, 1, 3], [17, 10, 1, 3], [3, 29, 2, 3], [13, 31, 2, 3]];

const between = (least: number, value: number, most: number): number => Math.min(most, Math.max(least, value));
/** Fewer rows than that, and a phone has no room for the code. */
const BRIEF = 30;
/** The cubes that are missing beside a thing go where it goes when the page has fewer rows than the design. The same sums as in outside.css. */
function moved(cells: Cells): readonly Hole[] {
  if (cells.phone) { const short = between(0, 38 - cells.rows, 8); const up = between(0, short, 2) + between(0, short - 2, 2) + between(0, short - 4, 1) + between(0, short - 5, 1) + between(0, short - 7, 1); return PHONE.filter(([, r]) => r < 14 || cells.rows >= BRIEF).map(([c, r, w, h]) => [c, r > 14 ? r - up : r, w, h]); }
  const short = between(0, 36 - cells.rows, 7); const name = between(0, short - 4, 2); const code = name + between(0, short - 6, 1) + between(0, short - 1, 2); const ways = code + between(0, short - 3, 1);
  return WIDE.map(([c, r, w, h]) => [c, c < 14 || c >= 50 ? r : r - (r < 12 ? name : r < 30 ? code : ways), w, h]);
}

/** One thing and nothing beside it. */
function One({ sign, title, sub, children }: { sign: SignName | null; title: string; sub?: string; children?: ReactNode }) {
  const plan = usePlan(); const wide = plan.phone ? plan.columns - 2 : Math.min(18, plan.columns - 4);
  return <main id="main-content" tabIndex={-1} className="one" data-hole="" style={{ left: `calc(var(--c) * ${Math.floor((plan.columns - wide) / 2)})`, top: `calc(var(--r) * ${Math.max(2, Math.round(plan.rows * 0.3))})`, width: `calc(var(--c) * ${wide})` }} aria-live="polite">{sign ? <Sign name={sign} size={65} /> : <Thinks size={65} />}<h1>{title}</h1>{sub && <p>{sub}</p>}{children && <div className="one-ways">{children}</div>}</main>;
}

export function Outside({ invite, plays }: { invite: string | null; /** They come to play: the app is told so, and says it again when it opens this page. */ plays: boolean }) {
  const goes = plays ? PLAYS : invite;
  const { t, language } = useWords(); const { phase } = useSession(); const device = useDevice(); const open = useMenu(); const plan = usePlan(); const brief = plan.phone && plan.rows < BRIEF; const bare = useCallback((cells: Cells) => laid(cells.phone && open ? moved(cells).filter(([, r]) => r > 14) : moved(cells), cells), [open]);
  // On a phone the open menu lies where the name is: the name makes room, and its cubes are back.
  const aside = open && window.matchMedia('(max-width: 699px)').matches;
  const [release, setRelease] = useState<Release | null>(null); const [download, setDownload] = useState<DownloadState>('unpublished'); const [fetched, setFetched] = useState(false);
  useEffect(() => { void loadRelease(pageHref()).then(async (found) => { setRelease(found); const mine = fileFor(found, thisDevice()); setDownload(await detect(isSystem(thisDevice()) && mine ? { published: true, version: mine.version } : found)); }); }, []);
  // An app this page cannot talk to is not offered: what it needs is on its way.
  const fits = release?.published && release.version ? !newer(NEEDS, release.version) : false; const file = fits && release?.file ? pageHref(`garden/${release.file}`) : null; const facts = fits ? t('get.facts', { version: release?.version ?? '', size: size(release?.bytes ?? 0, language) }) : undefined;
  // The same for the files for computers. Where there are none a computer leads to the phone, as it did.
  const desktop = release?.desktop && !newer(NEEDS, release.desktop.version) ? release.desktop : null; const desk = desktop && isSystem(device) ? { desktop, system: device } : null; const own = release && isSystem(device) ? fileFor(release, device) : null; const update = own && !newer(NEEDS, own.version) ? { href: pageHref(`garden/${own.file}`), facts: `${own.version} \u00b7 ${size(own.bytes, language)}` } : isSystem(device) ? null : file ? { href: file, facts } : null;
  // Windows and macOS stop a file that nobody signed: whoever has fetched it is told how it is opened.
  const stopped = fetched && desk && desk.system !== 'linux' && desk.desktop.files.find((one) => one.system === desk.system)?.unsigned ? t(`get.unsigned.${desk.system}`) : null;
  const app = (line: boolean) => <a className={`button is-app${line ? ' is-line' : ''}`} href={pairingIntent(goes)}>{t(phase === 'closed' ? 'way.openApp' : invite ? 'way.joinWithApp' : 'way.haveApp')}</a>; const again = (word: 'way.again' | 'way.continue', line = false) => <button type="button" className={`button${line ? ' is-line' : ''}`} onClick={() => void enter()}>{t(word)}</button>;
  const ground = <><Ground long={phase === 'outside'} bare={phase === 'outside' ? bare : undefined} stepped={phase !== 'outside'} /><Pointers /><Light /></>;
  if (phase !== 'outside') return <div className="page is-one">{ground}
    {phase === 'waiting' ? <One sign={null} title={t('way.waits')} sub={t('way.waitsHow')}><ToApp goes={goes} line>{t('way.openApp')}</ToApp><button type="button" className="link" onClick={leaveApp}>{t('cancel')}</button></One> : phase === 'asking' ? <One sign="key" title={t('way.asking')}>{again('way.continue')}</One> : phase === 'blocked' ? <One sign="key" title={t('way.blocked')} sub={t('way.blockedHow')}>{again('way.again')}</One>
      : phase === 'old' ? <One sign="down" title={t('way.old')} sub={fetched ? t('get.after') : update ? update.facts : release ? t('way.soon') : undefined}>{update && <a className="button" href={update.href} download onClick={() => setFetched(true)}>{t('get.download')}</a>}</One>
        : phase === 'closed' ? <One sign="power" title={t('way.closed')}>{device === 'android' ? <>{app(false)}{again('way.again', true)}</> : isSystem(device) ? <><ToApp goes={goes}>{t('way.openApp')}</ToApp>{again('way.again', true)}</> : again('way.again')}<button type="button" className="link" onClick={leaveApp}>{t('way.forget')}</button></One> : <One sign={null} title={t('way.connecting')} />}</div>;
  const name = invite ? gardenName(invite) : null; const get = file && download !== 'installed' ? <a className="button" href={file} download title={facts} onClick={() => setFetched(true)}>{device === 'computer' || isSystem(device) ? t('get.file') : t('get.download')}</a> : null;
  return <div className={`page is-entry${brief ? ' is-brief' : ''}`}>{ground}<Header here="garden" />
    <main id="main-content" tabIndex={-1}><div className={`entry-name${aside ? ' is-aside' : ''}`} data-hole={aside ? undefined : ''}><h1 aria-label="Garden"><span aria-hidden="true">garden</span></h1><p>{invite ? <>{name && <strong>{name}</strong>}<span>{t('entry.invited')}</span></> : t(plays ? 'entry.plays' : 'entry.lead')}</p></div><Phones label={t('entry.sending')} />
      <div className={`entry-code${stopped ? ' is-told' : ''}`} data-hole={brief && !fetched ? undefined : ''}>{!brief && !stopped && <Code text={goes ? `${SITE}#${goes.length === 14 ? '' : 'invite='}${goes}` : SITE} size={210} label={t('get.scanLabel')} />}<p>{stopped ?? (brief && !fetched ? null : device === 'computer' || device === 'unknown' || isSystem(device) ? t('get.scan') : fetched ? t('get.after') : t('get.show'))}</p></div>
      <div className={`entry-ways${desk ? ' is-desk' : ''}`} data-hole="">{desk ? <Desk {...desk} invite={goes} joins={invite !== null} installed={download === 'installed'} android={file} onFetch={() => setFetched(true)} /> : device === 'iphone' ? <p>{t('get.iphone')}</p> : <>{get ?? (release && download !== 'installed' && <p>{t('get.none')}</p>)}{app(get !== null)}</>}</div><Becomes /><Film /></main></div>;
}
