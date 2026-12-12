import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import MiniSearch from 'minisearch';
import type { InputFile } from '../../core/types';
import { COLORS, colorOf, Scene } from '../scene/Scene';
import { narrow, useStore } from '../state/store';
import { Key } from './Key';
import { Story } from './Story';
import { runChecks } from '../../core/checks';
import { Details } from './Details';

function Search() {
  const ws = useStore(s => s.ws)!, select = useStore(s => s.select), [q, setQ] = useState(''), [at, setAt] = useState(0), ref = useRef<HTMLInputElement>(null);
  const index = useMemo(() => {
    const m = new MiniSearch({ fields: ['name', 'alias', 'technology', 'description'], searchOptions: { prefix: true, fuzzy: 0.15, boost: { name: 4, alias: 2 } } });
    m.addAll([...ws.elements.values()].map(({ id, name, alias, technology, description }) => ({ id, name, alias, technology, description }))); return m;
  }, [ws]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if ((e.key === '/' && !typing) || (e.key === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); useStore.getState().set({ menu: true }); setTimeout(() => ref.current?.focus()); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  const hits = q ? index.search(q).slice(0, 8) : [];
  const go = (id?: string) => { if (id) { select(id); if (narrow()) useStore.getState().set({ menu: false }); setQ(''); ref.current?.blur(); } };
  return <div className="search"><input ref={ref} type="search" placeholder="Search  ( / )" aria-label="Search elements" value={q} onChange={e => { setQ(e.target.value); setAt(0); }} onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); setQ(''); ref.current?.blur(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, hits.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)); }
    if (e.key === 'Enter') go(hits[at]?.id as string);
  }} />
    {q && <ul>{hits.length ? hits.map((h, i) => { const e = ws.elements.get(h.id as string)!; return <li key={e.id}><button className={i === at ? 'on' : ''} onClick={() => go(e.id)}><span className="dot" style={{ background: colorOf(e) }} />{e.name}<small>{e.technology || e.kind}</small></button></li>; }) : <li className="hint">Nothing found</li>}</ul>}
  </div>;
}

function Tree({ parent = '' }: { parent?: string }) {
  const ws = useStore(s => s.ws)!, expanded = useStore(s => s.expanded), selected = useStore(s => s.selected), { toggle, select } = useStore.getState();
  return <ul className="tree">{(ws.children.get(parent) ?? []).map(id => {
    const e = ws.elements.get(id)!, kids = ws.children.has(id), open = expanded.has(id);
    return <li key={id}><div>{kids ? <button className="twist" aria-expanded={open} aria-label={`${open ? 'Close' : 'Open'} ${e.name}`} onClick={() => toggle(id)}>{open ? '▾' : '▸'}</button> : <span className="twist" />}
      <button className={id === selected ? 'on' : ''} aria-current={id === selected || undefined} onClick={() => { select(id); if (narrow()) useStore.getState().set({ menu: false }); }} onDoubleClick={() => { if (kids && !open) toggle(id); }}><span className="dot" style={{ background: colorOf(e) }} />{e.name}</button></div>{kids && open && <Tree parent={id} />}</li>;
  })}</ul>;
}

function Side() {
  const ws = useStore(s => s.ws)!, f = useStore(s => s.filters), files = useStore(s => s.files), decisions = useStore(s => s.decisions), { setFilters, decide } = useStore.getState();
  const story = useStore(s => s.story), checks = useMemo(() => runChecks(ws), [ws]), stories = ws.diagrams.filter(d => d.steps), { startStory, select } = useStore.getState();
  const kinds = [...new Set([...ws.elements.values()].map(e => e.kind))], techs = [...new Set([...ws.elements.values()].map(e => e.technology).filter(Boolean))].sort();
  const save = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ decisions }, null, 2)], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = 'c4-3d.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const menu = useStore(s => s.menu);
  return <aside className="panel side" hidden={!menu} aria-label="Outline and filters">
    <div className="top"><Search /><button aria-label="Fold menu" title="Fold" onClick={() => useStore.getState().set({ menu: false })}>◂</button></div>
    <details open><summary>Outline <i>{ws.elements.size}</i></summary><Tree /></details>
    <details open><summary>Diagrams <i>{ws.diagrams.length}</i></summary><ul className="pick">
      <li><button className={f.diagram ? '' : 'on'} onClick={() => setFilters({ diagram: '' })}>Everything</button></li>
      {ws.diagrams.map(d => <li key={d.id}><button className={f.diagram === d.id ? 'on' : ''} onClick={() => setFilters({ diagram: d.id })}>{d.title}<small>{d.file}</small></button></li>)}</ul></details>
    <details><summary>Filters</summary><div className="filters">
      {kinds.map(k => <label key={k}><input type="checkbox" checked={!f.kinds.has(k)} onChange={() => { const n = new Set(f.kinds); if (!n.delete(k)) n.add(k); setFilters({ kinds: n }); }} /><span className="dot" style={{ background: COLORS[k] }} />{k}s</label>)}
      <label><input type="checkbox" checked={f.external} onChange={() => setFilters({ external: !f.external })} /><span className="dot" style={{ background: COLORS.external }} />external</label>
      <select aria-label="Technology" value={f.technology} onChange={e => setFilters({ technology: e.target.value })}><option value="">Any technology</option>{techs.map(t => <option key={t}>{t}</option>)}</select>
      <select aria-label="File" value={f.file} onChange={e => setFilters({ file: e.target.value })}><option value="">Any file</option>{files.map(x => <option key={x.name}>{x.name}</option>)}</select>
    </div></details>
    {stories.length > 0 && <details open><summary>Stories <i>{stories.length}</i></summary><ul className="pick">{stories.map(d => <li key={d.id}><button className={story?.id === d.id ? 'on' : ''} onClick={() => startStory(d.id)}>▶ {d.title}<small>{d.steps!.length} steps · {d.file}</small></button></li>)}</ul></details>}
    {checks.length > 0 && <details><summary>Checks <i>{checks.length}</i></summary>{checks.map(c => <div className={`note ${c.level}`} key={c.id}>
      <b>{c.title}</b>
      <ul className="check">{c.lines.slice(0, 8).map((l, i) => <li key={i}>{l}</li>)}{c.lines.length > 8 && <li><small>and {c.lines.length - 8} more</small></li>}</ul>
      <button onClick={() => select(c.ids[0]!)}>Show</button></div>)}<p className="hint">These checks compare the files with each other. They cannot tell whether a diagram matches the real system.</p></details>}
    {ws.suggestions.length > 0 && <details open><summary>Same thing? <i>{ws.suggestions.length}</i></summary>{ws.suggestions.map(s => <div className="note" key={s.key}><b>{s.aLabel}</b> and <b>{s.bLabel}</b><br /><small>{s.reason}<br />{s.aWhere} · {s.bWhere}</small><div className="actions"><button onClick={() => decide(s.key, 'accept')}>Combine</button><button onClick={() => decide(s.key, 'reject')}>Keep apart</button></div></div>)}</details>}
    {Object.keys(decisions).length > 0 && <button onClick={save}>Save my choices (c4-3d.json)</button>}
    {ws.diagnostics.length > 0 && <details><summary>Messages <i>{ws.diagnostics.length}</i></summary>{ws.diagnostics.map((d, i) => <div className={`note ${d.severity}`} key={i}>{d.message}<br /><small>{d.file}:{d.line}</small></div>)}</details>}
    {host && <p className="hint">{host.mode === 'serve' ? 'Opened by the c4-3d command. Updates when you save a file.' : 'Saved with c4-3d export.'}</p>}
  </aside>;
}

function Bar() {
  const gap = useStore(s => s.gap), flat = useStore(s => s.flat), all = useStore(s => s.allLinks), heat = useStore(s => s.heat), key = useStore(s => s.key), menu = useStore(s => s.menu), tr = useStore(s => s.trace), msg = useStore(s => s.message), { set, expandAll, frameAll, clearTrace, goUp } = useStore.getState();
  return <>{!menu && <button className="panel menu" onClick={() => set({ menu: true })}>☰ Menu</button>}<div className="dock"><Story />{key && <Key />}<div className="panel bar" role="toolbar" aria-label="View">
    <button onClick={goUp} title="Esc">↑ Up</button><button onClick={frameAll}>Fit</button><button onClick={() => expandAll(true)}>Open all</button><button onClick={() => expandAll(false)}>Close all</button>
    <button aria-pressed={flat} onClick={() => set({ flat: !flat })}>{flat ? '3D' : 'Top view'}</button>
    <button aria-pressed={all} onClick={() => set({ allLinks: !all })}>Links between levels</button>
    <button aria-pressed={heat} onClick={() => set({ heat: !heat })} title="Color boxes by how many links they have">Busiest</button>
    <button aria-pressed={key} onClick={() => set({ key: !key })}>Key</button>
    <label>Spread <input type="range" min="0.3" max="2.5" step="0.05" value={gap} onChange={e => set({ gap: +e.target.value })} /></label>
  </div></div>{(tr || msg) && <div className="panel toast" role="status">{tr?.label ?? msg} <button onClick={clearTrace}>Clear</button></div>}</>;
}

class NoGL extends Component<{ children: ReactNode }, { bad: boolean }> {
  override state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  override render() { return this.state.bad ? <p className="nogl">3D is not available in this browser. The outline and details still work.</p> : this.props.children; }
}
const canGL = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();

// In dev, Vite passes api/ on to a running `c4-3d open` (see vite.config.ts).
const host = window.__C4__ ?? (import.meta.env.DEV ? { mode: 'serve' as const } : undefined);
async function fetchFiles(): Promise<InputFile[]> {
  const r = await fetch('api/files');
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<InputFile[]>;
}

export function App() {
  // Files from the c4-3d command: load once, then again whenever one changes.
  useEffect(() => {
    if (!host) return;
    const { load, set } = useStore.getState();
    if (host.mode === 'export') { void load(host.files); return; }
    void fetchFiles().then(f => load(f)).catch(e => set({ error: String(e) }));
    const events = new EventSource('api/events');
    events.addEventListener('change', () => void fetchFiles().then(f => load(f, true)).catch(e => set({ error: String(e) })));
    return () => events.close();
  }, []);
  const ws = useStore(s => s.ws), layout = useStore(s => s.layout), error = useStore(s => s.error), menu = useStore(s => s.menu), info = useStore(s => s.info), selected = useStore(s => s.selected);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      const s = useStore.getState();
      if (e.key === 'Escape') { if (narrow() && s.menu) s.set({ menu: false }); else s.goUp(); }
      if (e.key === 'Enter' && s.selected && !t.closest('button,a,summary')) s.toggle(s.selected);
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  return <div className={['app', menu && 'menu-open', selected && (info ? 'info-open' : 'info-folded')].filter(Boolean).join(' ')}>
    {error && <div className="panel toast error" role="alert">{error} <button onClick={() => useStore.getState().set({ error: '' })}>OK</button></div>}
    {ws && layout ? <>{canGL ? <div className="stage"><NoGL><Scene /></NoGL></div> : <p className="nogl">3D is not available in this browser. The outline and details still work.</p>}<Side /><Bar /><Details /></>
      : <main className="welcome">{host ? <p>{error ? 'Could not show these files.' : 'Loading…'}</p> : <><h1>C4-3D</h1><p>Open this view with the <code>c4-3d</code> command.</p></>}</main>}
  </div>;
}
