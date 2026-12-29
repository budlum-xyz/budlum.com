/**
 * The picture of the first page: one for the black ground, and one for the
 * white and the coloured. Only the one that is seen is loaded, and the page's
 * first script asks for it before the page is there. Each is there in three
 * widths, and in the two older files for a browser that cannot open the new.
 */
import { asset } from '../metadata';

export const PICTURES = { art: 'dark', white: 'light colored' } as const;
export type Picture = keyof typeof PICTURES;
const WIDE = { avif: [1536, 2048, 3072], webp: [1536, 3072] } as const;
/** How wide it stands on the page: on a phone its middle fills it. */
export const SIZES = '(max-width: 699px) 217vw, 107vw';
export const files = (name: Picture, kind: keyof typeof WIDE) => WIDE[kind].map((wide) => `${asset(`hero-${name}-${wide}.${kind}`)} ${wide}w`).join(', ');
