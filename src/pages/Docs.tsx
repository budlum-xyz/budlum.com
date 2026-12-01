import { Header } from '../components/Header';
import { PageFooter } from '../components/Footer';
import { site } from '../metadata';

const reference = `${site.protocolRepository}/blob/${site.protocolBranch}/docs`;
const resources = [
  { title: 'Getting started', label: 'YOUR FIRST STEP', href: `${site.protocolRepository}#getting-started`, description: 'Set up your development environment and explore the protocol.' },
  { title: 'Architecture', label: 'THE BIG PICTURE', href: `${reference}/ARCHITECTURE.md`, description: 'Discover how independent networks share a common settlement layer.' },
  { title: 'Protocol reference', label: 'THE DETAILS', href: `${reference}/SPECIFICATION.md`, description: 'Explore interfaces, data structures and protocol specifications.' },
  { title: 'Security', label: 'THE FOUNDATIONS', href: `${reference}/SECURITY.md`, description: 'Understand the security model and its trust boundaries.' },
  { title: 'Contributing', label: 'BUILD TOGETHER', href: `${reference}/CONTRIBUTING.md`, description: 'Help shape Budlum through code, ideas and collaboration.' },
  { title: 'Source code', label: 'EXPLORE THE CODE', href: site.protocolRepository, description: 'Browse the implementation and follow the project on GitHub.' },
];

export function Docs() {
  return <div className="inner-page">
    <Header section="docs" />
    <main id="main-content" tabIndex={-1} className="page-content docs-content">
      <div className="page-intro">
        <p className="eyebrow">BUDLUM / DEVELOPERS</p>
        <h1>Build with Budlum.<br /><em>Start here.</em></h1>
        <p className="intro-copy">Developer guides and protocol references.<br />Find your next step.</p>
      </div>
      <section id="start" className="resource-grid" aria-label="Developer resources">
        {resources.map((resource) => <a className="resource-card" key={resource.title} href={resource.href} target="_blank" rel="noopener noreferrer">
          <span className="eyebrow">{resource.label}</span>
          <h2>{resource.title}</h2>
          <p>{resource.description}</p>
          <span className="resource-action">Explore <span aria-hidden="true">↗</span></span>
        </a>)}
      </section>
      <PageFooter />
    </main>
  </div>;
}
