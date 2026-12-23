/**
 * The sparkle on the seam of a post. Each touch fills a quarter of it, from
 * above round to the left, and the fifth empties it again: the note beside it
 * in the design file. What the others think is written beside it, out of five.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { call } from './local';
import icons from '../components/icons.json';
import type { Marks, Post } from './types';
import { useWords } from './words';

const QUARTERS = ['20,20 -4,-4 44,-4', '20,20 44,-4 44,44', '20,20 44,44 -4,44', '20,20 -4,44 -4,-4'];
/** A post's marks on the design's scale: a full sparkle is five. */
export const average = (marks: Marks, language: string) => new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format((marks.sum / Math.max(1, marks.count)) * 1.25);

/** The sparkle itself, `part` of its four quarters full. */
export function Quarters({ part, className = '' }: { part: number; className?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  return <svg className={`quarters ${className}`} viewBox="0 0 40 40" aria-hidden="true">
    <defs>{QUARTERS.map((points, i) => <clipPath key={points} id={`${id}-${i}`}><polygon points={points} /></clipPath>)}</defs>
    <path className="quarters-ground" d={icons.sparkle.body} />
    {QUARTERS.map((points, i) => <g key={points} clipPath={`url(#${id}-${i})`}><path className={`quarter${i < part ? ' is-full' : ''}`} d={icons.sparkle.body} /></g>)}
    <path className="quarters-line" fillRule="evenodd" d={icons.sparkle.line} />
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
  return <button type="button" className={`seam is-${step}`} aria-label={t('spark.give', { step })} title={t('spark.title')} onClick={touch}><Quarters part={step} /></button>;
}
