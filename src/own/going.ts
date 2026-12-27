/** Whether something is there, and for how long after it went it is still seen going. */
import { useEffect, useState } from 'react';
import { calm } from './paint.ts';

export function useGoing(on: boolean, long: number): 'here' | 'goes' | null {
  const [there, setThere] = useState(on);
  useEffect(() => { if (on) { setThere(true); return; } const timer = window.setTimeout(() => setThere(false), calm() ? 0 : long); return () => window.clearTimeout(timer); }, [on, long]);
  return on ? 'here' : there ? 'goes' : null;
}
