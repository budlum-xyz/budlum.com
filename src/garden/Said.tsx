/** What is said under a post. */
import { useEffect, useRef, useState } from 'react';
import { call, objectPath } from './local';
import { called, Gear, Menu, Panel, Person, Reason, Shown, Top, Trouble, useDoing, Waiting, type Choice } from './bits';
import { Bar } from './Bar';
import { knownPost } from './Feed';
import { Film } from './Film';
import { useHere } from './Nest';
import { use } from './session';
import type { List, Word } from './types';
import { moment, useReason, useWords } from './words';

type Root = Word & { answers: Word[] };
/** Two levels: a word, and what was answered to it or to an answer. */
function tree(words: Word[]): Root[] {
  const roots: Root[] = []; const root = new Map<number, Root>();
  for (const word of words) {
    const above = word.to === null ? undefined : root.get(word.to);
    if (above) { above.answers.push(word); if (word.id !== undefined) root.set(word.id, above); } else { const own = { ...word, answers: [] }; roots.push(own); if (word.id !== undefined) root.set(word.id, own); }
  }
  return roots;
}

export function Said({ id }: { id: number }) {
  const { t, language } = useWords(); const here = useHere(); const reason = useReason(); const post = knownPost(id);
  const { data, error, again } = use<{ words: Word[] }>('words', { post: id }, (event) => event.type === 'posts' || (event.type === 'words' && event.post === id));
  const lists = use<{ lists: List[] }>('lists', {}, (event) => event.type === 'lists');
  const { doing, error: refused, run } = useDoing(); const [to, setTo] = useState<Word | null>(null); const [film, setFilm] = useState(false); const [picking, setPicking] = useState(false);
  const count = data?.words.length ?? 0; const end = useRef<HTMLDivElement>(null); const before = useRef<number | null>(null);
  useEffect(() => { if (data && before.current !== null && count > before.current) end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); if (data) before.current = count; }, [count, data]);
  const word = (one: Word, answer: boolean) => <div key={one.id ?? one.pending} className={`word${answer ? ' is-answer' : ''}${one.mine ? ' is-mine' : ''}${one.pending ? ' is-growing' : ''}`}>
    <button type="button" className="word-face" aria-label={called(one.author)} onClick={() => (one.mine ? here.open('me') : here.open('member', one.author.address))}><Person who={one.author} size={1.4} /></button>
    <div className="word-body"><p className="bubble">{one.text}</p>
      <p className="word-foot"><span>{called(one.author)}</span><time>{one.pending ? t('post.growing') : moment(one.at, language)}</time>
        {one.id !== undefined && <button type="button" className="link" onClick={() => setTo(one)}>{t('words.answer')}</button>}
        {one.mine && one.id !== undefined && <button type="button" className="link" disabled={doing} onClick={() => void run(async () => { await call('post.remove', { id: one.id }); await again(); })}>{t('takeBack')}</button>}
        {one.failed && one.pending && <button type="button" className="link is-danger" onClick={() => void run(() => call('post.drop', { pending: one.pending }))}>{t('post.drop')}</button>}</p>
      {one.failed && <p className="reason">{reason(one.failed)}</p>}</div>
  </div>;
  const choices: Choice[] = [
    { icon: 'pin', label: t('post.toList'), on: () => setPicking(true) },
    { icon: 'take', label: t(film ? 'film.hide' : 'film.show'), on: () => setFilm(!film) },
    ...(post?.mine ? [{ icon: 'shovel', label: t('post.takeBack'), danger: true, on: () => void run(async () => { await call('post.remove', { id }); here.close(); }) } satisfies Choice] : []),
  ];
  const picture = post?.media.find((media) => /^(?:image|video)\//.test(media.type)); const name = post ? called(post.author) : '';
  return <Panel className="is-full is-talk" top={<Top who={post?.author} title={name || t('tab.words')} onTitle={post ? () => (post.mine ? here.open('me') : here.open('member', post.author.address)) : undefined}><Gear label={t('post.more')} choices={choices} /></Top>}
    low={<Bar placeholder={to ? t('words.answerTo', { name: called(to.author) }) : t('words.say')} doing={doing} answering={to ? { name: called(to.author), text: to.text, onClear: () => setTo(null) } : null}
      onSend={(text) => run(async () => { await call('word', { post: id, text, ...(to?.id !== undefined ? { to: to.id } : {}) }); setTo(null); await again(); })} />}>
      {film && post ? <Film of={{ object: post.media[0]?.object ?? post.object }} /> : picture && <div className="words-picture"><Shown media={picture} path={objectPath(picture.object)} /></div>}
      {post?.title && <h2 className="words-title">{post.title}</h2>}{post?.text && <p className="words-text">{post.text}</p>}
      {picking && post && <Menu label={t('post.toList')} onClose={() => setPicking(false)} choices={[...(lists.data?.lists ?? []).map((list): Choice => { const inside = list.posts.includes(id); return { icon: 'pin', label: list.name, checked: inside, on: () => void run(async () => { await call(inside ? 'list.remove' : 'list.add', { post: id, list: list.id }); await lists.again(); }) }; }), { icon: 'sparkle', label: t('lists.new'), on: () => { setPicking(false); here.open('lists'); } }]} />}
      <Reason code={refused} />
      {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting /> : <div className="words">{tree(data.words).map((said) => <div key={said.id ?? said.pending} className="word-root">{word(said, false)}{said.answers.length > 0 && <div className="answers">{said.answers.map((answer) => word(answer, true))}</div>}</div>)}</div>}
      <div ref={end} /></Panel>;
}
