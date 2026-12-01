import { asset, pageHref, site } from '../metadata';

export function LandingFooter() {
  return <footer className="landing-footer">
    <span>{site.domain}</span>
    <a href={pageHref('docs/')}>Documentation</a>
    <a href={site.protocolRepository} target="_blank" rel="noopener noreferrer">GitHub</a>
  </footer>;
}

export function PageFooter() {
  return <footer className="page-footer">
    <a href={pageHref()} aria-label="Budlum home"><img src={asset('wordmark.svg')} width="132" height="16" alt="Budlum" /></a>
    <span>{site.domain}</span>
    <a href={site.protocolRepository} target="_blank" rel="noopener noreferrer">GitHub</a>
  </footer>;
}
