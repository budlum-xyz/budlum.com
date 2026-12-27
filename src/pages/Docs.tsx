import { useCallback } from 'react';
import { DocsMap } from '../components/DocsMap';
import { Header, useMenu } from '../components/Header';
import type { Cells } from '../own/cells';
import type { Hole } from '../own/ground';
import { Ground } from '../own/Ground';
import { Pointers } from '../own/Pointers';
import { Light } from '../own/Sign';

/** Cubes that are missing only for the pattern: at the left edge of the map, at its right one and under it, and at both edges of the page. The rows are those of a page of thirty-six. */
const LEFT: readonly Hole[] = [[-2, 3, 2, 4], [-3, 4, 1, 2], [-2, 22, 2, 3]]; const RIGHT: readonly Hole[] = [[0, 4, 2, 3], [2, 5, 1, 1], [0, 19, 3, 5], [3, 20, 1, 2]];
const EDGES: readonly Hole[] = [[0, 7, 3, 9], [3, 9, 2, 4], [-3, 11, 3, 9], [-5, 13, 2, 4]]; const PHONE: readonly Hole[] = [[0, 6, 1, 4], [17, 14, 1, 5], [0, 21, 1, 3]];
function beside({ columns, rows, phone }: Cells): Hole[] {
  const [top, high] = phone ? [6, rows - 7] : [5, rows - 7]; const down = ([c, r, w, h]: Hole, by = 0): Hole => [c + by, top + Math.round((r * high) / (phone ? 32 : 29)), w, h]; const inside = (all: Hole[]) => all.filter(([, r, , h]) => r + h <= top + high);
  if (phone) return [...inside(PHONE.map((one) => down(one))), [4, rows - 1, 6, 1]];
  if (columns < 60) return []; const left = columns / 2 - 23;
  return [...inside([...LEFT.map((one) => down(one, left)), ...RIGHT.map((one) => down(one, left + 46)), ...EDGES.map((one) => down(one, one[0] < 0 ? columns : 0))]), [left + 11, rows - 2, 9, 1], [left + 14, rows - 1, 4, 1]];
}

export function Docs() {
  const open = useMenu(); const bare = useCallback((size: Cells) => beside(size), []);
  return <div className={`page is-docs${open ? ' has-menu' : ''}`}><Ground long bare={bare} stepped={false} /><Pointers /><Light /><Header here="docs" /><main id="main-content" tabIndex={-1}><DocsMap /></main></div>;
}
