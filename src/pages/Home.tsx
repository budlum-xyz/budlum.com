import { useCallback, useEffect, useRef } from 'react';
import { Buds } from '../components/Buds';
import { Header, useMenu } from '../components/Header';
import { Stones } from '../components/Stones';
import { files, PICTURES, SIZES, type Picture } from '../lib/hero';
import { useSite } from '../lib/site';
import { useHref } from '../look/look';
import { asset, pageHref } from '../metadata';
import type { Cells } from '../own/cells';
import type { Hole } from '../own/ground';
import { Ground } from '../own/Ground';
import { grown, laid } from '../own/place';
import { Pointers } from '../own/Pointers';
import { Light } from '../own/Sign';

/** Cubes that are missing round the stones and the words: on a page of 64 columns, and on a phone. */
const WIDE: readonly Hole[] = [[0, 5, 4, 11], [4, 6, 3, 5], [7, 7, 2, 1], [0, 16, 2, 3], [11, 2, 4, 2], [15, 2, 2, 1], [60, 5, 4, 8], [57, 6, 3, 3], [55, 7, 2, 1], [62, 13, 2, 3], [40, 3, 3, 1], [42, 4, 3, 1], [17, 6, 30, 3], [19, 9, 3, 1], [42, 9, 4, 1], [45, 10, 2, 1], [22, 28, 20, 3], [24, 31, 7, 1], [38, 31, 6, 1], [43, 32, 2, 1], [0, 38, 6, 8], [6, 39, 3, 5], [9, 41, 2, 1], [57, 37, 7, 9], [54, 39, 3, 4], [52, 40, 2, 1], [27, 49, 10, 3], [29, 48, 6, 1], [26, 50, 1, 1], [37, 50, 2, 1]];
const PHONE: readonly Hole[] = [[2, 6, 14, 6], [3, 12, 3, 1], [11, 12, 4, 1], [14, 13, 2, 1], [0, 8, 1, 6], [17, 7, 1, 5], [2, 29, 14, 3], [4, 32, 4, 1], [12, 32, 3, 1]];

export function Home() {
  const { t, language } = useSite(); const href = useHref(); const hero = useRef<HTMLDivElement>(null); const open = useMenu();
  const bare = useCallback((size: Cells) => (size.phone ? laid(PHONE.filter(([, r]) => !(open && r > 4 && r < 14)), size) : grown(WIDE.filter(([c, r]) => !(open && c > 53 && r < 14)), size)), [open]);
  // The colours are in the menu: with it the picture for the other ground is on its way, and what gives the stones their colour.
  useEffect(() => { if (open) new Image().src = asset('hero-stones.webp'); }, [open]);
  return <div className={`page is-home${open ? ' has-menu' : ''}`}><Ground long bare={bare} stepped={false} /><Pointers /><Light /><Header />
    <main id="main-content" tabIndex={-1}>
      {language === 'en' ? <h1 className="say"><span className="sr-only">Consensus of consensuses</span><span className="say-line" aria-hidden="true" /><span className="say-words" aria-hidden="true">consensus <i>of</i> consensuses</span></h1>
        : <h1 className="say is-written">{'konsens\u00fcs'}<i>lerin</i>{' konsens\u00fcs\u00fc'}</h1>}
      <div ref={hero} className="hero" aria-hidden="true">
        {(Object.keys(PICTURES) as Picture[]).map((name) => <picture key={name}><source type="image/avif" srcSet={files(name, 'avif')} sizes={SIZES} /><img className={`hero-picture is-${name}`} src={asset(`hero-${name}-3072.webp`)} srcSet={files(name, 'webp')} sizes={SIZES} alt="" width="3072" height="2565" loading={open ? 'eager' : 'lazy'} fetchPriority="high" /></picture>)}
        <span className="hero-tint" /><Stones picture={hero} /><Buds />
      </div>
      <a className="grow" href={href(pageHref('docs/'))} aria-label={t('site.start')}><span /></a>
    </main><footer><a className="to-scan" data-hole="" href={href(pageHref('scan/'))}>Scan</a><a className="to-soon" data-hole="" href={href(pageHref('soon/'))}>Soon</a></footer></div>;
}
