/** What is said under a post: the column the design opens beside it. */
import { useEffect, useRef, useState } from 'react';
import { call } from './local';
import { Avatar, called, Gear, Reason, Shell, Trouble, useDoing, Waiting, type Standing } from './bits';
import { Bar } from './Bar';
import { close, open } from './columns';
import { knownPost } from './Feed';
import { Film } from './Film';
import { use } from './session';
import type { List, Word } from './types';
import { moment, useReason, useWords } from './words';

type Root = Word & { answers: Word[] };
/** Two levels, as the design draws them: a word, and what was answered to it or to an answer. */
function tree(words: Word[]): Root[] {
  const roots: Root[] = []; const root = new Map<number, Root>();
  for (const word of words) {
    const above = word.to === null ? undefined : root.get(word.to);
    if (above) { above.answers.push(word); if (word.id !== undefined) root.set(word.id, above); } else { const own = { ...word, answers: [] }; roots.push(own); if (word.id !== undefined) root.set(word.id, own); }
  }
  return roots;
}

export function Said({ column, one }: Standing) {
  const { t, language } = useWords(); const reason = useReason(); const id = Number(column.rest); const post = knownPost(id);
  const { data, error, again } = use<{ words: Word[] }>('words', { post: id }, (event) => event.type === 'posts' || (event.type === 'words' && event.post === id));
  const kept = use<{ have: number; of: number }>(post ? 'post.holders' : null, { object: post?.object ?? '' });
  const lists = use<{ lists: List[] }>('lists', {}, (event) => event.type === 'lists');
  const { doing, error: refused, run } = useDoing(); const [to, setTo] = useState<Word | null>(null); const [film, setFilm] = useState(false); const [picking, setPicking] = useState(false);
  const count = data?.words.length ?? 0; const end = useRef<HTMLDivElement>(null); const before = useRef<number | null>(null);
  useEffect(() => { if (data && before.current !== null && count > before.current) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); if (data) before.current = count; }, [count, data]);
  const word = (one_: Word, answer: boolean) => <div key={one_.id ?? one_.pending} className={`word${answer ? ' is-answer' : ''}${one_.pending ? ' is-growing' : ''}`}>
    <button type="button" className="word-face" aria-label={called(one_.author)} onClick={() => (one_.mine ? open('me') : open('member', one_.author.address))}><Avatar who={one_.author} size="small" /></button>
    <p className="word-head"><strong>{called(one_.author)}</strong><time>{one_.pending ? t('post.growing') : moment(one_.at, language)}</time>
      {one_.id !== undefined && <button type="button" className="link" onClick={() => setTo(one_)}>{t('words.answer')}</button>}
      {one_.mine && one_.id !== undefined && <button type="button" className="link" disabled={doing} onClick={() => void run(async () => { await call('post.remove', { id: one_.id }); await again(); })}>{t('takeBack')}</button>}
      {one_.failed && one_.pending && <button type="button" className="link is-danger" onClick={() => void run(() => call('post.drop', { pending: one_.pending }))}>{t('post.drop')}</button>}</p>
    <p className="word-text">{one_.text}</p>{one_.failed && <p className="reason">{reason(one_.failed)}</p>}
  </div>;
  const choices = [
    { label: t(film ? 'film.hide' : 'film.show'), on: () => setFilm(!film) },
    { label: t('post.toList'), on: () => setPicking(true) },
    ...(post?.mine ? [{ label: t('post.takeBack'), danger: true, on: () => void run(async () => { await call('post.remove', { id }); close('words', column.rest); }) }] : []),
  ];
  return <Shell {...{ column, one }} paper label={t('column.words')}
    bar={<Bar placeholder={to ? t('words.answerTo', { name: called(to.author) }) : t('words.say')} doing={doing} answering={to ? { name: called(to.author), text: to.text, onClear: () => setTo(null) } : null}
      onSend={(text) => run(async () => { await call('word', { post: id, text, ...(to?.id !== undefined ? { to: to.id } : {}) }); setTo(null); await again(); })} />}>
    <header className="head is-stuck">{post && <><Avatar who={post.author} /><strong>{called(post.author)}</strong></>}<Gear label={t('post.more')} choices={choices} /></header>
    {post && <div className="words-post">{post.title && <h3>{post.title}</h3>}{post.text && <p>{post.text}</p>}{kept.data && <p className="quiet">{kept.data.of > 1 ? t('post.kept', { have: kept.data.have, of: kept.data.of }) : t('post.keptAlone')}</p>}</div>}
    {film && post && <Film of={{ object: post.media[0]?.object ?? post.object }} />}
    {picking && post && <div className="menu is-here" role="group" aria-label={t('post.toList')}>{lists.data?.lists.map((list) => { const inside = list.posts.includes(id); return <button key={list.id} type="button" aria-pressed={inside} disabled={doing} onClick={() => void run(async () => { await call(inside ? 'list.remove' : 'list.add', { post: id, list: list.id }); await lists.again(); })}>{list.name}</button>; })}<button type="button" onClick={() => { setPicking(false); open('lists'); }}>{t('lists.new')}</button></div>}
    <Reason code={refused} />
    {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : count === 0 ? <p className="quiet is-middle">{t('words.none')}</p>
      : <div className="words">{tree(data.words).map((said) => <div key={said.id ?? said.pending} className="said">{word(said, false)}{said.answers.length > 0 && <div className="answers">{said.answers.map((answer) => word(answer, true))}</div>}</div>)}</div>}
    <div ref={end} />
  </Shell>;
}
