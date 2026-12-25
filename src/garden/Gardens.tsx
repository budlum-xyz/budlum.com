/**
 * The button B: the gardens. Each is a group, a place of four cubes on the
 * grid; touched, it opens beside this list. In which of them this phone is a
 * validator its user says here: the cube at the end of a line is lit where it
 * is. The network under all of them stands last, and is chosen the same way.
 */
import { useState } from 'react';
import { Field1, Panel, Plot, Reason, Switch, Thinking, Title, useDoing } from './bits';
import { call } from './local';
import { useHere } from './Nest';
import { gardenName } from './link';
import { forgetAnswers, refreshStatus, useSession } from './session';
import { begin } from './tabs';
import type { GardenLine } from './types';
import { useReason, useWords } from './words';
import { Asking, useConfirmed } from './Yes';
import { Sign } from '../own/Sign';

/** Open one: everything else on the page is asked of it from now on. */
export async function enterGarden(id: string) { await call('garden.open', { chain_id: id }); forgetAnswers(); await refreshStatus(); }

function One({ garden, open, doing, onOpen, onServe }: { garden: GardenLine; open: boolean; doing: boolean; onOpen: () => void; onServe: () => void }) {
  const { t } = useWords(); const here = garden.here ?? 0; const people = garden.people ?? [];
  const line = garden.state && garden.state !== 'open' ? t(garden.state === 'joining' ? 'enter.joining' : 'enter.starting') : garden.runs === false ? t('gardens.asleep') : t('gardens.here', { here: Math.max(1, here), members: Math.max(garden.members ?? 1, people.length, 1) });
  return <li className={`row is-garden${open ? ' is-on' : ''}${garden.news ? ' has-news' : ''}`}>
    <button type="button" className="row-main" aria-current={open ? 'true' : undefined} onClick={onOpen}><Plot lit={garden.runs === false ? 0 : Math.max(1, here)} /><span className="row-words"><strong>{garden.name}</strong><span>{line}</span></span></button>
    <Switch on={garden.serve} label={t('gardens.validate', { garden: garden.name })} disabled={doing} onTurn={onServe} /></li>;
}

export function Gardens({ invite, onInvite }: { invite: string | null; onInvite: () => void }) {
  const { t } = useWords(); const here = useHere(); const { status } = useSession(); const { doing, error, run } = useDoing(); const { asking, confirmed, stop } = useConfirmed(); const reason = useReason();
  const [way, setWay] = useState<'found' | 'join' | null>(invite ? 'join' : null); const [name, setName] = useState(''); const [link, setLink] = useState(invite ?? ''); const testnet = status?.testnet; const known = invite ? gardenName(invite) : null;
  const after = async () => { forgetAnswers(); await refreshStatus(); setWay(null); setName(''); setLink(''); onInvite(); begin(); };
  const enter = (garden: GardenLine) => { if (garden.chain_id === status?.current) here.open('garden'); else void run(async () => { await enterGarden(garden.chain_id); begin(); }); };
  const serve = (garden: GardenLine) => void run(async () => { await call('garden.serve', { chain_id: garden.chain_id, serve: !garden.serve }); await refreshStatus(); });
  const serveNet = () => void run(async () => { if (testnet?.serve) await confirmed('testnet.exit', {}, t('yes.exit')); else await call('testnet.set', { serve: true }); await refreshStatus(); });
  const state = testnet?.state ?? ''; const net = !testnet?.serve ? t('gardens.asleep') : /^(?:full|suspended|unreachable|exiting|paused)$/.test(state) ? t(`testnet.${state}` as 'testnet.full') : testnet.here ? t('gardens.here', { here: testnet.here, members: testnet.members ?? testnet.here }) : t('enter.starting');
  return <Panel top={<Title title={t('tab.gardens')}><span className="caption">{t('gardens.validator')}</span></Title>}>
    <ul className="rows">{status?.gardens.map((garden) => <One key={garden.chain_id} garden={garden} open={garden.chain_id === status.current} doing={doing} onOpen={() => enter(garden)} onServe={() => serve(garden)} />)}
      {testnet && <li className="row is-net"><span className="row-main"><span className="net-sign"><Sign name="sparkle" size={1.3} /></span><span className="row-words"><strong>Budlum</strong><span>{net}</span></span></span><Switch on={testnet.serve} label={t('gardens.validate', { garden: 'Budlum' })} disabled={doing} onTurn={serveNet} /></li>}</ul>
    <Reason code={error} />{status?.garden?.join_refused && <p className="reason" role="alert">{reason(status.garden.join_refused)}</p>}{status?.trouble && <p className="trouble" role="alert">{t('enter.trouble')}<code>{status.trouble}</code></p>}
    <div className="ways">
      {way === null && <p className="actions"><button type="button" className="button" onClick={() => setWay('found')}>{t('gardens.new')}</button><button type="button" className="button" onClick={() => setWay('join')}>{t('gardens.invited')}</button></p>}
      {way === 'found' && <Field1 value={name} onChange={setName} most={48} label={t('found.name')} go={t('found.found')} doing={doing} autoFocus={!here.plan.phone} onGo={() => void run(async () => { await call('garden.found', { name: name.trim() }); await after(); })} />}
      {way === 'join' && (invite && link === invite ? <p className="invited"><strong>{known ?? t('join.title')}</strong><button type="button" className="button" disabled={doing} onClick={() => void run(async () => { await call('garden.join', { invite }); await after(); })}>{t('join.join')}</button><button type="button" className="link" disabled={doing} onClick={() => { setWay(null); onInvite(); }}>{t('join.not')}</button></p>
        : <Field1 value={link} onChange={setLink} label={t('found.link')} go={t('join.join')} doing={doing} autoFocus={!here.plan.phone} onGo={() => void run(async () => { await call('garden.join', { invite: link.trim().replace(/^.*#(?:invite=)?/, '') }); await after(); })} />)}
      {doing && way && <Thinking label={t(way === 'join' ? 'join.joining' : 'waiting')} />}</div>
    {asking && <Asking what={asking} onStop={stop} />}
  </Panel>;
}
