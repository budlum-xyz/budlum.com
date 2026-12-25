/** The page's own pointer. It takes the colours of the page. */
import { useEffect } from 'react';
import { useLook, writeLook } from '../look/look';
import { cursor } from '../own/pointer';

export function Pointers() {
  const look = useLook(); const word = writeLook(look);
  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const root = document.documentElement; const probe = document.createElement('span'); document.body.append(probe); const solve = (name: string) => { probe.style.color = `var(${name})`; const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`; };
    const [ink, rim, main] = [solve('--ink'), solve('--ground'), solve('--lit')]; probe.remove(); const all = [['point', 'default'], ['press', 'pointer'], ['text', 'text']] as const;
    for (const [kind, other] of all) root.style.setProperty(`--cursor-${kind}`, cursor(kind, ink, rim, main, other));
    return () => { for (const [kind] of all) root.style.removeProperty(`--cursor-${kind}`); };
  }, [word]);
  return null;
}
