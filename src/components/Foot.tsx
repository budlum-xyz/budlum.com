/**
 * The last row of the first page is the first one in a mirror: where he is
 * elsewhere under his key, his name in the middle, two words, and under his
 * flower the way back up. It lies in the cubes as that one does.
 */
import { useRef, useState } from 'react';
import { useSite } from '../lib/site';
import { useHref } from '../look/look';
import { pageHref, site } from '../metadata';
import { Filled } from '../own/Sign';
import { BLOOM } from '../own/signs';
import { Mark } from './Header';
import { useNear } from './near';

/** The mark of GitHub, from its own set of signs. It is the only drawing on the page that is not his. */
const GITHUB = 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z';

export function Foot({ onUp }: { onUp: () => void }) {
  const { t } = useSite(); const href = useHref(); const arrow = useRef<HTMLButtonElement>(null); const near = useNear(arrow); const [times, setTimes] = useState(0); const up = () => { setTimes((n) => n + 1); onUp(); };
  return <footer className="low">
    <nav aria-label={t('story.elsewhere')}><a className="low-code" data-hole="" href={site.protocolRepository} target="_blank" rel="noopener noreferrer" aria-label={t('story.github')}><svg viewBox="0 0 16 16" aria-hidden="true"><path d={GITHUB} /></svg></a>
      <a className="low-garden" data-hole="" href={href(pageHref('garden/'))} aria-label={t('site.garden')}><svg viewBox="-4 -4 108 108" aria-hidden="true">{BLOOM.petals.map((d) => <path key={d} d={d} />)}</svg></a></nav>
    <a className="low-name" data-hole="" href={href(pageHref())} aria-label="Budlum" onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); up(); }}><Mark name="wordmark" /></a>
    <a className="low-scan" data-hole="" href={href(pageHref('scan/'))}>Scan</a><a className="low-soon" data-hole="" href={href(pageHref('soon/'))}>Soon</a>
    <button ref={arrow} type="button" className="low-up" data-hole="" aria-label={t('story.up')} onClick={up}><Filled name="up" times={times} /></button>{near && <span className="says is-low" data-hole="" aria-hidden="true"><span>{t('story.top')}</span></span>}
  </footer>;
}
