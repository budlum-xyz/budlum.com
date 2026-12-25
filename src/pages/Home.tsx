import { useRef } from 'react';
import { Header } from '../components/Header';
import { LandingFooter } from '../components/Footer';
import { InteractiveGrid } from '../components/InteractiveGrid';
import { Stones } from '../components/Stones';
import { useSite } from '../lib/site';
import { useHref } from '../look/look';
import { asset, pageHref } from '../metadata';

export function Home() {
  const { t, language } = useSite(); const href = useHref(); const art = useRef<HTMLDivElement>(null);
  return <div className="landing">
    <Header landing />
    <main id="main-content" tabIndex={-1} className="hero-scene">
      <InteractiveGrid />
      <span className="scene-cutouts" aria-hidden="true" />
      {language === 'en'
        ? <h1 className="hero-heading"><span className="sr-only">Consensus of consensuses</span><span className="headline" aria-hidden="true" /></h1>
        : <h1 className="hero-heading is-written">{'konsens\u00fcs'}<span>lerin</span>{' konsens\u00fcs\u00fc'}</h1>}
      <div ref={art} className="hero-art" aria-hidden="true">
        {(['art', 'white'] as const).map((name) => <img key={name} className={`hero-picture is-${name}`} src={asset(`hero-${name}-3072.webp`)} srcSet={`${asset(`hero-${name}-1536.webp`)} 1536w, ${asset(`hero-${name}-3072.webp`)} 3072w`} sizes="(max-width: 600px) 190vw, 107vw" alt="" width="3072" height="2565" {...(name === 'art' ? { fetchPriority: 'high' } : { loading: 'lazy' })} />)}
        <Stones picture={art} />
      </div>
      <a className="cultivate-link" href={href(pageHref('docs/#start'))} aria-label={t('site.start')}><span className="cultivate" /></a>
    </main>
    <LandingFooter />
  </div>;
}
