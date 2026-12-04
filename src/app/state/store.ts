import { create } from 'zustand';
import ELK from 'elkjs/lib/elk-api';
import workerUrl from 'elkjs/lib/elk-worker.min.js?url';
import { buildWorkspace, splitConfig } from '../../core/build';
import { ancestors, path, trace, type Trace } from '../../core/query';
import type { Decisions, InputFile, Workspace } from '../../core/types';
import { layoutWorkspace, type SceneLayout } from '../../layout/layout';

// A saved single-file export runs from disk, where workers cannot load, so it lays out on the main thread.
const elk = import.meta.env.MODE === 'export'
  ? new (await import('elkjs/lib/elk.bundled.js')).default()
  : new ELK({ workerUrl });
export interface Filters { kinds: Set<string>; technology: string; file: string; external: boolean; diagram: string }
const noFilters = (): Filters => ({ kinds: new Set(), technology: '', file: '', external: true, diagram: '' });

interface State {
  files: InputFile[]; ws: Workspace | null; layout: SceneLayout | null; decisions: Decisions; error: string;
  expanded: Set<string>; selected: string | null; hovered: string | null; focus: { id: string | null; n: number };
  filters: Filters; trace: { label: string; result: Trace } | null; pathFrom: string | null; message: string;
  story: { id: string; step: number } | null; playing: boolean; heat: boolean;
  gap: number; flat: boolean; menu: boolean; info: boolean; key: boolean; allLinks: boolean;
  load(files: InputFile[], keepView?: boolean): Promise<void>;
  decide(key: string, v: 'accept' | 'reject'): void;
  select(id: string | null, fly?: boolean): void;
  hover(id: string | null): void;
  toggle(id: string): void;
  expandAll(on: boolean): void;
  goUp(): void;
  setFilters(f: Partial<Filters>): void;
  runTrace(dir: 'up' | 'down'): void;
  startPath(): void;
  clearTrace(): void;
  set(p: Partial<Pick<State, 'gap' | 'flat' | 'allLinks' | 'error' | 'menu' | 'info' | 'key' | 'playing' | 'heat'>>): void;
  frameAll(): void;
  startStory(id: string): void;
  toStep(n: number): void;
  stopStory(): void;
}
let loadRun = 0;
export const narrow = () => innerWidth <= 900;

export const useStore = create<State>((set, get) => {
  const bump = (id: string | null) => ({ id, n: get().focus.n + 1 });
  const reveal = (ws: Workspace, ids: Iterable<string>) => {
    const e = new Set(get().expanded);
    for (const id of ids) for (const a of ancestors(ws, id)) e.add(a);
    return e;
  };
  return {
    files: [], ws: null, layout: null, decisions: {}, error: '', expanded: new Set(), selected: null, hovered: null, focus: { id: null, n: 0 },
    filters: noFilters(), trace: null, pathFrom: null, message: '', story: null, playing: false, heat: false, gap: 1, flat: false, menu: !narrow(), info: true, key: !narrow(), allLinks: false,
    async load(files, keepView = false) {
      const run = ++loadRun;
      try {
        const split = splitConfig(files), decisions = { ...split.decisions, ...(keepView ? get().decisions : {}) }, md = split.md;
        const ws = buildWorkspace(md, decisions);
        if (split.error) ws.diagnostics.unshift({ severity: 'error', message: split.error, file: 'c4-3d.json', line: 1 });
        if (!ws.elements.size) { set({ error: 'No Mermaid C4 diagrams were found in those files.' }); return; }
        const layout = await layoutWorkspace(ws, elk);
        if (run !== loadRun) return;
        const view = keepView ? { expanded: get().expanded, selected: get().selected } : readHash();
        const expanded = new Set([...view.expanded].filter(id => ws.elements.has(id) && ws.children.has(id)));
        const selected = view.selected && ws.elements.has(view.selected) ? view.selected : null;
        set({ files: md, decisions, ws, layout, error: '', ...(keepView ? {} : { story: null, playing: false }), expanded, selected, hovered: null, trace: null, pathFrom: null, message: '', ...(keepView ? {} : { filters: noFilters() }), focus: keepView ? get().focus : bump(selected) });
      } catch (e) { set({ error: `Could not load: ${e instanceof Error ? e.message : String(e)}` }); }
    },
    decide(key, v) { set({ decisions: { ...get().decisions, [key]: v } }); void get().load(get().files, true); },
    select(id, fly = true) {
      const { ws, pathFrom } = get(); if (!ws) return;
      if (id && pathFrom && id !== pathFrom) {
        const p = path(ws, pathFrom, id), a = ws.elements.get(pathFrom)!.name, b = ws.elements.get(id)!.name;
        if (p) set({ trace: { label: `Path: ${a} → ${b}`, result: p }, pathFrom: null, message: '', selected: id, expanded: reveal(ws, p.nodes), focus: bump(null) });
        else set({ pathFrom: null, trace: null, message: `No path from ${a} to ${b}`, selected: id });
        return;
      }
      set({ selected: id, trace: null, message: '', ...(id ? { expanded: reveal(ws, [id]) } : { pathFrom: null }), ...(id && fly ? { focus: bump(id) } : {}) });
    },
    hover(id) { if (get().hovered !== id) set({ hovered: id }); },
    toggle(id) {
      const { ws } = get(); if (!ws?.children.has(id)) return;
      const e = reveal(ws, [id]);
      if (e.has(id)) { e.delete(id); for (const x of [...e]) if (ancestors(ws, x).includes(id)) e.delete(x); }
      else e.add(id);
      set({ expanded: e, selected: id, hovered: null, trace: null, focus: bump(id) });
    },
    expandAll(on) { const { ws } = get(); if (ws) set({ expanded: new Set(on ? [...ws.children.keys()].filter(Boolean) : []), selected: null, trace: null, focus: bump(null) }); },
    goUp() {
      const { ws, selected, trace: t, pathFrom, expanded } = get(); if (!ws) return;
      if (get().story) { get().stopStory(); return; }
      if (t || pathFrom) { set({ trace: null, pathFrom: null, message: '' }); return; }
      if (!selected) { if (expanded.size) get().expandAll(false); else set({ focus: bump(null) }); return; }
      const p = ws.elements.get(selected)?.parentId;
      if (expanded.has(selected)) get().toggle(selected); else if (p) get().select(p); else { get().select(null); set({ focus: bump(null) }); }
    },
    setFilters(f) {
      const { ws, filters, story } = get(), next = { ...filters, ...f };
      if (story && 'diagram' in f && f.diagram !== story.id) set({ story: null, playing: false });
      const d = f.diagram ? ws?.diagrams.find(x => x.id === f.diagram) : undefined;
      set({ filters: next, ...(d && ws ? { expanded: reveal(ws, d.elementIds), selected: null, trace: null } : {}), ...('diagram' in f ? { focus: bump(null) } : {}) });
    },
    runTrace(dir) {
      const { ws, selected } = get(); if (!ws || !selected) return;
      const result = trace(ws, selected, dir), n = result.nodes.size - 1;
      set({ trace: { label: `${dir === 'down' ? 'Everything it depends on' : 'Everything that depends on it'}: ${n}`, result }, expanded: reveal(ws, result.nodes), focus: bump(null) });
    },
    startPath() { set({ pathFrom: get().selected, trace: null }); },
    clearTrace() { set({ trace: null, pathFrom: null, message: '' }); },
    set(p) { set(p); if ('flat' in p) set({ focus: bump(get().focus.id) }); },
    frameAll() { set({ focus: bump(null) }); },
    startStory(id) { get().setFilters({ diagram: id }); set({ story: { id, step: 0 }, playing: false, selected: null, trace: null, pathFrom: null, focus: bump(null) }); },
    toStep(n) {
      const { story, ws } = get(), max = (ws?.diagrams.find(d => d.id === story?.id)?.steps?.length ?? 1) - 1;
      if (story) set({ story: { ...story, step: Math.max(0, Math.min(max, n)) }, ...(n >= max ? { playing: false } : {}), focus: bump(null) });
    },
    stopStory() { set({ story: null, playing: false }); get().setFilters({ diagram: '' }); },
  };
});

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  return { expanded: new Set((p.get('open') ?? '').split(',').filter(Boolean)), selected: p.get('at') };
}
useStore.subscribe((s, prev) => {
  if (!s.ws || (s.selected === prev.selected && s.expanded === prev.expanded)) return;
  const p = new URLSearchParams();
  if (s.selected) p.set('at', s.selected);
  if (s.expanded.size) p.set('open', [...s.expanded].join(','));
  history.replaceState(null, '', `#${p}`);
});

/** What is open, after filters. */
export function visibleIds(ws: Workspace, expanded: Set<string>, f: Filters): Set<string> {
  const out = new Set<string>(), diagram = f.diagram ? new Set(ws.diagrams.find(d => d.id === f.diagram)?.elementIds) : null;
  for (const e of ws.elements.values()) {
    if (!ancestors(ws, e.id).every(a => expanded.has(a))) continue;
    if (f.kinds.has(e.kind) || (!f.external && e.external)) continue;
    if (f.technology && e.technology !== f.technology) continue;
    if (f.file && !e.sources.some(s => s.file === f.file)) continue;
    if (diagram && !diagram.has(e.id)) continue;
    out.add(e.id);
  }
  return out;
}
