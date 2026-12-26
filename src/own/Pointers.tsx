/** The page's own pointer. It takes the colours of the ground it is on. */
import { useEffect } from 'react';
import { useLook } from '../look/look.ts';
import { colourOf } from './colour.ts';
import { cursor } from './pointer.ts';

export function Pointers() {
  const { ground, ink, hue } = useLook();
  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches) return; const root = document.documentElement; const solve = (name: string) => { const [r, g, b] = colourOf(name).match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`; };
    const [body, rim, press, write, under] = ['pointer', 'pointer-line', 'press-2', 'ink', 'ground'].map(solve);
    root.style.setProperty('--cursor-point', cursor('point', body, rim, press, 'default')); root.style.setProperty('--cursor-press', cursor('press', body, rim, press, 'pointer')); root.style.setProperty('--cursor-text', cursor('text', write, under, press, 'text'));
    return () => { for (const kind of ['point', 'press', 'text']) root.style.removeProperty(`--cursor-${kind}`); };
  }, [ground, ink, hue]);
  return null;
}
