import type { ElkNode } from 'elkjs/lib/elk-api';
import { rollUp } from '../core/query';
import type { C4Element, Workspace } from '../core/types';

export interface Placed { x: number; z: number; depth: number; w: number; d: number; h: number }
export interface Plate { parentId: string; x: number; z: number; w: number; d: number; depth: number }
export interface SceneLayout { nodes: Map<string, Placed>; plates: Plate[]; depthCount: number; levels: number[] }
export interface Engine { layout(g: ElkNode): Promise<ElkNode> }

export function sizeOf(e: C4Element) {
  if (e.kind === 'person') return { w: 1.8, d: 1.8, h: 2.4 };
  if (e.kind === 'system') return { w: 5, d: 3, h: 1.2 };
  if (e.kind === 'container') return { w: 4, d: 2.6, h: 1 };
  return { w: 3.2, d: 2, h: 0.8 };
}
const PAD = 3;
// Every element gets a cell wide enough for its label.
const CELL_W = 6.6, CELL_D = 5;

/** Each family of siblings is laid out alone, then stacked beneath its parent. */
export async function layoutWorkspace(ws: Workspace, elk: Engine): Promise<SceneLayout> {
  const nodes = new Map<string, Placed>(), plates: Plate[] = [];
  const groups = await Promise.all([...ws.children].map(async ([parent, ids]) => {
    const inside = new Set(ids);
    // Relationships between descendants also pull siblings together.
    const sib = rollUp(ws, inside);
    const linked = new Set(sib.flatMap(e => [e.from, e.to]));
    const g = await elk.layout({
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered', 'elk.direction': 'DOWN', 'elk.spacing.nodeNode': '0.6', 'elk.layered.spacing.nodeNodeBetweenLayers': '2',
        'elk.spacing.componentComponent': '1', 'elk.aspectRatio': '1.6', 'elk.padding': `[top=${PAD},left=${PAD},bottom=${PAD},right=${PAD}]`,
        'elk.layered.layering.strategy': 'COFFMAN_GRAHAM', 'elk.layered.layering.coffmanGraham.layerBound': String(Math.max(4, Math.ceil(Math.sqrt(ids.length * 1.4)))),
        'elk.spacing.edgeNode': '0.1', 'elk.spacing.edgeEdge': '0.1', 'elk.layered.spacing.edgeNodeBetweenLayers': '0.1', 'elk.layered.spacing.edgeEdgeBetweenLayers': '0.05',
        'elk.randomSeed': '1',
      },
      children: ids.filter(i => linked.has(i)).concat(ids.filter(i => !linked.has(i))).map(id => ({ id, width: CELL_W, height: CELL_D })),
      edges: sib.map(e => ({ id: e.id, sources: [e.from], targets: [e.to] })),
    });
    // ELK picks the rows and their order; pack each row tightly so nothing drifts far away.
    const rows = new Map<number, ElkNode[]>();
    for (const c of g.children ?? []) { const y = Math.round(c.y ?? 0); rows.set(y, [...(rows.get(y) ?? []), c]); }
    const packed: ElkNode[][] = [];
    for (const [, row] of [...rows].sort((a, b) => a[0] - b[0])) {
      row.sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || a.id.localeCompare(b.id));
      const last = packed[packed.length - 1];
      if (last && last.length + row.length <= 4) last.push(...row); else packed.push(row);
    }
    const widest = Math.max(...packed.map(x => x.length)), w = widest * CELL_W + 2 * PAD, d = packed.length * CELL_D + 2 * PAD;
    packed.forEach((row, i) => row.forEach((c, j) => { c.x = (w - row.length * CELL_W) / 2 + j * CELL_W; c.y = PAD + i * CELL_D; }));
    return { parent, g, w, d };
  }));
  const byParent = new Map(groups.map(g => [g.parent, g]));
  let frontier = [{ parent: '', x: 0, z: 0 }], depth = 0;
  while (frontier.length) {
    const next: { parent: string; x: number; z: number }[] = [];
    const list = frontier.filter(f => byParent.has(f.parent)).sort((a, b) => a.z - b.z || a.x - b.x || a.parent.localeCompare(b.parent));
    // Shelf-pack this depth's plates around the middle.
    const area = list.reduce((s, f) => { const g = byParent.get(f.parent)!; return s + (g.w + 4) * (g.d + 4); }, 0);
    const limit = Math.sqrt(area) * 1.7, rows: (typeof list)[] = [[]];
    let width = 0;
    for (const f of list) {
      const w = byParent.get(f.parent)!.w + 4;
      if (width && width + w > limit) { rows.push([]); width = 0; }
      rows[rows.length - 1]!.push(f); width += w;
    }
    const rowD = rows.map(r => Math.max(0, ...r.map(f => byParent.get(f.parent)!.d + 4)));
    let z = -rowD.reduce((a, b) => a + b, 0) / 2;
    rows.forEach((row, ri) => {
      row.sort((a, b) => a.x - b.x || a.parent.localeCompare(b.parent));
      let x = -row.reduce((s, f) => s + byParent.get(f.parent)!.w + 4, 0) / 2;
      for (const f of row) {
        const g = byParent.get(f.parent)!, cx = x + (g.w + 4) / 2, cz = z + rowD[ri]! / 2;
        if (f.parent) plates.push({ parentId: f.parent, x: cx, z: cz, w: g.w, d: g.d, depth });
        for (const c of g.g.children ?? []) {
          const px = cx - g.w / 2 + (c.x ?? 0) + CELL_W / 2, pz = cz - g.d / 2 + (c.y ?? 0) + CELL_D / 2;
          nodes.set(c.id, { x: px, z: pz, depth, ...sizeOf(ws.elements.get(c.id)!) });
          if (ws.children.has(c.id)) next.push({ parent: c.id, x: px, z: pz });
        }
        x += g.w + 4;
      }
      z += rowD[ri]!;
    });
    frontier = next; depth++;
  }
  // Deeper levels hang far enough down that the one above does not cover them.
  const levels = [0];
  for (let k = 1; k < depth; k++) {
    const ps = plates.filter(p => p.depth === k);
    const span = Math.max(...ps.map(p => p.z + p.d / 2)) - Math.min(...ps.map(p => p.z - p.d / 2));
    levels.push(levels[k - 1]! - Math.max(14, span * 0.5));
  }
  return { nodes, plates, depthCount: depth, levels };
}
