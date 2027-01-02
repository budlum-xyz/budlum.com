/**
 * What one of the documents says: a sentence, the little one has to know, and
 * the way to the whole of it. It is in the page from the beginning, so that it
 * can be read without a script and be found by whoever looks for it. The one
 * that is opened is written: its sentence letter by letter and the rest word
 * by word, each in its own place from the start, so that nothing moves while
 * somebody reads.
 */
import { Fragment, memo, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { useSite } from '../lib/site';
import { bare, partsOf, type Part, type Told } from '../lib/told';
import { site } from '../metadata';
import './docs.css';

const late = (i: number) => ({ '--i': i }) as CSSProperties;
/** Something that comes one after the other, and how many there were before it. */
type Count = { n: number };
/** The words of a piece, each with the space behind it. */
const words = (text: string, count: Count) => text.split(/(?<=\s)/).map((word, i) => <span key={i} className="told-word" style={late(count.n++)}>{word}</span>);

type Props = { id: string; /** What is said of it. */ told: Told; on: boolean; /** What a heading says stands beside its documents, and not in the middle of the page. */ aside: boolean; /** Where the whole of it is. */ whole: string | undefined; /** Leads to another one of the map. */ way: (id: string) => (event: MouseEvent) => void };
export const DocsTold = memo(function DocsTold({ id, told: { say, text, rows }, on, aside, whole, way }: Props) {
  const { t } = useSite(); const count: Count = { n: 0 }; const letters: Count = { n: 0 };
  const written = (part: string): ReactNode => (on ? [...part].map((letter, i) => <span key={i} className="told-letter" style={late(letters.n++)}>{letter}</span>) : part); const spoken = (part: string): ReactNode => (on ? words(part, count) : part);
  const piece = ({ text: part, code, to }: Part, i: number) => (code ? <code key={i}>{spoken(part)}</code> : !to ? <Fragment key={i}>{spoken(part)}</Fragment> : to.startsWith('#') ? <a key={i} href={to} onClick={way(to.slice(1))}>{spoken(part)}</a> : <a key={i} href={`${site.protocolRepository}${to}`} target="_blank" rel="noopener noreferrer">{spoken(part)}</a>);
  const sentence = say.split('\n').map((line, i) => <span key={i} className="told-line">{line.split('*').map((part, k) => (k % 2 ? <em key={k}>{written(part)}</em> : <Fragment key={k}>{written(part)}</Fragment>))}</span>);
  return <div id={id} className={`told${aside ? ' is-aside' : ''}${on ? ' is-on' : ''}`}>
    <h2 className="told-say">{on ? <><span className="sr-only">{bare(say)}</span><span aria-hidden="true">{sentence}</span></> : sentence}</h2>
    {text.map((one, i) => <p key={i}>{partsOf(one).map(piece)}</p>)}
    {rows && <dl className="told-rows">{rows.map(([what, much]) => <div key={what}><dt>{spoken(what)}</dt><dd>{spoken(much)}</dd></div>)}</dl>}
    {whole && <p className="told-whole" style={late(count.n + 6)}><a href={whole} target="_blank" rel="noopener noreferrer">{t('docs.more')}</a></p>}
  </div>;
});
