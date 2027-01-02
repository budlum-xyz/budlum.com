/** Whether the mouse has come near to something, or the keys have: then it says its name. A finger does not come near, it is there. */
import { useEffect, useState, type RefObject } from 'react';

/** So many cubes before it is reached. */
const NEAR = 0.9;
export function useNear(place: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const one = place.current; if (!one || !window.matchMedia('(any-hover: hover)').matches) return; let key = false; let mouse = false; const say = () => setNear(key || mouse);
    const move = (event: PointerEvent) => { if (event.pointerType === 'touch') return; const box = one.getBoundingClientRect(); const far = (box.width / 2) * NEAR * (mouse ? 1.5 : 1); const next = event.clientX > box.left - far && event.clientX < box.right + far && event.clientY > box.top - far && event.clientY < box.bottom + far; if (next !== mouse) { mouse = next; say(); } };
    const out = (event: PointerEvent) => { if (!event.relatedTarget && mouse) { mouse = false; say(); } }; const comes = () => { key = one.matches(':focus-visible'); say(); }; const goes = () => { key = false; say(); };
    window.addEventListener('pointermove', move, { passive: true }); window.addEventListener('pointerout', out, { passive: true }); one.addEventListener('focus', comes); one.addEventListener('blur', goes);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerout', out); one.removeEventListener('focus', comes); one.removeEventListener('blur', goes); };
  }, [place]);
  return near;
}
