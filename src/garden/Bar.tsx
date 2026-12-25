/** Where one writes: a sparkle for what can be added, the words, and half a sparkle that sends them. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Press, Signs, type Choice } from './bits';
import { useWords } from './words';

type Props = {
  placeholder: string; doing?: boolean; choices?: Choice[]; onSend: (text: string) => Promise<boolean>; answering?: { name: string; text: string; onClear: () => void } | null;
  /** What stands in the place of the words while a voice is recorded, and what sends it then. */
  instead?: ReactNode; onInstead?: () => void;
};

export function Bar({ placeholder, doing = false, choices, onSend, answering = null, instead, onInstead }: Props) {
  const { t } = useWords(); const [text, setText] = useState(''); const [shown, setShown] = useState(false); const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const box = field.current; if (box) { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 132)}px`; } }, [text, shown]);
  useEffect(() => { if (answering) field.current?.focus({ preventScroll: true }); }, [answering]);
  const full = Boolean(instead) || text.trim() !== '';
  const send = () => {
    if (instead) { onInstead?.(); return; }
    const said = text.trim(); if (!said || doing) return;
    setText(''); void onSend(said).then((went) => { if (!went) setText((now) => now || said); field.current?.focus({ preventScroll: true }); });
  };
  return <form className={`bar${shown ? ' is-open' : ''}`} onSubmit={(event) => { event.preventDefault(); send(); }}>
    {answering && <p className="answering"><span><strong>{answering.name}</strong> {answering.text}</span><Press quiet icon="cross" size={0.8} label={t('cancel')} onClick={answering.onClear} /></p>}
    <div className="bar-line">
      {choices && <Press quiet icon="sparkle" size={1.1} className="bar-add" label={t('chat.add')} on={shown} onClick={() => setShown(!shown)} />}
      {/* The three signs come out beside the sparkle, in the place of the words. */}
      {shown && choices ? <Signs label={t('chat.add')} choices={choices.map((one) => ({ ...one, on: () => { setShown(false); one.on(); } }))} onClose={() => setShown(false)} />
        : instead ?? <textarea ref={field} rows={1} value={text} placeholder={placeholder} aria-label={placeholder} enterKeyHint="send" onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia('(pointer: coarse)').matches) { event.preventDefault(); send(); } }} />}
      <Press quiet type="submit" icon="next" size={1.1} className={full ? 'is-full' : ''} label={t('send')} disabled={doing || !full} />
    </div>
  </form>;
}
