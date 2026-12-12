import type { C4Element, Decisions, Diagnostic, Diagram, Kind, Note, RawDiagram, RawElement, Relationship, Suggestion, Workspace } from './types';

const RANK: Record<Kind, number> = { person: 0, boundary: 0, system: 1, container: 2, component: 3 };
export const tokens = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const normName = (s: string) => tokens(s).join('');
const overlap = (a: string, b: string) => {
  const x = new Set(tokens(a)), y = new Set(tokens(b));
  return x.size && y.size ? [...x].filter(t => y.has(t)).length / Math.min(x.size, y.size) : 0;
};
const stable = (r: RawElement) => `${r.source.file}#${r.alias}`;
export const decisionKey = (a: RawElement, b: RawElement) => [stable(a), stable(b)].sort().join(' | ');

export function mergeDiagrams(diagrams: RawDiagram[], notes: Note[] = [], diagnostics: Diagnostic[] = [], decisions: Decisions = {}): Workspace {
  const raws = diagrams.flatMap(d => d.elements);
  const byKey = new Map(raws.map(r => [r.key, r]));
  const up = new Map(raws.map(r => [r.key, r.key]));
  const members = new Map(raws.map(r => [r.key, [r]]));
  const wrapped = new Set<string>(); // boundaries that merely wrap their own system
  const find = (k: string): string => { let r = k; while (up.get(r) !== r) r = up.get(r)!; return r; };
  const parentRoot = (r: RawElement) => {
    for (const m of members.get(find(r.key))!) {
      let p = m.parentKey;
      while (p && (find(p) === find(r.key) || byKey.get(p)!.kind === 'boundary')) p = byKey.get(p)!.parentKey;
      if (p) return find(p);
    }
    return undefined;
  };
  const isAncestor = (a: string, r: RawElement) => {
    const seen = new Set<string>();
    for (let p = parentRoot(r); p && !seen.has(p); p = parentRoot(byKey.get(p)!)) { if (p === a) return true; seen.add(p); }
    return false;
  };
  const rejected = (a: string, b: string) => members.get(a)!.some(x => members.get(b)!.some(y => decisions[decisionKey(x, y)] === 'reject'));
  const join = (a: RawElement, b: RawElement, force = false): boolean => {
    const x = find(a.key), y = find(b.key);
    if (x === y) return true;
    if (rejected(x, y) || isAncestor(x, b) || isAncestor(y, a)) return false;
    if (!force) {
      const used = new Set(members.get(x)!.map(m => m.source.diagramId));
      if (members.get(y)!.some(m => used.has(m.source.diagramId))) return false;
    }
    up.set(y, x); members.set(x, [...members.get(x)!, ...members.get(y)!]); members.delete(y);
    return true;
  };
  const compatible = (a: RawElement, b: RawElement) => {
    if (a.kind === b.kind) return true;
    if (a.kind === 'person' || b.kind === 'person' || a.kind === 'boundary' || b.kind === 'boundary') return false;
    if (a.external || b.external) return Math.abs(RANK[a.kind] - RANK[b.kind]) <= 1;
    return false;
  };
  const sameParent = (a: RawElement, b: RawElement) => { const p = parentRoot(a), q = parentRoot(b); return !!p && p === q; };
  const parentsClash = (a: RawElement, b: RawElement) => { const p = parentRoot(a), q = parentRoot(b); return !!p && !!q && p !== q; };

  // A system boundary that wraps a system of (nearly) the same name is that system.
  for (const b of raws.filter(r => r.isBoundary && r.kind === 'system')) {
    const inner = raws.filter(r => r.parentKey === b.key && r.kind === 'system' && overlap(r.name, b.name) === 1);
    if (inner.length === 1) {
      const x = find(inner[0]!.key), y = find(b.key);
      up.set(y, x); members.set(x, [...members.get(x)!, ...members.get(y)!]); members.delete(y); wrapped.add(b.key);
    }
  }
  const pairs: [RawElement, RawElement][] = [];
  for (let i = 0; i < raws.length; i++) for (let j = i + 1; j < raws.length; j++) {
    const a = raws[i]!, b = raws[j]!;
    if (a.source.diagramId !== b.source.diagramId && (a.alias === b.alias || normName(a.name) === normName(b.name))) pairs.push([a, b]);
  }
  for (const [a, b] of pairs) if (decisions[decisionKey(a, b)] === 'accept') join(a, b);

  // Top-down, so parents are matched before their children. Exact names go first.
  const rank = (p: [RawElement, RawElement]) => Math.min(RANK[p[0].kind], RANK[p[1].kind]);
  const auto = (a: RawElement, b: RawElement) => {
    const name = normName(a.name) !== '' && normName(a.name) === normName(b.name), alias = a.alias === b.alias;
    if (!name && alias && a.kind !== b.kind && !a.external && !b.external && a.kind !== 'person' && b.kind !== 'person' && a.kind !== 'boundary' && b.kind !== 'boundary')
      return Math.abs(RANK[a.kind] - RANK[b.kind]) === 1 && overlap(a.name, b.name) === 1; // a container drawn as a component
    if (!compatible(a, b)) return false;
    if (a.kind === 'component' && b.kind === 'component') return sameParent(a, b) && (name || alias);
    if (parentsClash(a, b)) return false;
    return name || (alias && overlap(a.name, b.name) > 0.5);
  };
  for (const level of [0, 1, 2, 3]) {
    const now = pairs.filter(p => rank(p) === level);
    for (const exact of [true, false]) for (const [a, b] of now)
      if ((normName(a.name) === normName(b.name)) === exact && auto(a, b)) join(a, b);
  }

  // Likely matches that are not certain are offered to the user.
  const suggestions: Suggestion[] = [], offered = new Set<string>();
  for (const [a, b] of pairs) {
    const x = find(a.key), y = find(b.key), pair = [x, y].sort().join();
    if (x === y || offered.has(pair) || (a.kind === 'person') !== (b.kind === 'person') || rejected(x, y)) continue;
    const used = new Set(members.get(x)!.map(m => m.source.diagramId));
    if (members.get(y)!.some(m => used.has(m.source.diagramId))) continue;
    if (isAncestor(x, b) || isAncestor(y, a)) continue;
    offered.add(pair);
    suggestions.push({ key: decisionKey(a, b), a: x, b: y, aLabel: `${a.name} (${a.kind})`, bLabel: `${b.name} (${b.kind})`, aWhere: `${a.source.file}:${a.source.line}`, bWhere: `${b.source.file}:${b.source.line}`, reason: a.alias === b.alias ? `both use the alias "${a.alias}"` : 'same name, but in different places' });
  }

  const ids = new Map<string, string>(), elements = new Map<string, C4Element>(), dissolve = new Map<string, RawElement>();
  for (const [root, ms] of members) {
    const internal = ms.filter(m => !m.external), pool = internal.length ? internal : ms;
    const main = [...pool].sort((p, q) => Number(p.isBoundary) - Number(q.isBoundary) || RANK[p.kind] - RANK[q.kind])[0]!;
    if (main.kind === 'boundary') { dissolve.set(root, main); continue; }
    let id = main.alias;
    for (let n = 2; elements.has(id); n++) id = `${main.alias}~${n}`;
    ids.set(root, id);
    const longest = (f: (m: RawElement) => string) => ms.map(f).reduce((p, q) => q.length > p.length ? q : p, '');
    elements.set(id, {
      id, alias: main.alias, name: main.name, kind: main.kind, external: !internal.length,
      shape: ms.find(m => m.shape !== 'default')?.shape ?? 'default',
      technology: main.technology || longest(m => m.technology), description: longest(m => m.description), sources: ms.map(m => m.source), boundaryOnly: ms.every(m => m.isBoundary),
    });
    const techs = new Set(internal.filter(m => m.kind === main.kind && m.technology).map(m => m.technology));
    if (techs.size > 1) diagnostics.push({ severity: 'info', message: `"${main.name}" has different technologies: ${[...techs].join(' / ')}`, file: main.source.file, line: main.source.line });
  }
  // Parent comes from the highest-level definition that has one.
  for (const [root, ms] of members) {
    const id = ids.get(root); if (!id) continue;
    const el = elements.get(id)!;
    for (const m of [...ms].sort((p, q) => Number(p.kind !== el.kind) - Number(q.kind !== el.kind))) {
      if (m.external && !el.external) continue;
      let p = m.parentKey;
      while (p && (find(p) === root || dissolve.has(find(p)) || wrapped.has(p) && find(p) === root)) {
        if (dissolve.has(find(p)) && find(p) !== root) el.group ??= dissolve.get(find(p))!.name;
        p = byKey.get(p)!.parentKey;
      }
      const pid = p ? ids.get(find(p)) : undefined;
      if (!pid) continue;
      let loop = false;
      for (let q: string | undefined = pid; q; q = elements.get(q)!.parentId) if (q === id) loop = true;
      if (!loop) { el.parentId = pid; break; }
    }
  }
  const rels = new Map<string, Relationship>(), outDiagrams: Diagram[] = [];
  for (const d of diagrams) {
    const idOf = (alias: string) => ids.get(find(`${d.id}#${alias}`)), relIds = new Set<string>(), steps: string[] = [];
    for (const r of d.rels) {
      const from = idOf(r.from), to = idOf(r.to);
      if (!from || !to || from === to) continue;
      const key = JSON.stringify([from, to, r.label, r.technology, r.bidirectional]);
      const have = rels.get(key);
      if (have) have.sources.push(r.source);
      else rels.set(key, { id: `r${rels.size}`, from, to, label: r.label, technology: r.technology, bidirectional: r.bidirectional, sources: [r.source] });
      relIds.add(rels.get(key)!.id); steps.push(rels.get(key)!.id);
    }
    outDiagrams.push({ id: d.id, title: d.title, file: d.file, type: d.type, relationshipIds: [...relIds], elementIds: [...new Set(d.elements.map(e => idOf(e.alias)).filter((x): x is string => !!x))], ...(d.type === 'C4Dynamic' && steps.length ? { steps } : {}) });
  }
  // A boundary emptied by merging (its children live elsewhere) has nothing to show.
  const usedIds = new Set([...rels.values()].flatMap(r => [r.from, r.to]));
  for (const root of members.keys()) {
    const id = ids.get(root);
    if (!id || !elements.get(id)?.boundaryOnly || usedIds.has(id) || [...elements.values()].some(e => e.parentId === id)) continue;
    elements.delete(id);
    for (const d of outDiagrams) d.elementIds = d.elementIds.filter(x => x !== id);
  }
  const children = new Map<string, string[]>();
  for (const e of elements.values()) { const p = e.parentId ?? ''; children.set(p, [...(children.get(p) ?? []), e.id]); }
  return { elements, children, relationships: [...rels.values()], diagrams: outDiagrams, diagnostics, suggestions, notes };
}
