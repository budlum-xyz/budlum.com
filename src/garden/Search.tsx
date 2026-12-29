/** One word, and everything that has it: people, what was shared, and what was said. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Field, Nothing, Row, Waits } from './bits';
import { called, Face, GroupFace, useKnown, useRunning } from './People';
import { useEach, useSession } from './session';
import { Press, Tab, useHere } from './Tab';
import { pair } from './tabs';
import type { Heard, Member, Post, Posts } from './types';
import { moment, useReason, useWords } from './words';

type Answer = Posts & { q: string; messages?: Heard[] };
let last = '';
/** The part of a text where the word stands. */
const around = (text: string, word: string) => { const at = text.toLowerCase().indexOf(word.toLowerCase()); return at > 34 ? `\u2026${text.slice(at - 24)}` : text; };
export function Search() {
  const { t, language } = useWords(); const reason = useReason(); const here = useHere(); const { status } = useSession(); const running = useRunning(); const known = useKnown(); const [text, setText] = useState(last); const [q, setQ] = useState(last); useEffect(() => { last = text; const timer = window.setTimeout(() => setQ(text.trim()), 180); return () => window.clearTimeout(timer); }, [text]);
  const { data, error, loading, again } = useEach<Answer>(q ? 'search' : null, running, { q }, (event) => event.type === 'posts'); const names = useMemo(() => new Map((status?.gardens ?? []).map((line) => [line.chain_id, line])), [status]); const kept = useRef<Map<string, Answer>>(new Map()); if (data.size) kept.current = data; const answers = q && !error ? (data.size ? data : kept.current) : new Map<string, Answer>();
  const people = new Map<string, { garden: string; who: Member }>(); const posts: { garden: string; post: Post }[] = []; const heard: { garden: string; one: Heard }[] = []; for (const [garden, answer] of answers) { for (const who of answer.members ?? []) if (!people.has(who.address)) people.set(who.address, { garden, who }); for (const post of answer.posts) posts.push({ garden, post }); for (const one of answer.messages ?? []) heard.push({ garden, one }); }
  posts.sort((a, b) => b.post.at - a.post.at); heard.sort((a, b) => b.one.message.at - a.one.message.at); const groups = q ? [...names.values()].filter((line) => line.name.toLowerCase().includes(q.toLowerCase())) : []; const all = people.size + posts.length + heard.length + groups.length;
  return <Tab name={t('tab.search')}><div className="search"><Field label={t('search.placeholder')} placeholder={t('search.placeholder')} sign="lens" value={text} onChange={setText} focus mode="search" max={80} end={text ? <Press sign="cross" label={t('search.clear')} size={18} onClick={() => setText('')} /> : undefined} />
    {q && !all && (loading ? <Waits /> : error ? <Nothing again={t('again')} onAgain={() => again()}>{reason(error)}</Nothing> : <p className="none" role="status">{t('search.none')}</p>)}{all > 0 && <p className="garden-sr" role="status">{t('search.found', { count: all })}</p>}
    {all > 0 && <ul className="rows">{groups.map((line) => <Row key={line.chain_id} face={<GroupFace garden={line} />} title={line.name} line={t('gardens.people', { count: line.members ?? line.people?.length ?? 1 })} onClick={() => here.open('group', line.chain_id)} />)}
      {[...people.values()].map(({ garden, who }) => <Row key={who.address} face={<Face who={who} />} title={called(who)} line={names.get(garden)?.name} onClick={() => here.open('person', pair(garden, who.address))} />)}
      {posts.map(({ garden, post }) => <Row key={pair(garden, post.id)} face={<Face who={post.author} />} title={post.title || around(post.text, q) || t('tab.words')} line={names.get(garden)?.name} time={moment(post.at, language, t)} onClick={() => here.open('words', pair(garden, post.id))} />)}
      {heard.map(({ garden, one }) => { const from = known.get(one.message.sender) ?? one.with.find((who) => who.address === one.message.sender); return <Row key={`${one.session} ${one.message.id}`} face={from ? <Face who={from} /> : null} title={around(one.message.text, q)} line={one.group ? names.get(garden)?.name : t('search.message')} time={moment(one.message.at, language, t)} onClick={() => (one.group ? here.open('group', garden) : here.open('chat', pair(garden, one.session)))} />; })}</ul>}</div></Tab>;
}
