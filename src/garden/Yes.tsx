/**
 * What only this user may do is confirmed in the app: it sends a
 * notification, a touch on it leads to Android's own window, and there it is
 * confirmed, whatever was on the screen. The page waits beside it, and is a
 * way there too: it is on the same phone.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Sign } from '../own/Sign';
import { approvalIntent, call, LocalError } from './local';
import { useEvents } from './session';
import { useWords } from './words';

/** How long the page waits for the answer. The app tells when it is there; the page also asks for it. */
const PATIENCE = 300_000; const AGAIN = 1200;

export function useConfirmed(): { asking: string | null; confirmed: <T>(method: string, params: Record<string, unknown>, what: string) => Promise<T>; stop: () => void } {
  const [asking, setAsking] = useState<string | null>(null); const over = useRef(false); const wake = useRef<() => void>(() => undefined);
  useEvents((event) => { if (event.type === 'answered') wake.current(); });
  useEffect(() => {
    // Whoever comes back from the app finds what they confirmed.
    const back = () => { if (document.visibilityState === 'visible') wake.current(); };
    document.addEventListener('visibilitychange', back); return () => { document.removeEventListener('visibilitychange', back); over.current = true; wake.current(); };
  }, []);
  const confirmed = useCallback(async <T,>(method: string, params: Record<string, unknown>, what: string): Promise<T> => {
    const until = Date.now() + PATIENCE; over.current = false; const cancelled = () => new LocalError('cancelled', 'Not asked for any longer.');
    try {
      for (;;) {
        try { return await call<T>(method, params); } catch (reason) {
          if (reason instanceof LocalError && reason.code === 'auth_refused') throw cancelled();
          if (!(reason instanceof LocalError) || reason.code !== 'auth_required') throw reason;
          if (over.current) throw cancelled();
          if (Date.now() > until) throw reason;
          setAsking(what); await new Promise<void>((resolve) => { const timer = window.setTimeout(resolve, AGAIN); wake.current = () => { window.clearTimeout(timer); resolve(); }; });
          if (over.current) throw cancelled();
        }
      }
    } finally { setAsking(null); }
  }, []);
  return { asking, confirmed, stop: () => { over.current = true; void call('confirm.stop').catch(() => undefined); wake.current(); } };
}

/** Over the foot of the tab that asks: what is waited for, and the way to the app that has it. */
export function Asking({ what, onStop }: { what: string; onStop: () => void }) {
  const { t } = useWords();
  return <div className="asking" role="alertdialog" aria-label={t('yes.title')}><span className="asking-bell"><Sign name="bell" size={1.6} /></span><p><strong>{what}</strong><span>{t('yes.touch')}</span></p>
    <p className="actions"><a className="button is-lit" href={approvalIntent()}>{t('yes.confirm')}</a><button type="button" className="button" onClick={onStop}>{t('cancel')}</button></p></div>;
}
