/**
 * The picture of the first page: one for the black ground and the coloured,
 * and one for the white. Only the one that is seen is loaded, and the page's
 * first script asks for it before the page is there. Each is there in three
 * widths, and in the two older files for a browser that cannot open the new.
 */
import { asset } from '../metadata';

export const PICTURES = { art: 'dark colored', white: 'light' } as const;
export type Picture = keyof typeof PICTURES;
const WIDE = { avif: [1536, 2048, 3072], webp: [1536, 3072] } as const;
/** How wide it stands on the page: on a phone its middle fills it, and where the page is held upright it is larger than that. */
export const SIZES = '(max-width: 699px) 217vw, (max-aspect-ratio: 10/9) 134vw, 107vw';
export const files = (name: Picture, kind: keyof typeof WIDE) => WIDE[kind].map((wide) => `${asset(`hero-${name}-${wide}.${kind}`)} ${wide}w`).join(', ');
