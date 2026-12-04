import type { Relationship, Workspace } from './types';

export function ancestors(ws: Workspace, id: string): string[] {
  const out: string[] = [];
  for (let p = ws.elements.get(id)?.parentId; p; p = ws.elements.get(p)?.parentId) out.push(p);
  return out;
}
export function descendants(ws: Workspace, id: string): Set<string> {
  const out = new Set<string>(), todo = [id];
  while (todo.length) for (const c of ws.children.get(todo.pop()!) ?? []) { out.add(c); todo.push(c); }
  return out;
}
/** Nearest ancestor (or self) that can be seen. */
export function visibleRep(ws: Workspace, id: string, visible: Set<string>): string | undefined {
  return [id, ...ancestors(ws, id)].find(x => visible.has(x));
}
export interface Edge { id: string; from: string; to: string; rels: Relationship[]; bidirectional: boolean }
/** Roll relationships up to what can be seen; one edge per direction. */
export function rollUp(ws: Workspace, visible: Set<string>): Edge[] {
  const out = new Map<string, Edge>();
  for (const r of ws.relationships) {
    const from = visibleRep(ws, r.from, visible), to = visibleRep(ws, r.to, visible);
    if (!from || !to || from === to || ((from !== r.from || to !== r.to) && (ancestors(ws, from).includes(to) || ancestors(ws, to).includes(from)))) continue;
    const id = `${from}>${to}`, e = out.get(id);
    if (e) { e.rels.push(r); e.bidirectional ||= r.bidirectional; } else out.set(id, { id, from, to, rels: [r], bidirectional: r.bidirectional });
  }
  return [...out.values()];
}
type Step = [next: string, rel: Relationship];
function steps(ws: Workspace, dir: 'down' | 'up'): Map<string, Step[]> {
  const m = new Map<string, Step[]>(), add = (a: string, b: string, r: Relationship) => m.set(a, [...(m.get(a) ?? []), [b, r]]);
  for (const r of ws.relationships) {
    if (dir === 'down' || r.bidirectional) add(r.from, r.to, r);
    if (dir === 'up' || r.bidirectional) add(r.to, r.from, r);
  }
  return m;
}
export interface Trace { nodes: Set<string>; rels: Set<string> }
/** Everything reachable. The selected element's own insides count as part of it. */
export function trace(ws: Workspace, id: string, dir: 'down' | 'up'): Trace {
  const adj = steps(ws, dir), start = [id, ...descendants(ws, id)], seen = new Set(start), nodes = new Set([id]), rels = new Set<string>(), todo = [...start];
  while (todo.length) for (const [n, r] of adj.get(todo.shift()!) ?? []) {
    rels.add(r.id); nodes.add(r.from); nodes.add(r.to);
    if (!seen.has(n)) { seen.add(n); todo.push(n); }
  }
  return { nodes, rels };
}
export function path(ws: Workspace, a: string, b: string): Trace | null {
  const adj = steps(ws, 'down'), goal = new Set([b, ...descendants(ws, b)]), start = [a, ...descendants(ws, a)];
  const prev = new Map<string, Step | null>(start.map(s => [s, null])), todo = [...start];
  while (todo.length) {
    const c = todo.shift()!;
    if (goal.has(c)) {
      const nodes = new Set<string>([a, b, c]), rels = new Set<string>();
      for (let s = prev.get(c); s; s = prev.get(s[0])) { nodes.add(s[0]); rels.add(s[1].id); }
      return { nodes, rels };
    }
    for (const [n, r] of adj.get(c) ?? []) if (!prev.has(n)) { prev.set(n, [c, r]); todo.push(n); }
  }
  return null;
}
