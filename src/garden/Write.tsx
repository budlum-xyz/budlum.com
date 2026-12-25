/** Something new, written the way it will stand: the pictures, a title over a hair, the words, and on the seam the sparkle that shares it. */
import { useEffect, useRef } from 'react';
import { Sign } from '../own/Sign';
import { Press, Reason, useDoing } from './bits';
import { drop, ready, setDraft, share, take, useDraft } from './draft';
import { size } from './media';
import { useHere } from './Nest';
import { Quarters } from './Sparkle';
import { useReason, useWords } from './words';

export function Write({ first }: { first: string }) {
  const { t, language } = useWords(); const here = useHere(); const reason = useReason(); const draft = useDraft(); const { doing, error, run, clear } = useDoing();
  const field = useRef<HTMLTextAreaElement>(null); const pictures = useRef<HTMLInputElement>(null); const files = useRef<HTMLInputElement>(null);
  useEffect(() => { const box = field.current; if (box) { box.style.height = 'auto'; box.style.height = `${box.scrollHeight}px`; } }, [draft.text]);
  // It was opened for a picture or a file: their window is the next thing.
  useEffect(() => { if (first === 'album') pictures.current?.click(); if (first === 'file') files.current?.click(); }, [first]);
  const add = (some: Iterable<File>) => { clear(); take(some); }; const full = ready(draft); const coming = draft.chosen.some((chosen) => !chosen.seed && !chosen.failed);
  const go = () => { if (full && !doing) void run(async () => { await share(); here.close(); }); };
  const seen = draft.chosen.filter((chosen) => chosen.url); const others = draft.chosen.filter((chosen) => !chosen.url);
  return <div className="open">
    <form className="post write" aria-label={t('tab.write')} onSubmit={(event) => { event.preventDefault(); go(); }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); add(event.dataTransfer.files); }}>
      <div className="post-paper">
        {seen.length > 0 && <div className={`pictures is-${Math.min(seen.length, 4)}`}>{seen.map((chosen) => <span key={chosen.id} className={`shown write-picture${chosen.seed ? '' : ' is-coming'}`}>{chosen.file.type.startsWith('video/') ? <video src={chosen.url ?? ''} muted playsInline /> : <img src={chosen.url ?? ''} alt={chosen.file.name} />}
          <Press icon="cross" className="write-drop" label={t('write.drop', { name: chosen.file.name })} onClick={() => drop(chosen.id)} />{chosen.failed && <span className="reason">{reason(chosen.failed)}</span>}</span>)}</div>}
        <div className="post-words">
          <input className="write-title" value={draft.title} maxLength={120} placeholder={t('write.title')} aria-label={t('write.title')} autoFocus={!here.plan.phone} onChange={(event) => setDraft({ title: event.target.value })} />
          <textarea ref={field} rows={5} value={draft.text} placeholder={t('write.text')} aria-label={t('write.text')} onChange={(event) => setDraft({ text: event.target.value })}
            onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); add(event.clipboardData.files); } }} onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) go(); }} />
          {others.map((chosen) => <p key={chosen.id} className="shown-file"><Sign name="page" size={1.1} /><span><strong>{chosen.file.name}</strong><span>{chosen.failed ? reason(chosen.failed) : size(chosen.file.size, language)}</span></span><Press icon="cross" label={t('write.drop', { name: chosen.file.name })} onClick={() => drop(chosen.id)} /></p>)}
        </div></div>
      <button className="seam write-share" disabled={!full || doing} aria-label={t('write.share')} title={t('write.share')}><Quarters part={doing ? 2 : full ? 4 : coming ? 1 : 0} /></button>
      <footer><Press icon="eye" label={t('write.album')} onClick={() => pictures.current?.click()} /><Press icon="page" label={t('write.file')} onClick={() => files.current?.click()} /></footer>
    </form>
    <input ref={pictures} type="file" accept="image/*,video/*" multiple hidden onChange={(event) => { if (event.target.files) add(event.target.files); event.target.value = ''; }} />
    <input ref={files} type="file" multiple hidden onChange={(event) => { if (event.target.files) add(event.target.files); event.target.value = ''; }} />
    <Reason code={error} />
  </div>;
}
