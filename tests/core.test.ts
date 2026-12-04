import { readFileSync } from 'node:fs';
import ELK from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';
import { buildWorkspace } from '../src/core/build';
import { splitArgs } from '../src/core/parse';
import { path, rollUp, trace } from '../src/core/query';
import { layoutWorkspace } from '../src/layout/layout';

const md = (name: string, code: string) => ({ name, text: '```mermaid\n' + code + '\n```' });
const names = (ws: ReturnType<typeof buildWorkspace>) => [...ws.elements.values()].map(e => e.name);

describe('parser', () => {
  it('splits quoted commas, empty and named arguments', () => {
    expect(splitArgs('a, "x, (y)", , $tags="t"')).toEqual({ pos: ['a', 'x, (y)', ''], named: { tags: 't' } });
  });
  it('keeps neighbours of a broken line and reports where it is', () => {
    const ws = buildWorkspace([md('a.md', 'C4Context\nPerson(a, "A")\nSystem(b, "B\nSystem(c, "C")\nRel(a, c, "uses")\nRel(a, nope, "x")')]);
    expect(names(ws)).toEqual(['A', 'C']);
    expect(ws.relationships).toHaveLength(1);
    expect(ws.diagnostics.map(d => d.line)).toEqual([4, 7]);
  });
  it('reads multi-line calls, comments, reversed and two-way links', () => {
    const ws = buildWorkspace([md('a.md', 'C4Context\n%% hi\nSystem(a,\n "A",\n "desc")\nSystemDb_Ext(b, "B")\nRel_Back(a, b, "r")\nBiRel(a, b, "two")')]);
    expect(ws.elements.get('a')!.description).toBe('desc');
    expect(ws.elements.get('b')).toMatchObject({ shape: 'db', external: true });
    expect(ws.relationships.map(r => [r.from, r.to, r.bidirectional])).toEqual([['b', 'a', false], ['a', 'b', true]]);
  });
});

describe('merge', () => {
  it('does not join different things that share an alias', () => {
    const ws = buildWorkspace([md('a.md', 'C4Container\nContainer(db, "Orders DB")'), md('b.md', 'C4Container\nContainer(db, "Users DB")')]);
    expect(ws.elements.size).toBe(2);
    expect(ws.suggestions).toHaveLength(1);
    const key = ws.suggestions[0]!.key;
    const files = [md('a.md', 'C4Container\nContainer(db, "Orders DB")'), md('b.md', 'C4Container\nContainer(db, "Users DB")')];
    expect(buildWorkspace(files, { [key]: 'accept' }).elements.size).toBe(1);
    const no = buildWorkspace(files, { [key]: 'reject' });
    expect([no.elements.size, no.suggestions.length]).toEqual([2, 0]);
  });
  it('keeps same-named containers of different systems apart', () => {
    const f = (n: string) => md(n + '.md', `C4Container\nSystem_Boundary(${n}, "${n}") {\nContainer(x${n}, "Database")\n}`);
    expect(buildWorkspace([f('One'), f('Two')]).elements.size).toBe(4);
  });
  it('prefers the internal definition and dissolves plain boundaries', () => {
    const ws = buildWorkspace([md('a.md', 'C4Context\nSystem_Ext(p, "Pay")'), md('b.md', 'C4Context\nEnterprise_Boundary(e, "Org") {\nSystem(pay, "Pay")\n}')]);
    expect([...ws.elements.values()]).toMatchObject([{ name: 'Pay', external: false, group: 'Org' }]);
  });
});

describe('layout and queries', () => {
  const ws = buildWorkspace([{ name: 'story-example.md', text: readFileSync(new URL('../examples/story-example.md', import.meta.url), 'utf8') }]);
  it('rolls hidden links up, and traces', () => {
    const edges = rollUp(ws, new Set(ws.children.get('')!));
    expect(edges.some(e => e.from === 'shop' && e.to === 'pay' && e.rels.length > 1)).toBe(true);
    expect(trace(ws, 'web', 'down').nodes.has('pay')).toBe(true);
    expect(path(ws, 'web', 'mail')).not.toBeNull();
  });
  it('lays out every element, repeatably, with no overlap', async () => {
    const a = await layoutWorkspace(ws, new ELK()), b = await layoutWorkspace(ws, new ELK());
    expect([...a.nodes]).toEqual([...b.nodes]);
    expect(a.nodes.size).toBe(ws.elements.size);
    expect(a.depthCount).toBe(2);
    const n = [...a.nodes.values()];
    for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) {
      const p = n[i]!, q = n[j]!;
      if (p.depth === q.depth) expect(Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.z - q.z) < (p.d + q.d) / 2).toBe(false);
    }
  });
});

it('lays out 500 elements quickly', async () => {
  const body = Array.from({ length: 20 }, (_, s) => `Container_Boundary(s${s}, "Svc ${s}") {\n` + Array.from({ length: 24 }, (_, c) => `Component(c${s}_${c}, "Comp ${s} ${c}")`).join('\n') + '\n}').join('\n');
  const rels = Array.from({ length: 1000 }, (_, i) => `Rel(c${i % 20}_${(i * 7) % 24}, c${(i * 3 + 1) % 20}_${(i * 11 + 5) % 24}, "r${i}")`).join('\n');
  const t = performance.now(), ws = buildWorkspace([md('big.md', `C4Component\n${body}\n${rels}`)]);
  await layoutWorkspace(ws, new ELK());
  console.log('500 elements ms:', Math.round(performance.now() - t));
  expect(ws.elements.size).toBe(500);
}, 20000);

describe('stories and checks', async () => {
  const { runChecks } = await import('../src/core/checks');
  const ex = buildWorkspace([{ name: 'story-example.md', text: readFileSync(new URL('../examples/story-example.md', import.meta.url), 'utf8') }]);
  it('keeps the steps of a dynamic diagram in order, joined to the same boxes', () => {
    const d = ex.diagrams.find(x => x.type === 'C4Dynamic')!;
    expect(d.steps!.map(id => ex.relationships.find(r => r.id === id)!.label)).toEqual(['Clicks Pay', 'Sends the cart', 'Charges the card', 'Saves the paid order', 'Adds the order to the queue', 'Hands over the order', 'Marks the order shipped', 'Asks for a shipping email']);
    expect(ex.elements.size).toBe(9);
    expect(ex.elements.get('api')!.parentId).toBe('shop');
    expect(ex.diagnostics.filter(x => x.severity !== 'info')).toEqual([]);
  });
  it('finds nothing wrong with a consistent example', () => expect(runChecks(ex)).toEqual([]));
  it('reports a link drawn in detail but missing from the overview', () => {
    const w = buildWorkspace([md('a.md', 'C4Context\nSystem(s, "S")\nSystem_Ext(x, "X")'), md('b.md', 'C4Container\nSystem_Boundary(s, "S") {\nContainer(c, "C", "Go", "d")\n}\nSystem_Ext(x, "X", "d")\nRel(c, x, "calls")')]);
    expect(runChecks(w).map(c => c.title)).toContain("b.md has 1 link that a.md doesn't");
  });
});
