import { Header } from '../components/Header';
import { LandingFooter } from '../components/Footer';
import { InteractiveGrid } from '../components/InteractiveGrid';
import { asset, pageHref } from '../metadata';

export function Home() {
  return <div className="landing">
    <Header landing />
    <main id="main-content" tabIndex={-1} className="hero-scene">
      <InteractiveGrid />
      <img className="scene-cutouts" src={asset('pattern-cutouts.webp')} alt="" aria-hidden="true" width="3840" height="4320" />
      <h1 className="hero-heading">
        <span className="sr-only">Consensus of consensuses</span>
        <img src={asset('headline.svg')} alt="" width="1735" height="64" />
      </h1>
      <picture className="hero-art" aria-hidden="true">
        <source type="image/webp" srcSet={`${asset('hero-art-1536.webp')} 1536w, ${asset('hero-art-3072.webp')} 3072w`} sizes="(max-width: 600px) 190vw, 107vw" />
        <img src={asset('hero-art-3072.webp')} alt="" width="3072" height="2565" fetchPriority="high" />
      </picture>
      <a className="cultivate-link" href={pageHref('docs/#start')} aria-label="Grow and cultivate. Explore Budlum documentation.">
        <img src={asset('grow-cultivate.webp')} alt="grow & cultivate" width="803" height="90" />
      </a>
    </main>
    <LandingFooter />
  </div>;
}
