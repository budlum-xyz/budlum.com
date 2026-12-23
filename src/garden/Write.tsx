/** Something new, written the way it will stand: the pictures, a title over a hair, the words. And beside it the post it becomes. */
import { useEffect, useRef } from 'react';
import { Gear, Reason, Shell, Shown, useDoing, type Standing } from './bits';
import { close, open } from './columns';
import { drop, ready, setDraft, share, take, useDraft } from './draft';
import { Post } from './Feed';
import { Icon } from './Icon';
import { size } from './media';
import { useSession } from './session';
import { Quarters } from './Sparkle';
import { useReason, useWords } from './words';
import { called } from './bits';

const PICTURES = 'image/*,video/*';

export function Write({ column, one }: Standing) {
  const { t, language } = useWords(); const reason = useReason(); const draft = useDraft(); const { doing, error, run, clear } = useDoing();
  const field = useRef<HTMLTextAreaElement>(null); const pictures = useRef<HTMLInputElement>(null); const files = useRef<HTMLInputElement>(null);
  useEffect(() => { const box = field.current; if (box) { box.style.height = 'auto'; box.style.height = `${box.scrollHeight}px`; } }, [draft.text]);
  // It was opened by the sparkle's "Album" or "File": their window is the next thing.
  useEffect(() => { if (column.rest === 'album') pictures.current?.click(); if (column.rest === 'file') files.current?.click(); }, [column.rest]);
  const add = (some: Iterable<File>) => { clear(); take(some); };
  const go = () => { if (ready(draft) && !doing) void run(async () => { await share(); close('draft'); close('write'); open('feed'); }); };
  const seen = draft.chosen.filter((chosen) => chosen.url); const others = draft.chosen.filter((chosen) => !chosen.url);
  return <Shell {...{ column, one }} label={t('column.write')}>
    <form className="write post" onSubmit={(event) => { event.preventDefault(); go(); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); add(event.dataTransfer.files); }}>
      {seen.length > 0 && <div className={`pictures is-${Math.min(seen.length, 4)}`}>{seen.map((chosen) => <span key={chosen.id} className={`shown write-picture${chosen.seed ? '' : ' is-coming'}`}>{chosen.file.type.startsWith('video/') ? <video src={chosen.url ?? ''} muted playsInline /> : <img src={chosen.url ?? ''} alt={chosen.file.name} />}
        <button type="button" className="press write-drop" aria-label={t('write.drop', { name: chosen.file.name })} onClick={() => drop(chosen.id)}><Icon name="cross" /></button>{chosen.failed && <span className="reason">{reason(chosen.failed)}</span>}</span>)}</div>}
      <div className="post-words">
        <input className="write-title" value={draft.title} maxLength={120} placeholder={t('write.title')} aria-label={t('write.title')} onChange={(event) => setDraft({ title: event.target.value })} />
        <textarea ref={field} rows={6} value={draft.text} placeholder={t('write.text')} aria-label={t('write.text')} onChange={(event) => setDraft({ text: event.target.value })}
          onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); add(event.clipboardData.files); } }} onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) go(); }} />
        {others.map((chosen) => <p key={chosen.id} className="shown-file"><Icon name="page" /><span><strong>{chosen.file.name}</strong><span>{chosen.failed ? reason(chosen.failed) : size(chosen.file.size, language)}</span></span><button type="button" className="press" aria-label={t('write.drop', { name: chosen.file.name })} onClick={() => drop(chosen.id)}><Icon name="cross" /></button></p>)}
      </div>
      <footer><span className="post-by"><Gear icon="clip" label={t('write.add')} choices={[{ label: t('write.album'), on: () => pictures.current?.click() }, { label: t('write.file'), on: () => files.current?.click() }, ...(one ? [] : [{ label: t('write.look'), on: () => open('draft') }])]} /></span>
        <button className="seam write-share" disabled={!ready(draft) || doing} aria-label={t('write.share')} title={t('write.share')}><Quarters part={ready(draft) ? 4 : 0} /></button>
        <span className="post-said"><button className="button" disabled={!ready(draft) || doing}>{t(doing ? 'working' : 'write.share')}</button></span></footer>
    </form>
    <input ref={pictures} type="file" accept={PICTURES} multiple hidden onChange={(event) => { if (event.target.files) add(event.target.files); event.target.value = ''; }} />
    <input ref={files} type="file" multiple hidden onChange={(event) => { if (event.target.files) add(event.target.files); event.target.value = ''; }} />
    <Reason code={error} /><p className="quiet is-middle">{t('write.note')}</p>
  </Shell>;
}

/** The post as it will be in the garden. */
export function Look({ column, one }: Standing) {
  const { t, language } = useWords(); const draft = useDraft(); const me = useSession().status?.garden?.me;
  const seen = draft.chosen.filter((chosen) => chosen.url); const others = draft.chosen.filter((chosen) => !chosen.url);
  return <Shell {...{ column, one }} label={t('column.draft')}>
    <p className="found-count">{t('column.draft')}</p>
    <article className={`post${seen.length ? ' has-pictures' : ''}`}>
      <Post title={draft.title} text={draft.text} pictures={seen.map((chosen) => <span key={chosen.id} className="shown">{chosen.file.type.startsWith('video/') ? <video src={chosen.url ?? ''} muted playsInline /> : <img src={chosen.url ?? ''} alt="" />}</span>)}
        files={others.map((chosen) => <Shown key={chosen.id} media={{ type: 'application/octet-stream', name: chosen.file.name, bytes: chosen.file.size, width: 0, height: 0 }} path="" />)} />
      <footer><span className="post-by">{me && <span>{called(me)}</span>}<time>{new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(new Date())}</time></span><span className="seam"><Quarters part={0} /></span><span className="post-said"><Icon name="word" /></span></footer>
    </article>
  </Shell>;
}
