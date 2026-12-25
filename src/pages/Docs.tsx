import { Header } from '../components/Header';
import { LandingFooter } from '../components/Footer';
import { useSite } from '../lib/site';
import { site } from '../metadata';
import { Sign } from '../own/Sign';

const reference = `${site.protocolRepository}/blob/${site.protocolBranch}/docs`;

/** Six ways in, a line for each, in a piece cut out of the grid. */
export function Docs() {
  const { t } = useSite();
  const ways = [
    { name: t('docs.start'), text: t('docs.start.text'), href: `${site.protocolRepository}#getting-started` },
    { name: t('site.architecture'), text: t('docs.architecture.text'), href: `${reference}/ARCHITECTURE.md` },
    { name: t('site.specification'), text: t('docs.specification.text'), href: `${reference}/SPECIFICATION.md` },
    { name: t('docs.security'), text: t('docs.security.text'), href: `${reference}/SECURITY.md` },
    { name: t('docs.contributing'), text: t('docs.contributing.text'), href: `${reference}/CONTRIBUTING.md` },
    { name: t('docs.source'), text: t('docs.source.text'), href: site.protocolRepository },
  ];
  return <div className="inner-page">
    <Header section="docs" />
    <main id="main-content" tabIndex={-1} className="paper-place"><div className="paper">
      <h1>{t('heading.docs')}</h1>
      <ul id="start" className="ways-in">{ways.map((way) => <li key={way.href}><a href={way.href} target="_blank" rel="noopener noreferrer"><span><strong>{way.name}</strong><span>{way.text}</span></span><Sign name="next" size={0.8} /></a></li>)}</ul>
    </div></main>
    <LandingFooter />
  </div>;
}
