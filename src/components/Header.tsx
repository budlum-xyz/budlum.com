/**
 * What stands above every page of the site: his key, his name in the middle,
 * two words, and his flower. None of them has a box: the cubes of the ground
 * are missing where they are. The flower rests as a plus, and turns flat into
 * the cross of the cubes; then more of them go, and there are the colours, the
 * other language and the way to the code.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { LANGUAGES } from '../garden/l10n';
import { useSite } from '../lib/site';
import { useGoing } from '../own/going';
import { CubesOf, Ring } from '../look/Choose';
import { putOn, useHref, useLook } from '../look/look';
import { pageHref, site } from '../metadata';
import { CUBE, PETALS } from '../own/ground';

let shown = false; const watchers = new Set<() => void>();
const show = (next: boolean) => { shown = next; watchers.forEach((watch) => watch()); };
/** Whether the menu is open: what a page has in its place makes room. */
export const useMenu = () => useSyncExternalStore((watch) => { watchers.add(watch); return () => { watchers.delete(watch); }; }, () => shown, () => false);

/** One of the brand's own marks, in the colour the page writes with. */
export const Mark = ({ name }: { name: 'wordmark' | 'key' }) => <span className={`logo is-${name}`} aria-hidden="true" />;

export function Header({ here }: { here?: 'docs' | 'garden' | 'scan' }) {
  const open = useMenu(); const { t, language, speak } = useSite(); const href = useHref(); const look = useLook(); const place = useRef<HTMLElement>(null); const flower = useRef<HTMLButtonElement>(null); const other = LANGUAGES.find((one) => one !== language) ?? 'en';
  const going = useGoing(open, 160); useEffect(() => () => show(false), []);
  useEffect(() => {
    if (!open) return; const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { show(false); flower.current?.focus(); } }; const press = (event: PointerEvent) => { if (!place.current?.contains(event.target as Node)) show(false); };
    document.addEventListener('keydown', key); document.addEventListener('pointerdown', press); return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', press); };
  }, [open]);
  return <header ref={place} className={`top${open ? ' is-open' : ''}`}>
    <a className="top-key" data-hole="" href={href(pageHref())} aria-label={t('site.home')}><Mark name="key" /></a><a className="top-name" data-hole="" href={href(pageHref())} aria-label="Budlum"><Mark name="wordmark" /></a>
    <nav aria-label={t('site.ways')}><a className="top-garden" data-hole="" href={href(pageHref('garden/'))} aria-label={here === 'garden' ? 'Garden' : t('site.garden')} aria-current={here === 'garden' ? 'page' : undefined}>Garden</a><a className="top-docs" data-hole="" href={href(pageHref('docs/'))} aria-current={here === 'docs' ? 'page' : undefined}>{t('site.docs')}</a></nav>
    <button ref={flower} type="button" className="top-flower" data-hole="" aria-label={t(open ? 'site.close' : 'site.open')} aria-expanded={open} aria-controls="site-menu" onClick={() => show(!open)}><svg viewBox="-17 -17 226 226" aria-hidden="true"><path d={PETALS} style={{ transformOrigin: `${CUBE / 2}px ${CUBE / 2}px` }} /></svg></button>
    <div id="site-menu" hidden={!open}>
      <div className="menu-cubes" data-hole={open ? '' : undefined}><CubesOf look={look} onLook={(next) => putOn(next, true)} names={{ ground: t('settings.ground'), ink: t('settings.ink'), ring: t('settings.ring'), hue: t('settings.hue') }} shown onShown={() => place.current?.querySelector<HTMLElement>('.ring')?.focus()} /></div>
      <div className="menu-more" data-hole={open ? '' : undefined}><span className="menu-words"><button type="button" lang={other} onClick={() => speak(other)}>{t(`language.${other}`)}</button><a href={site.protocolRepository} target="_blank" rel="noopener noreferrer">GitHub</a></span>{going && <Ring goes={going === 'goes'} hue={look.hue} label={t('settings.hue')} onHue={(hue) => putOn({ hue }, true)} />}</div>
    </div></header>;
}
