/** One thing is done with a touch, and another with a touch that stays: a face leads to whoever it is, and held it is seen large. */
import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const LONG = 420; const STILL = 9;
/** A link is held to be opened elsewhere or copied: that is the browser's own. */
const linked = (event: { target: EventTarget }) => event.target instanceof Element && event.target.closest('a[href]') !== null;
/** What a hand does before it lets go, and whether the click that follows is the end of a hold. */
function useHold(held: (() => void) | undefined) {
  const state = useRef({ timer: 0, x: 0, y: 0, done: false, finger: false }); const stop = () => { window.clearTimeout(state.current.timer); state.current.timer = 0; };
  // What is no longer there is not held either.
  useEffect(() => stop, []); const holds = () => { stop(); state.current.done = true; if (state.current.finger) window.getSelection()?.removeAllRanges(); navigator.vibrate?.(8); held?.(); };
  return {
    // The press that held it is no touch besides. A key is one, whatever a hand did before.
    over: (event: MouseEvent) => { const now = state.current; const over = now.done && event.detail > 0; now.done = false; return over; },
    hand: {
      onPointerDown: (event: PointerEvent) => { const now = state.current; stop(); now.done = false; now.finger = event.pointerType !== 'mouse'; if (event.button !== 0 || !held || linked(event)) return; now.x = event.clientX; now.y = event.clientY; now.timer = window.setTimeout(holds, LONG); },
      onPointerMove: (event: PointerEvent) => { const now = state.current; if (now.timer && Math.hypot(event.clientX - now.x, event.clientY - now.y) > STILL) stop(); }, onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
      // The system would open its own list of things to do with it: for a finger that is the same hold, and the other button of a mouse asks for the same. What was marked with one can still be copied.
      onContextMenu: (event: MouseEvent) => { const now = state.current; if (!held || linked(event) || (!now.finger && !now.done && window.getSelection()?.isCollapsed === false)) return; event.preventDefault(); if (!now.done) holds(); },
    },
  };
}
export function useHeld(press: (() => void) | undefined, held: (() => void) | undefined) { const { over, hand } = useHold(held); return { ...hand, onClick: (event: MouseEvent) => { if (!over(event)) press?.(); } }; }
/** The same around something that has places of its own to touch: a picture that opens, a file that is fetched. While it is held none of them is. */
export function useHeldAround(held: (() => void) | undefined) { const { over, hand } = useHold(held); return { ...hand, onClickCapture: (event: MouseEvent) => { if (!over(event)) return; event.preventDefault(); event.stopPropagation(); } }; }
