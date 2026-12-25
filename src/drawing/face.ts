/** Somebody in a cell: their flower from near by when they are here, its bud on its stem when they are away. The paper is forty-eight. */
import { flower, head } from './flower.ts';
import { kindOf, petals } from './island.ts';
import { Eye, type Face } from './solid.ts';

const NEAR = new Eye({ yaw: 0, pitch: 18, zoom: 1.36, x: 24, y: 24.6 }); const BUD = new Eye({ yaw: 0, pitch: 16, zoom: 1.25, x: 24.8, y: 41 });
const made = new Map<string, Face[]>();
export function faceOf(id: string, here: boolean): Face[] {
  const { kind, colour, turn } = kindOf(id); const key = `${kind} ${colour} ${turn % 45} ${here}`; const known = made.get(key); if (known) return known;
  // On its dark cell a flower keeps the light it has on white.
  const look = petals('light', colour);
  const faces = here ? head(NEAR, 'flower', [0, 0, 0], { side: -18, nod: 58, turn, size: 1 }, { kind, open: 1, ...look }).map((face) => (face.line ? { ...face, line: { ...face.line, width: face.line.width * 1.5 } } : face))
    : flower(BUD, 'bud', { root: [-0.7, 0, 0], head: [1.8, 12.7, -4.6], side: 14, nod: 14, size: 1.2, turn: 10 }, { kind, open: 0, ...look });
  made.set(key, faces); return faces;
}
