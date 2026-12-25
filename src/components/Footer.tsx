import { useSite } from '../lib/site';
import { useHref } from '../look/look';
import { pageHref, site } from '../metadata';

export function LandingFooter() {
  const { t } = useSite(); const href = useHref();
  return <footer className="landing-footer">
    <span>{site.domain}</span>
    <a href={href(pageHref('docs/'))}>{t('site.docs')}</a>
    <a href={site.protocolRepository} target="_blank" rel="noopener noreferrer">GitHub</a>
  </footer>;
}
