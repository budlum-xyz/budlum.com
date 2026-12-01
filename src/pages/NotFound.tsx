import { Header } from '../components/Header';
import { PageFooter } from '../components/Footer';
import { pageHref } from '../metadata';

export function NotFound() {
  return <div className="inner-page">
    <Header />
    <main id="main-content" tabIndex={-1} className="page-content">
      <div className="page-intro">
        <p className="eyebrow">404 / PAGE NOT FOUND</p>
        <h1>Back to<br /><em>Budlum.</em></h1>
        <p className="intro-copy">This page doesn’t exist. Let’s find your way back.</p>
        <a className="inline-link" href={pageHref()}>Return home</a>
      </div>
      <PageFooter />
    </main>
  </div>;
}
