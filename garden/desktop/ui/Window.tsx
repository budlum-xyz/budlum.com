/**
 * The whole app: its power sign. A press starts this computer, and then a
 * second place opens under it with the groups it is in, each with the flower
 * that says whether it is one of their validators, and the way to the page.
 * What the page asks its user to confirm takes the place of both.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import en from '../l10n/en/strings.json';
import tr from '../l10n/tr-TR/strings.json';
import { putOn, readLook } from '../../../src/look/look.ts';
import { Ground } from '../../../src/own/Ground.tsx';
import { kindOf } from '../../../src/own/living.ts';
import { Meadow } from '../../../src/own/Meadow.tsx';
import { numberOf } from '../../../src/own/shapes.ts';
import { Bloom, Light, Sign } from '../../../src/own/Sign.tsx';
import { answer, away, listen, now as ask, page, turn, validate, type Asks, type Now } from './bridge.ts';
import { Power } from './Power.tsx';

type Word = keyof typeof en;
/** Often enough that somebody who comes is seen. */
const LOOKS = 3000;
/** Nobody sees a circle that is full at once. */
const FILLS = 1200;
const pause = (ms: number) => new Promise<void>((done) => { window.setTimeout(done, ms); });
const word = (reason: unknown): Word => (typeof reason === 'string' && reason in en ? reason as Word : 'failed');

/** A letter in his own font on one of six colours: a group is a cube. The page and the phone choose them the same way. */
function Letter({ name, of }: { name: string; of: string }) {
  const letter = Array.from(name.trim())[0]?.toLocaleLowerCase('tr') ?? '';
  return <span className={`letter is-${of === 'budlum' ? 6 : (numberOf(of) % 6) + 1}`} aria-hidden="true"><span>{letter}</span></span>;
}

function Confirms({ asks, me, say, onOver }: { asks: Asks; me: string; say: (key: Word) => string; onOver: () => void }) {
  const place = useRef<HTMLElement>(null); const [said, setSaid] = useState(false); const sends = asks.kind === 'send'; const who = sends ? asks.who : me;
  // The window comes over whatever its user was typing into: a key that was meant for that must not be a yes.
  useEffect(() => { place.current?.focus({ preventScroll: true }); }, []);
  const give = async (whether: boolean) => { if (said) return; setSaid(true); await answer(whether).catch(() => undefined); onOver(); };
  return <main ref={place} tabIndex={-1} className="asks" aria-labelledby="asks-what" onKeyDown={(event) => { if (event.key === 'Escape') void give(false); }}>
    <div className="asks-flower" data-hole=""><Meadow people={[{ id: who, kind: kindOf(numberOf(who)), here: true }]} shadow={false} grows scene={(width, height) => ({ stands: [{ x: width / 2, y: height, s: 0.343, stem: 200, bend: 4, rx: 12, ry: -14 }] })} /></div>
    <div className="asks-words" data-hole="">
      <h1 id="asks-what">{sends ? asks.name : say(`deed.${asks.kind}` as Word)}</h1>
      {sends && <><p className="asks-much" style={{ '--n': Math.max(4, asks.amount.length) } as React.CSSProperties}>{asks.amount}</p><p className="asks-unit">BUD</p>{asks.to !== asks.name && <p className="asks-to">{asks.to}</p>}</>}
      <button type="button" className="button" disabled={said} onClick={() => void give(true)}>{say('confirm')}</button>
      <button type="button" className="link" disabled={said} onClick={() => void give(false)}>{say('decline')}</button>
    </div>
  </main>;
}

export function Window() {
  const [now, setNow] = useState<Now | null>(null); const [starts, setStarts] = useState(false); const [wrong, setWrong] = useState<Word | null>(null); const [rows, setRows] = useState<Record<string, Word | 'waits'>>({}); const asked = useRef(0);
  const words = (now?.language ?? (navigator.language.startsWith('tr') ? 'tr' : 'en')) === 'tr' ? tr : en; const say = useCallback((key: Word) => words[key] ?? en[key], [words]);
  const look = useCallback(async () => {
    const mine = ++asked.current;
    try { const found = await ask(); if (mine === asked.current) setNow(found); } catch (reason) { if (mine === asked.current) setWrong(word(reason)); }
  }, []);
  useEffect(() => {
    void look(); const timer = window.setInterval(() => void look(), LOOKS); const ends = [listen('changed', () => void look()), listen<string>('wrong', (what) => setWrong(word(what)))];
    return () => { window.clearInterval(timer); ends.forEach((end) => end()); };
  }, [look]);
  // The look its user chose on the page, or the computer's own ground until they have.
  const chosen = now?.look; useLayoutEffect(() => {
    if (chosen === undefined) return; const read = readLook(chosen); if (read) { putOn(read); return; }
    const dark = window.matchMedia('(prefers-color-scheme: dark)'); const wear = () => { putOn(dark.matches ? { ground: 'dark', ink: 'light' } : { ground: 'light', ink: 'dark' }); };
    wear(); dark.addEventListener('change', wear); return () => dark.removeEventListener('change', wear);
  }, [chosen]);
  useEffect(() => { document.documentElement.lang = now?.language ?? 'en'; }, [now?.language]);

  const opening = starts || (now?.opening ?? false); const on = !opening && (now?.on ?? false);
  const press = async () => {
    if (opening) return; setWrong(null);
    if (on) { setNow((was) => was && { ...was, on: false, groups: [], here: 0 }); await turn(false).catch(() => undefined); void look(); return; }
    setStarts(true);
    try { await Promise.all([turn(true), pause(FILLS)]); } catch (reason) { setWrong(word(reason)); }
    await look(); setStarts(false);
  };
  const flip = async (id: string, to: boolean) => {
    const put = (value: boolean) => setNow((was) => was && { ...was, groups: was.groups.map((one) => (one.id === id ? { ...one, validates: value } : one)) });
    asked.current += 1; setRows((all) => ({ ...all, [id]: 'waits' })); put(to);
    try { await validate(id, to); setRows(({ [id]: _, ...rest }) => rest); } catch (reason) { put(!to); setRows((all) => ({ ...all, [id]: word(reason) })); }
    void look();
  };
  const show = async () => { setWrong(null); try { await page(); } catch (reason) { setWrong(word(reason)); } };

  const mac = now?.system === 'macos'; const how = wrong === 'browser' ? 'browserHow' : wrong === 'failed.keys' ? 'failed.keysHow' : null;
  const state = wrong ? say(wrong) : opening ? say('opening') : on ? say('on') : say('off');
  const more = how ? say(how) : on && now ? (now.paused ? say('paused') : now.here === 1 ? say('here.one') : now.here > 1 ? say('here').replace('{count}', String(now.here)) : '') : '';
  return <div className={`window${mac ? ' is-mac' : ''}`}>
    <Ground /><Light />
    <div className="bar" data-tauri-drag-region="" />
    {now && (mac ? <div className="bar-mac" data-hole="" aria-hidden="true" /> : <button type="button" className="bar-close" data-hole="" aria-label={say('close')} title={say('close')} onClick={() => void away()}><Sign name="cross" size={18} /></button>)}
    {now?.asks ? <Confirms key={JSON.stringify(now.asks)} asks={now.asks} me={now.me} say={say} onOver={() => void look()} /> : now || wrong ? <main className="switch">
      <h1 className="sr-only">Garden</h1>
      <div className="switch-sign" data-hole=""><Power state={opening ? 'opening' : on ? 'on' : 'off'} label="Garden" onPress={() => void press()} />
        <p className="switch-word" role="status"><strong key={state}>{state}</strong><span key={more}>{more}</span></p></div>
      {on && now && <div className="switch-place" data-hole="">
        {now.groups.length > 0 && <ul className="switch-groups">{now.groups.map(({ id, name, validates }, i) => { const row = rows[id]; return <li key={id} style={{ '--i': i } as React.CSSProperties}>
          <button type="button" role="switch" aria-checked={validates} aria-busy={row === 'waits'} disabled={row === 'waits'} onClick={() => void flip(id, !validates)}><Letter name={name} of={id} /><span className="group-name"><span>{name}</span>{row && row !== 'waits' && <small role="alert">{say(row)}</small>}</span><Bloom on={validates} size={26} /></button></li>; })}</ul>}
        <button type="button" className="button switch-page" style={{ '--i': now.groups.length } as React.CSSProperties} onClick={() => void show()}>{say('page')}</button>
      </div>}
    </main> : null}
  </div>;
}
