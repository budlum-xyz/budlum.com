/**
 * The flower beside the header's boxes: the four petals of one cell of the
 * grid, traced from the tile itself. It rests as a plus, the way the design
 * has it, and stands as the X of the cells while the menu is open.
 */
export const PETAL = 'M3 3A24.8 24.8 0 0 1 26.8 26.8A24.8 24.8 0 0 1 3 3Z';

export function Flower() {
  return <svg className="flower" viewBox="0 0 60 60" fill="none" aria-hidden="true">
    <g>{[0, 90, 180, 270].map((turn) => <path key={turn} d={PETAL} transform={`rotate(${turn} 30 30)`} />)}<path className="flower-heart" d="M26.6 26.6H33.4V33.4H26.6Z" /></g>
  </svg>;
}
