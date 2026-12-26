/** One tab that breaks takes nothing else with it: it says so, and can be tried again. */
import { Component, type ReactNode } from 'react';
import { Nothing } from './bits';
import { Tab } from './Tab';
import { useWords } from './words';

function Broken({ onAgain }: { onAgain: () => void }) { const { t } = useWords(); return <Tab name="Garden" title={null}><Nothing again={t('again')} onAgain={onAgain}>{t('error.error')}</Nothing></Tab>; }
export class Everything extends Component<{ name: string; children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() { return this.state.broken ? <Broken onAgain={() => this.setState({ broken: false })} /> : this.props.children; }
}
