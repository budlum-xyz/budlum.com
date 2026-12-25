/**
 * The sparkle on the seam of a post. Each touch fills a quarter of it, from
 * above on the right round, and the fifth empties it again. What the others
 * think is written beside it, out of five.
 */
import { useEffect, useRef, useState } from 'react';
import { useName } from '../own/Sign';
import { SPARK_PATH } from '../own/signs';
import { WRITTEN, type Language } from './l10n';
import { call } from './local';
import type { Marks, Post } from './types';
import { useWords } from './words';

const QUARTERS = [[50, 0], [50, 50], [0, 50], [0, 0]] as const;
/** A post's marks as they are shown: a full sparkle is five. */
export const average = (marks: Marks, language: string) => new Intl.NumberFormat(WRITTEN[language as Language], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format((marks.sum / Math.max(1, marks.count)) * 1.25);

/** The sparkle itself, `part` of its four quarters full. */
export function Quarters({ part, className = '' }: { part: number; className?: string }) {
  const id = useName();
  return <svg className={`quarters ${className}`} viewBox="-4 -4 108 108" aria-hidden="true">
    <defs>{QUARTERS.map(([x, y], i) => <clipPath key={i} id={`${id}-${i}`}><rect x={x} y={y} width="50" height="50" /></clipPath>)}</defs>
    <path className="quarters-line" d={SPARK_PATH} /><path className="quarters-ground" d={SPARK_PATH} />
    {QUARTERS.map((_, i) => <g key={i} clipPath={`url(#${id}-${i})`}><path className={`quarter${i < part ? ' is-full' : ''}`} d={SPARK_PATH} /></g>)}
  </svg>;
}

export function Sparkle({ post }: { post: Pick<Post, 'id' | 'marks'> }) {
  const { t } = useWords(); const [step, setStep] = useState(post.marks.mine); const wait = useRef(0); const said = useRef(post.marks.mine);
  // What the garden says counts, unless this user is just now touching it.
  useEffect(() => { if (!wait.current) { said.current = post.marks.mine; setStep(post.marks.mine); } }, [post.marks.mine]);
  const touch = () => {
    const next = (step + 1) % 5; setStep(next); window.clearTimeout(wait.current);
    wait.current = window.setTimeout(() => { wait.current = 0; if (next === said.current) return; const before = said.current; said.current = next; void call('mark', { post: post.id, step: next }).catch(() => { said.current = before; setStep(before); }); }, 450);
  };
  return <button type="button" className="seam" aria-label={t('spark.give', { step })} title={t('spark.title')} onClick={touch}><Quarters part={step} /></button>;
}
