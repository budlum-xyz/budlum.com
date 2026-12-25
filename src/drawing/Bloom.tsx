import { memo } from 'react';
import { faceOf } from './face.ts';
import { Faces, useName } from './drawn.tsx';

/** Somebody's own flower, in its cell: the cell is lit while they are here. */
export const Bloom = memo(function Bloom({ id, here, className = '' }: { id: string; here: boolean; className?: string }) {
  const name = useName();
  return <svg className={`bloom ${className}`} viewBox="0 0 48 48" aria-hidden="true"><Faces faces={faceOf(id, here)} id={name} /></svg>;
});
