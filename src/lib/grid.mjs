export const GRID_COLUMNS = 64;

export function gridGeometry(width, compact = false) {
  if (!Number.isFinite(width) || width <= 0) return { cellSize: 0, offsetX: 0, offsetY: 0 };
  return {
    cellSize: width * (compact ? 1.9 : 1) / GRID_COLUMNS,
    offsetX: compact ? -width * 0.45 : 0,
    offsetY: 0,
  };
}

export function gridCellAt(x, y, bounds, geometry) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(geometry.cellSize) || geometry.cellSize <= 0) return null;
  if (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height) return null;
  const column = Math.floor((x - geometry.offsetX) / geometry.cellSize);
  const row = Math.floor((y - geometry.offsetY) / geometry.cellSize);
  return {
    column, row,
    x: geometry.offsetX + column * geometry.cellSize,
    y: geometry.offsetY + row * geometry.cellSize,
    size: geometry.cellSize,
  };
}
