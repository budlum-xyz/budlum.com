import { useEffect, useRef, useState } from 'react';
import { LANGUAGES } from '../garden/l10n';
import { useSite } from '../lib/site';
import { Choose } from '../look/Choose';
import { putOn, useHref, useLook } from '../look/look';
import { pageHref, site } from '../metadata';
import { Flower } from './Flower';

const reference = `${site.protocolRepository}/blob/${site.protocolBranch}/docs`;
/** One of the brand's own marks, in the colour the page writes with. */
export const Mark = ({ name }: { name: 'wordmark' | 'key' }) => <span className={`mark is-${name}`} aria-hidden="true" />;

/** The logo stays while the page moves under it; the shade behind it comes in once it does. */
export function Wordmark({ size = 'site' }: { size?: 'site' | 'garden' }) {
  const [moved, setMoved] = useState(false); const href = useHref();
  useEffect(() => {
    const look = () => setMoved(window.scrollY > 24);
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, []);
  return <div className={`brand-fixed is-${size}${moved ? ' is-moved' : ''}`}>
    <a className="brand-wordmark" href={href(pageHref())} aria-label="Budlum"><Mark name="wordmark" /></a>
  </div>;
}

/**
 * Everything in the corner stands in whole cells of the grid behind it: the
 * boxes, the flower and the menu the flower opens. How many cells each takes
 * is set per width in styles.css; the cell itself is a 64th of the page.
 * The menu is words, a line for each; under them are the languages and the
 * three cubes with their ring.
 */
export function Header({ landing = false, section }: { landing?: boolean; section?: 'docs' | 'garden' }) {
  const [open, setOpen] = useState(false); const { t, language, speak } = useSite(); const href = useHref(); const look = useLook();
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

  const entries = [
    { name: t('site.docs'), href: pageHref('docs/'), current: section === 'docs' },
    { name: t('site.architecture'), href: `${reference}/ARCHITECTURE.md` },
    { name: t('site.specification'), href: `${reference}/SPECIFICATION.md` },
    { name: 'GitHub', href: site.protocolRepository },
  ];
  return <>
    <Wordmark />
    <header className={`site-header${landing ? ' site-header--landing' : ''}`}>
      <a className="brand-emblem" href={href(pageHref())} aria-label={t('site.home')}><Mark name="key" /></a>
      <a className="cell-box garden-launch" href={href(pageHref('garden/'))} aria-label={section === 'garden' ? 'Garden' : t('site.garden')} aria-current={section === 'garden' ? 'page' : undefined}><span>Garden</span></a>
      <a className="cell-box docs-link" href={href(pageHref('docs/'))} aria-current={section === 'docs' ? 'page' : undefined}><span>{t('site.docs')}</span></a>
      <div className={`navigation-disclosure${open ? ' is-open' : ''}`} ref={wrapper}>
        <button ref={trigger} className="cell-box flower-button" aria-label={t(open ? 'site.close' : 'site.open')} aria-expanded={open} aria-controls="site-navigation" onClick={() => setOpen(!open)}><span><Flower /></span></button>
        <div id="site-navigation" className="cell-panel" hidden={!open}><div>
          <nav aria-label={t('site.ways')}>{entries.map((entry) => <a key={entry.name} href={href(entry.href)} aria-current={entry.current ? 'page' : undefined} {...(entry.href.startsWith('https:') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{entry.name}</a>)}</nav>
          <div className="cell-panel-foot"><span role="radiogroup" aria-label={t('settings.language')}>{LANGUAGES.map((other) => <button key={other} type="button" role="radio" aria-checked={language === other} aria-label={t(`language.${other}`)} lang={other} onClick={() => speak(other)}>{other === 'en' ? 'EN' : 'TR'}</button>)}</span>
            <Choose look={look} onLook={(next) => putOn(next, true)} names={{ ground: t('settings.ground'), ink: t('settings.ink'), ring: t('settings.ring'), hue: t('settings.hue') }} /></div></div>
        </div>
      </div>
    </header>
  </>;
}
