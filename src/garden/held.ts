/** One thing is done with a touch, and another with a touch that stays: a face leads to whoever it is, and held it is seen large. */
import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const LONG = 420; const STILL = 9;
export function useHeld(press: (() => void) | undefined, held: (() => void) | undefined) {
  const state = useRef({ timer: 0, x: 0, y: 0, done: false }); const stop = () => { window.clearTimeout(state.current.timer); state.current.timer = 0; };
  // What is no longer there is not held either.
  useEffect(() => stop, []);
  return {
    onPointerDown: (event: PointerEvent) => { if (event.button !== 0 || !held) return; const now = state.current; stop(); now.done = false; now.x = event.clientX; now.y = event.clientY; now.timer = window.setTimeout(() => { now.done = true; navigator.vibrate?.(8); held(); }, LONG); },
    onPointerMove: (event: PointerEvent) => { const now = state.current; if (now.timer && Math.hypot(event.clientX - now.x, event.clientY - now.y) > STILL) stop(); }, onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    // The system would open its own list of things to do with a picture.
    onContextMenu: (event: { preventDefault: () => void }) => { if (held) event.preventDefault(); },
    // The press that held it is no touch besides. A key is one, whatever a hand did before.
    onClick: (event: MouseEvent) => { const now = state.current; const held_ = now.done && event.detail > 0; now.done = false; if (!held_) press?.(); },
  };
}
