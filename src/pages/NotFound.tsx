import { Header } from '../components/Header';
import { LandingFooter } from '../components/Footer';
import { useSite } from '../lib/site';
import { useHref } from '../look/look';
import { pageHref } from '../metadata';
import { Meadow } from '../own/Meadow';

const NOBODY: { id: string; here: boolean }[] = [];

/** Nothing is here: the garden without a flower, and the way back. */
export function NotFound() {
  const { t } = useSite(); const href = useHref();
  return <div className="inner-page">
    <Header />
    <main id="main-content" tabIndex={-1} className="paper-place"><div className="paper is-lost">
      <Meadow people={NOBODY} grows />
      <div className="lost-words"><h1>{t('heading.lost')}</h1><p className="actions"><a className="button" href={href(pageHref())}>{t('site.home')}</a></p></div>
    </div></main>
    <LandingFooter />
  </div>;
}
