/**
 * What only this user may do is confirmed in the app: it sends a
 * notification, a touch on it leads to Android's own window, and there it is
 * confirmed, whatever was on the screen. The page waits beside it, and is a
 * way there too: it is on the same phone.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bloom } from '../own/Sign.tsx';
import { approvalIntent, call, LocalError } from './local';
import { useEvents } from './session';
import { Press, useHere } from './Tab';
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

/** The page waits, and can stop waiting. On the phone itself the app is one touch away. */
export function Asks({ onStop }: { onStop: () => void }) {
  const { t } = useWords(); const { plan } = useHere();
  return <p className="pay-state is-asks" role="status"><Bloom on={false} size={28} /><span>{t('yes.touch')}</span>{plan.phone && <a className="link" href={approvalIntent()}>{t('yes.confirm')}</a>}<Press sign="cross" label={t('cancel')} size={18} onClick={onStop} /></p>;
}
