import { useEffect, useRef } from 'react';
import { gridCellAt, gridGeometry } from '../lib/grid.mjs';

/** A repeated image and one movable tile, not a DOM node for every grid cell. */
export function InteractiveGrid() {
  const gridRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const grid = gridRef.current;
    const hover = hoverRef.current;
    if (!grid || !hover) return;
    const compact = window.matchMedia('(max-width: 600px)');
    let pointer: { x: number; y: number } | null = null;
    let bounds = grid.getBoundingClientRect();
    let geometry = gridGeometry(bounds.width, compact.matches);
    let dirty = true;
    let frame = 0;
    let activeCell = '';

    const hide = () => {
      if (!activeCell && hover.dataset.active !== 'true') return;
      activeCell = '';
      hover.dataset.active = 'false';
      delete hover.dataset.cell;
    };
    const measure = () => {
      bounds = grid.getBoundingClientRect();
      geometry = gridGeometry(bounds.width, compact.matches);
      grid.style.setProperty('--grid-cell', `${geometry.cellSize}px`);
      grid.style.setProperty('--grid-origin-x', `${geometry.offsetX}px`);
      dirty = false;
    };
    const update = () => {
      frame = 0;
      if (dirty) measure();
      if (!pointer) { hide(); return; }
      const cell = gridCellAt(pointer.x - bounds.left, pointer.y - bounds.top, bounds, geometry);
      if (!cell) { hide(); return; }
      const key = `${cell.column}:${cell.row}`;
      if (key === activeCell) return;
      activeCell = key;
      hover.style.transform = `translate3d(${cell.x}px, ${cell.y}px, 0)`;
      hover.dataset.cell = key;
      hover.dataset.active = 'true';
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    const invalidate = () => { dirty = true; activeCell = ''; schedule(); };
    const reset = () => { pointer = null; hide(); };
    const onMove = (event: PointerEvent) => {
      // What stands on the grid covers its cells; only the grid itself lights up.
      if (event.pointerType === 'touch' || (event.target instanceof Element && event.target.closest('.cell-box, .cell-panel'))) { reset(); return; }
      pointer = { x: event.clientX, y: event.clientY };
      schedule();
    };
    const onDown = (event: PointerEvent) => { if (event.pointerType === 'touch') reset(); };
    const onOut = (event: PointerEvent) => { if (!event.relatedTarget) reset(); };
    const onVisibility = () => { if (document.hidden) reset(); };
    const observer = new ResizeObserver(invalidate);
    observer.observe(grid);
    measure();

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerout', onOut, { passive: true });
    window.addEventListener('scroll', invalidate, { passive: true, capture: true });
    window.addEventListener('resize', invalidate, { passive: true });
    window.addEventListener('blur', reset);
    compact.addEventListener('change', invalidate);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerout', onOut);
      window.removeEventListener('scroll', invalidate, true);
      window.removeEventListener('resize', invalidate);
      window.removeEventListener('blur', reset);
      compact.removeEventListener('change', invalidate);
      document.removeEventListener('visibilitychange', onVisibility);
      reset();
    };
  }, []);

  return <div className="interactive-grid" ref={gridRef} aria-hidden="true" data-testid="background-grid">
    <div className="grid-highlight" ref={hoverRef} data-active="false" />
  </div>;
}
