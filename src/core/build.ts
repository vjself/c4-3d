import { extract } from './extract';
import { mergeDiagrams } from './merge';
import { parseDiagram } from './parse';
import type { Decisions, Diagnostic, InputFile, Note, RawDiagram, Workspace } from './types';

export function buildWorkspace(files: InputFile[], decisions: Decisions = {}): Workspace {
  const diagrams: RawDiagram[] = [], notes: Note[] = [], diagnostics: Diagnostic[] = [];
  for (const f of [...files].sort((a, b) => a.name.localeCompare(b.name))) {
    const x = extract(f);
    notes.push(...x.notes); diagnostics.push(...x.diagnostics);
    for (const b of x.blocks) { const p = parseDiagram(b.code, f.name, b.line); diagrams.push(p.diagram); diagnostics.push(...p.diagnostics); }
  }
  return mergeDiagrams(diagrams, notes, diagnostics, decisions);
}

export const CONFIG_NAME = 'c4-3d.json';
/** Split off the saved "same thing?" answers (c4-3d.json) from the Markdown files. */
export function splitConfig(files: InputFile[]): { md: InputFile[]; decisions: Decisions; error?: string } {
  const cfg = files.find(f => f.name.split('/').pop() === CONFIG_NAME), md = files.filter(f => f !== cfg);
  if (!cfg) return { md, decisions: {} };
  try {
    const d: unknown = JSON.parse(cfg.text)?.decisions;
    const ok = d && typeof d === 'object' ? Object.entries(d).filter(([, v]) => v === 'accept' || v === 'reject') : [];
    return { md, decisions: Object.fromEntries(ok) as Decisions };
  } catch (e) { return { md, decisions: {}, error: `${cfg.name} could not be read: ${e instanceof Error ? e.message : String(e)}` }; }
}
