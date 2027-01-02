/** A sentence of the first page: one or two lines, and one word of it in the colour. It is text, and stays so wherever its letters are painted one by one. */
import { Fragment } from 'react';

export const linesOf = (text: string) => text.split('\n').map((line) => line.split('*'));
export const plain = (text: string) => text.replaceAll('*', '').replaceAll('\n', '. ');
export function Said({ name, text, className = '' }: { name: string; text: string; className?: string }) {
  return <p className={`said ${className}`} data-said={name} data-hole="">{linesOf(text).map((parts, i) => <span key={i} className="said-line">{parts.map((part, k) => (k % 2 ? <em key={k}>{part}</em> : <Fragment key={k}>{part}</Fragment>))}{i + 1 < text.split('\n').length && <span className="sr-only">. </span>}</span>)}</p>;
}
