import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useMemo } from 'react';
import { linkCounts, runChecks } from '../../core/checks';
import { ancestors, descendants } from '../../core/query';
import type { Relationship, Workspace } from '../../core/types';
import { colorOf } from '../scene/Scene';
import { useStore } from '../state/store';

// Only web links are clickable; relative links have nowhere to go here, and images would fetch from outside.
const md = { a: (p: { href?: string; children?: React.ReactNode }) => /^https?:/.test(p.href ?? '') ? <a href={p.href} target="_blank" rel="noreferrer noopener">{p.children}</a> : <span>{p.children}</span>, img: () => null };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function Links({ title, list, ws, inside, dir }: { title: string; list: Relationship[]; ws: Workspace; inside: Set<string>; dir: 'out' | 'in' }) {
  const select = useStore(s => s.select);
  if (!list.length) return null;
  return <section><h3>{title} <i>{list.length}</i></h3><ul className="links">{list.map(r => {
    const o = ws.elements.get(dir === 'out' ? r.to : r.from)!, own = dir === 'out' ? r.from : r.to;
    return <li key={r.id}><button onClick={() => select(o.id)}><b><span className="dot" style={{ background: colorOf(o) }} />{o.name}</b>
      <span>{r.label}{r.technology && <em> · {r.technology}</em>}</span>{inside.has(own) && <small>via {ws.elements.get(own)!.name}</small>}</button></li>;
  })}</ul></section>;
}

export function Details() {
  const ws = useStore(s => s.ws)!, id = useStore(s => s.selected), expanded = useStore(s => s.expanded), pathFrom = useStore(s => s.pathFrom), info = useStore(s => s.info);
  const { select, toggle, runTrace, startPath } = useStore.getState();
  const counts = useMemo(() => linkCounts(ws), [ws]), checks = useMemo(() => runChecks(ws), [ws]);
  const e = id ? ws.elements.get(id) : undefined;
  if (!e) return null;
  const peers = [...ws.elements.values()].filter(x => x.kind === e.kind).map(x => counts.get(x.id) ?? 0).sort((a, b) => b - a);
  const mine = counts.get(e.id) ?? 0, place = peers.indexOf(mine) + 1;
  const flags = checks.filter(c => c.ids.includes(e.id));
  const inside = descendants(ws, e.id), own = (x: string) => x === e.id || inside.has(x);
  const out = ws.relationships.filter(r => own(r.from) && !own(r.to)), inn = ws.relationships.filter(r => own(r.to) && !own(r.from));
  const kids = ws.children.get(e.id) ?? [], up = ancestors(ws, e.id).reverse();
  const re = e.name.length > 2 ? new RegExp(`(?<![\\p{L}\\p{N}])${esc(e.name)}(?![\\p{L}\\p{N}])`, 'iu') : null;
  const notes = re ? ws.notes.filter(n => re.test(n.text)) : [];
  return <aside className={info ? 'panel details' : 'panel details folded'} aria-label="Details" aria-live="polite">
    <div className="corner"><button aria-expanded={info} aria-label={info ? 'Fold details' : 'Show details'} title={info ? 'Fold' : 'Show'} onClick={() => useStore.getState().set({ info: !info })}>{info ? '▾' : '▴'}</button><button aria-label="Close details" title="Close" onClick={() => select(null)}>×</button></div>
    {!info && <h2>{e.name}</h2>}
    {info && <>
    {up.length > 0 && <nav aria-label="Breadcrumb">{up.map(a => <button key={a} onClick={() => select(a)}>{ws.elements.get(a)!.name} ›</button>)}</nav>}
    <h2>{e.name}</h2>
    <p className="tags"><span style={{ borderColor: colorOf(e) }}>{e.external ? 'external ' : ''}{e.kind}</span>{e.shape !== 'default' && <span>{e.shape === 'db' ? 'database' : 'queue'}</span>}{e.technology && <span>{e.technology}</span>}{e.group && <span>{e.group}</span>}</p>
    {e.description && <p>{e.description}</p>}
    <p className="hint">{mine} link{mine === 1 ? '' : 's'}{peers.length > 1 && mine > 0 && ` · ${place === 1 ? 'the most' : `number ${place}`} of ${peers.length} ${e.kind}s`}</p>
    {flags.length > 0 && <div className="note warning">{flags.map(f => <div key={f.id}>{f.title}</div>)}</div>}
    <div className="actions">
      {kids.length > 0 && <button className="primary" onClick={() => toggle(e.id)}>{expanded.has(e.id) ? 'Close' : `Look inside (${kids.length})`}</button>}
      <button onClick={() => runTrace('down')}>Depends on…</button><button onClick={() => runTrace('up')}>Used by…</button>
      <button aria-pressed={pathFrom === e.id} onClick={startPath}>Path to…</button>
    </div>
    {pathFrom === e.id && <p className="hint">Now pick where the path should end.</p>}
    <Links title="Uses" list={out} ws={ws} inside={inside} dir="out" />
    <Links title="Used by" list={inn} ws={ws} inside={inside} dir="in" />
    {notes.length > 0 && <section><h3>From the notes <i>{notes.length}</i></h3>{notes.map((n, i) => <div className="note" key={i}><Markdown remarkPlugins={[remarkGfm]} components={md}>{n.text}</Markdown><small>{n.file}</small></div>)}</section>}
    <section><h3>Drawn in</h3><ul className="src">{e.sources.map((s, i) => <li key={i}><code>{s.file}:{s.line}</code></li>)}</ul></section>
    </>}
  </aside>;
}
