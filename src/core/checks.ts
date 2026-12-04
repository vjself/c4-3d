import { ancestors, descendants } from './query';
import type { Workspace } from './types';

export interface Check { id: string; level: 'warning' | 'note'; title: string; lines: string[]; ids: string[] }
const RANK: Record<string, number> = { C4Context: 1, C4Container: 2, C4Component: 3 };

/** Links that cross the edge of each element, counting the links of everything inside it. */
export function linkCounts(ws: Workspace): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of ws.relationships) {
    const a = new Set([r.from, ...ancestors(ws, r.from)]), b = new Set([r.to, ...ancestors(ws, r.to)]);
    for (const x of a) if (!b.has(x)) out.set(x, (out.get(x) ?? 0) + 1);
    for (const x of b) if (!a.has(x)) out.set(x, (out.get(x) ?? 0) + 1);
  }
  return out;
}

/** Problems that can be found from the files alone. Whether a diagram matches the real system cannot. */
export function runChecks(ws: Workspace): Check[] {
  const out: Check[] = [], all = [...ws.elements.values()], counts = linkCounts(ws), N = (id: string) => ws.elements.get(id)!.name;
  const leaf = all.filter(e => !ws.children.has(e.id));
  const add = (c: Omit<Check, 'id'>) => { if (c.lines.length) out.push({ ...c, id: `${c.title}|${c.ids.join()}` }); };
  const unlinked = leaf.filter(e => !counts.get(e.id));
  add({ level: 'warning', title: `${unlinked.length} with no links`, lines: unlinked.map(e => e.name), ids: unlinked.map(e => e.id) });
  const bare = all.filter(e => !e.description && !e.boundaryOnly);
  add({ level: 'note', title: `${bare.length} with no description`, lines: bare.map(e => e.name), ids: bare.map(e => e.id) });
  const noTech = all.filter(e => (e.kind === 'container' || e.kind === 'component') && !e.technology && !e.boundaryOnly);
  add({ level: 'note', title: `${noTech.length} with no technology`, lines: noTech.map(e => e.name), ids: noTech.map(e => e.id) });

  // Compare each diagram with the one a level above it that it zooms into.
  const rels = new Map(ws.relationships.map(r => [r.id, r]));
  for (const hi of ws.diagrams) for (const lo of ws.diagrams) {
    if (RANK[lo.type] !== (RANK[hi.type] ?? 9) + 1) continue;
    const inHi = new Set(hi.elementIds), inLo = new Set(lo.elementIds);
    const zoomed = hi.elementIds.filter(id => (ws.children.get(id) ?? []).some(c => inLo.has(c) || [...descendants(ws, c)].some(d => inLo.has(d))));
    if (!zoomed.length) continue;
    const lift = (id: string) => [id, ...ancestors(ws, id)].find(x => inHi.has(x));
    const hiPairs = new Set(hi.relationshipIds.map(i => `${rels.get(i)!.from}>${rels.get(i)!.to}`));
    const loPairs = new Set<string>(), extra = new Map<string, string[]>();
    for (const i of lo.relationshipIds) {
      const r = rels.get(i)!, a = lift(r.from), b = lift(r.to);
      if (!a || !b || a === b || ancestors(ws, a).includes(b) || ancestors(ws, b).includes(a)) continue;
      loPairs.add(`${a}>${b}`);
      if (!hiPairs.has(`${a}>${b}`)) extra.set(`${N(a)} → ${N(b)}`, [r.from, r.to]);
    }
    add({ level: 'warning', title: `${lo.file} has ${extra.size} link${extra.size === 1 ? '' : 's'} that ${hi.file} doesn't`, lines: [...extra.keys()], ids: [...new Set([...extra.values()].flat())] });
    for (const z of zoomed) {
      const left = hi.relationshipIds.map(i => rels.get(i)!).filter(r => (r.from === z || r.to === z) && !loPairs.has(`${r.from}>${r.to}`));
      add({ level: 'note', title: `${lo.file} leaves out ${left.length} of ${N(z)}'s links from ${hi.file}`, lines: left.map(r => `${N(r.from)} → ${N(r.to)}`), ids: [z, ...left.map(r => r.from === z ? r.to : r.from)] });
    }
  }
  return out;
}
