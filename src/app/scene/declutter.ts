export interface Box { id: number; x: number; y: number; w: number; h: number; priority: number; near: number; shown: boolean }
// A label already on screen keeps its place unless something clearly more important needs it, so labels do not flicker.
const KEEP = 4;
/** Which labels to show so that none overlap. x, y is the top left corner, in pixels. */
export function declutter(boxes: Box[], width: number, height: number): Set<number> {
  const score = (b: Box) => b.priority + (b.shown ? KEEP : 0);
  const order = boxes.filter(b => b.x + b.w > 0 && b.x < width && b.y + b.h > 0 && b.y < height).sort((a, b) => score(b) - score(a) || a.near - b.near || a.id - b.id);
  const kept: Box[] = [];
  for (const b of order) if (kept.every(k => b.x >= k.x + k.w || k.x >= b.x + b.w || b.y >= k.y + k.h || k.y >= b.y + b.h)) kept.push(b);
  return new Set(kept.map(b => b.id));
}
