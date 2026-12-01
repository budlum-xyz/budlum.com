export const GRID_COLUMNS: number;
export type GridGeometry = { cellSize: number; offsetX: number; offsetY: number };
export type GridCell = { column: number; row: number; x: number; y: number; size: number };
export function gridGeometry(width: number, compact?: boolean): GridGeometry;
export function gridCellAt(x: number, y: number, bounds: { width: number; height: number }, geometry: GridGeometry): GridCell | null;
