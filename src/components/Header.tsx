import { useEffect, useRef, useState } from 'react';
import { asset, pageHref, site } from '../metadata';
import { Flower } from './Flower';
import icons from './icons.json';

const reference = `${site.protocolRepository}/blob/${site.protocolBranch}/docs`;

/** The logo stays while the page moves under it; the shade behind it comes in once it does. */
export function Wordmark({ size = 'site' }: { size?: 'site' | 'garden' }) {
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    const look = () => setMoved(window.scrollY > 24);
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, []);
  return <div className={`brand-fixed is-${size}${moved ? ' is-moved' : ''}`}>
    <a className="brand-wordmark" href={pageHref()} aria-label="Budlum"><img src={asset('wordmark.svg')} alt="" width="462" height="56" /></a>
  </div>;
}

/**
 * Everything in the corner stands in whole cells of the grid behind it: the
 * boxes, the flower and the menu the flower opens. How many cells each takes
 * is set per width in styles.css; the cell itself is a 64th of the page.
 */
export function Header({ landing = false, section }: { landing?: boolean; section?: 'docs' | 'garden' }) {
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

  const entries = [
    { name: 'Documentation', href: pageHref('docs/'), current: section === 'docs' },
    { name: 'Architecture', href: `${reference}/ARCHITECTURE.md` },
    { name: 'Specification', href: `${reference}/SPECIFICATION.md` },
    { name: 'Github', href: site.protocolRepository },
  ];
  return <>
    <Wordmark />
    <header className={`site-header${landing ? ' site-header--landing' : ''}`}>
      <a className="brand-emblem" href={pageHref()} aria-label="Budlum home">
        <img src={asset('emblem.webp')} alt="" width="260" height="106" />
      </a>
      <a className="cell-box garden-launch" href={pageHref('garden/')} aria-label={section === 'garden' ? 'Garden' : 'Open Garden'} aria-current={section === 'garden' ? 'page' : undefined}><span>Garden</span></a>
      <a className="cell-box docs-link" href={pageHref('docs/')} aria-current={section === 'docs' ? 'page' : undefined}><span>Docs</span></a>
      <div className={`navigation-disclosure${open ? ' is-open' : ''}`} ref={wrapper}>
        <button ref={trigger} className="cell-box flower-button" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="site-navigation" onClick={() => setOpen(!open)}><span><Flower /></span></button>
        <nav id="site-navigation" className="cell-panel" aria-label="Main navigation" hidden={!open}>
          <div>{entries.map((entry) => <a key={entry.name} href={entry.href} aria-current={entry.current ? 'page' : undefined} {...(entry.href.startsWith('https:') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            <svg viewBox="0 0 40 40" aria-hidden="true"><path d={icons.sparkle.body} /></svg><span>{entry.name}</span></a>)}</div>
        </nav>
      </div>
    </header>
  </>;
}
