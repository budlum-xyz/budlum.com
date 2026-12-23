/** The bar under what is said: a sparkle for what can be added, the words, and the half sparkle that sends them. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Menu, Press, type Choice } from './bits';
import { useWords } from './words';

type Props = {
  placeholder: string; doing?: boolean; choices?: Choice[]; onSend: (text: string) => Promise<boolean>; answering?: { name: string; text: string; onClear: () => void } | null;
  /** What stands in the bar's place while a voice is recorded, and what sends it then. */
  instead?: ReactNode; onInstead?: () => void; disabled?: string | null;
};

export function Bar({ placeholder, doing = false, choices, onSend, answering = null, instead, onInstead, disabled = null }: Props) {
  const { t } = useWords(); const [text, setText] = useState(''); const [shown, setShown] = useState(false); const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const box = field.current; if (box) { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 132)}px`; } }, [text]);
  useEffect(() => { if (answering) field.current?.focus({ preventScroll: true }); }, [answering]);
  const send = () => {
    if (instead) { onInstead?.(); return; }
    const said = text.trim(); if (!said || doing) return;
    setText(''); void onSend(said).then((went) => { if (!went) setText((now) => now || said); field.current?.focus({ preventScroll: true }); });
  };
  if (disabled) return <p className="talk-bar is-shut">{disabled}</p>;
  return <form className="talk-bar" onSubmit={(event) => { event.preventDefault(); send(); }}>
    {answering && <p className="answering"><span><strong>{answering.name}</strong> {answering.text}</span><Press icon="cross" label={t('cancel')} onClick={answering.onClear} /></p>}
    <div className="bar">
      {choices && <span className={`bar-add${shown ? ' is-open' : ''}`}><Press icon="sparkle" label={t('chat.add')} on={shown} onClick={() => setShown(!shown)} />{shown && <Menu over label={t('chat.add')} choices={choices.map((one) => ({ ...one, on: () => { setShown(false); one.on(); } }))} onClose={() => setShown(false)} />}</span>}
      {instead ?? <textarea ref={field} rows={1} value={text} placeholder={placeholder} aria-label={placeholder} onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !window.matchMedia('(pointer: coarse)').matches) { event.preventDefault(); send(); } }} />}
      <Press type="submit" icon="send" className="bar-send" label={t('send')} disabled={doing || (!instead && !text.trim())} />
    </div>
  </form>;
}
