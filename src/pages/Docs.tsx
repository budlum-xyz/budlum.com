import { useCallback } from 'react';
import { Header } from '../components/Header';
import { useSite } from '../lib/site';
import { site } from '../metadata';
import type { Cells } from '../own/cells';
import type { Hole } from '../own/ground';
import { Ground } from '../own/Ground';
import { laid } from '../own/place';
import { Pointers } from '../own/Pointers';
import { Light, Sign } from '../own/Sign';

const reference = `${site.protocolRepository}/blob/${site.protocolBranch}/docs`;
const WIDE: readonly Hole[] = [[11, 9, 2, 3], [27, 8, 1, 2], [51, 9, 2, 4], [53, 10, 1, 2], [29, 20, 2, 4], [35, 25, 6, 1], [0, 18, 3, 9], [3, 20, 2, 4], [60, 24, 4, 7]];
const PHONE: readonly Hole[] = [[0, 14, 1, 4], [17, 22, 1, 5], [3, 31, 5, 1]];

/** Six ways in, a line for each. */
export function Docs() {
  const { t } = useSite(); const bare = useCallback((size: Cells) => (size.columns < 46 && !size.phone ? [] : laid(size.phone ? PHONE : WIDE, size)), []);
  const ways = [
    { name: t('docs.start'), text: t('docs.start.text'), href: `${site.protocolRepository}#getting-started` }, { name: t('docs.architecture'), text: t('docs.architecture.text'), href: `${reference}/ARCHITECTURE.md` }, { name: t('docs.protocol'), text: t('docs.protocol.text'), href: `${reference}/SPECIFICATION.md` },
    { name: t('docs.security'), text: t('docs.security.text'), href: `${reference}/SECURITY.md` }, { name: t('docs.contributing'), text: t('docs.contributing.text'), href: `${reference}/CONTRIBUTING.md` }, { name: t('docs.source'), text: 'GitHub', href: site.protocolRepository },
  ];
  return <div className="page is-docs"><Ground long bare={bare} stepped={false} /><Pointers /><Light /><Header here="docs" />
    <main id="main-content" tabIndex={-1}><div className="docs-name" data-hole=""><h1 aria-label={t('heading.docs')}><span aria-hidden="true">docs</span></h1><p>{t('docs.lead')}</p></div>
      <ul className="docs-ways" data-hole="">{ways.map((way) => <li key={way.href}><a href={way.href} target="_blank" rel="noopener noreferrer"><span><strong>{way.name}</strong><small>{way.text}</small></span><Sign name="tip" size={19} /></a></li>)}</ul></main></div>;
}
