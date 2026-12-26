import { useCallback, useState, type CSSProperties } from 'react';
import { Header } from '../components/Header';
import { useSite } from '../lib/site';
import { useHref } from '../look/look';
import { pageHref } from '../metadata';
import type { Cells } from '../own/cells';
import { CUBE, PETALS, type Hole } from '../own/ground';
import { Ground } from '../own/Ground';
import { laid } from '../own/place';
import { Pointers } from '../own/Pointers';
import { Light } from '../own/Sign';

const WIDE: readonly Hole[] = [[26, 9, 13, 13], [24, 11, 2, 4], [39, 16, 2, 3], [41, 17, 1, 1], [0, 7, 3, 8], [61, 20, 3, 8]]; const PHONE: readonly Hole[] = [[3, 11, 13, 13], [2, 13, 1, 4], [16, 18, 1, 3]];
/** His cubes as a cross: the one in the middle first, then the four arms. */
const CROSS = [[0, 0], ...[1, 2, 3, 4].flatMap((i) => [[i, i], [-i, -i], [i, -i], [-i, i]])];

/** Nothing is here: the cubes come together to a cross. A press sends a wave through them. */
export function NotFound() {
  const { t } = useSite(); const href = useHref(); const [beat, setBeat] = useState(0); const bare = useCallback((size: Cells) => laid(size.phone ? PHONE : WIDE, size), []);
  return <div className="page is-lost"><Ground long bare={bare} stepped={false} /><Pointers /><Light /><Header />
    <main id="main-content" tabIndex={-1}><h1 className="sr-only">{t('heading.lost')}</h1><div className="cross" aria-hidden="true" onPointerDown={() => setBeat((n) => n + 1)}>{CROSS.map(([x, y]) => { const ring = Math.max(Math.abs(x), Math.abs(y)); return <span key={`${x} ${y}`} style={{ '--i': x, '--j': y, '--far': 5 - ring, '--ring': ring, '--arm': ring ? (x > 0 ? 0 : 1) + (y > 0 ? 0 : 2) : 0, '--dx': Math.sign(x), '--dy': Math.sign(y) } as CSSProperties}><svg key={beat} className={beat ? 'waves' : undefined} viewBox={`0 0 ${CUBE} ${CUBE}`}><rect width={CUBE} height={CUBE} /><path d={PETALS} /></svg></span>; })}</div>
      <p className="lost-way" data-hole=""><a className="button" href={href(pageHref())}>{t('site.home')}</a></p></main></div>;
}
