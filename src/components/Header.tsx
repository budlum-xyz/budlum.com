import { useEffect, useRef, useState } from 'react';
import { asset, pageHref, site } from '../metadata';
import { Flower } from './Flower';

export function Header({ landing = false, section }: { landing?: boolean; section?: 'docs' }) {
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
    <a className="brand-emblem" href={pageHref()} aria-label="Budlum home">
      <img src={asset('emblem.webp')} alt="" width="260" height="106" />
    </a>
    <a className="brand-wordmark" href={pageHref()} aria-label="Budlum">
      <img src={asset('wordmark.svg')} alt="" width="462" height="56" />
    </a>
    <div className="header-actions">
      <a className="garden-launch" href={pageHref('garden/')} aria-label="Open Garden">Garden</a>
      <a className="docs-link" href={pageHref('docs/')} aria-current={section === 'docs' ? 'page' : undefined}>Docs</a>
      <div className="navigation-disclosure" ref={wrapper}>
        <button ref={trigger} className={`flower-button${open ? ' is-open' : ''}`} aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="site-navigation" onClick={() => setOpen(!open)}>
          <Flower />
        </button>
        <nav id="site-navigation" aria-label="Main navigation" hidden={!open}>
          <span className="menu-eyebrow">EXPLORE BUDLUM</span>
          <a href={pageHref()} aria-current={landing ? 'page' : undefined}>Home <span aria-hidden="true">01</span></a>
          <a href={pageHref('garden/')}>Garden <span aria-hidden="true">02</span></a>
          <a href={pageHref('docs/')} aria-current={section === 'docs' ? 'page' : undefined}>Documentation <span aria-hidden="true">03</span></a>
          <a href={site.protocolRepository} target="_blank" rel="noopener noreferrer">Source code <span className="external-indicator" aria-hidden="true">↗</span></a>
        </nav>
      </div>
    </div>
  </header>;
}
