export interface VirtualRangeInput {
  count: number;
  itemHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}

export function getVirtualRange({
  count,
  itemHeight,
  scrollTop,
  viewportHeight,
  overscan = 2,
}: VirtualRangeInput): { start: number; end: number } {
  if (count <= 0 || itemHeight <= 0) return { start: 0, end: 0 };
  const start = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const visible = Math.ceil(viewportHeight / itemHeight) + overscan * 2;
  return { start, end: Math.min(count, start + Math.max(visible, 1)) };
}
