import type { Diagnostic, Kind, RawDiagram, RawElement, Shape } from './types';

const ELEMENT = /^(Person|System|Container|Component)(Db|Queue)?(_Ext)?$/;
const REL = /^(Rel|BiRel|Rel_Back|Rel_Neighbor|Rel_Back_Neighbor|Rel_[UDLR]|Rel_(Up|Down|Left|Right)|RelIndex)$/;
const BOUNDARY = /^(Enterprise_|System_|Container_)?Boundary$/;
const IGNORED = /^(Update\w*|Lay_\w+|LAYOUT_\w+|SHOW_\w+|HIDE_\w+|AddElementTag|AddRelTag)$/;
const MAX_DEPTH = 20;

/** Split macro arguments on commas that are outside quotes and parentheses. */
export function splitArgs(s: string): { pos: string[]; named: Record<string, string> } {
  const parts: string[] = [];
  let cur = '', quoted = false, depth = 0;
  for (const c of s) {
    if (c === '"') quoted = !quoted;
    if (!quoted && c === '(') depth++;
    if (!quoted && c === ')') depth--;
    if (c === ',' && !quoted && depth === 0) { parts.push(cur); cur = ''; } else cur += c;
  }
  parts.push(cur);
  const pos: string[] = [], named: Record<string, string> = {};
  for (const raw of parts) {
    const p = raw.trim(), m = /^\$(\w+)\s*=\s*([\s\S]*)$/.exec(p);
    if (m) named[m[1]!] = clean(m[2]!); else pos.push(clean(p));
  }
  return { pos, named };
}
const clean = (s: string) => s.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/<br\s*\/?>/gi, ' ').replace(/#quot;/g, '"').replace(/\s+/g, ' ').trim();

function closeParen(s: string): number {
  let q = false, d = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') q = !q;
    else if (!q && c === '(') d++;
    else if (!q && c === ')' && --d === 0) return i;
  }
  return -1;
}

export function parseDiagram(code: string, file: string, startLine: number): { diagram: RawDiagram; diagnostics: Diagnostic[] } {
  const id = `${file}:${startLine}`;
  const diagram: RawDiagram = { id, title: '', file, line: startLine, type: '', elements: [], rels: [] };
  const diagnostics: Diagnostic[] = [];
  const seen = new Map<string, RawElement>();
  const stack: (RawElement | null)[] = [];
  let pending: RawElement | null | undefined;
  const lines = code.split('\n');
  const warn = (i: number, message: string, severity: Diagnostic['severity'] = 'error') =>
    diagnostics.push({ severity, message, file, line: startLine + i });
  const push = (b: RawElement | null, i: number) => { if (stack.length < MAX_DEPTH) stack.push(b); else { stack.push(null); warn(i, 'Boundaries are nested too deeply'); } };

  let i = 0;
  if (lines[0]?.trim() === '---') { i = 1; while (i < lines.length && lines[i]!.trim() !== '---') i++; i++; }
  for (; i < lines.length; i++) {
    let s = lines[i]!.trim();
    const at = i;
    if (!s || s.startsWith('%%')) continue;
    if (/^C4\w+$/.test(s)) { diagram.type = s; continue; }
    const t = /^title\s+(.*)$/.exec(s);
    if (t) { diagram.title = t[1]!; continue; }
    if (/^(acc(Title|Descr)\b|direction\b)/.test(s)) continue;
    if (s === '{') { push(pending ?? null, at); pending = undefined; continue; }
    if (/^}+$/.test(s)) { for (const _ of s) { if (stack.length) stack.pop(); else warn(at, 'Unexpected "}"'); } continue; }
    const m = /^(\w+)\s*\(/.exec(s);
    if (!m) { warn(at, `Could not read: ${s.slice(0, 60)}`); continue; }
    // A call may span lines; stop if the next line starts a new call.
    while (closeParen(s) < 0 && i + 1 < lines.length && i - at < 10 && !/^\s*(\w+\s*\(|})/.test(lines[i + 1]!)) s += ' ' + lines[++i]!.trim();
    const end = closeParen(s), macro = m[1]!;
    if (end < 0) { warn(at, `Missing closing bracket or quote: ${s.slice(0, 60)}`); if (BOUNDARY.test(macro) && s.endsWith('{')) push(null, at); continue; }
    const { pos, named } = splitArgs(s.slice(m[0].length, end));
    const tail = s.slice(end + 1).trim();
    const source = { file, line: startLine + at, diagramId: id };
    const parent = [...stack].reverse().find(Boolean) ?? undefined;
    const el = ELEMENT.exec(macro), bd = BOUNDARY.exec(macro);

    if (el || bd) {
      const alias = pos[0] ?? '';
      let raw: RawElement | null = null;
      if (!/^[\w.-]+$/.test(alias)) warn(at, `${macro} needs an alias`);
      else if (seen.has(alias)) { warn(at, `Alias "${alias}" is already used in this diagram`); if (bd) raw = seen.get(alias)!; }
      else {
        const hasTech = !!el && (el[1] === 'Container' || el[1] === 'Component');
        let kind: Kind = el ? el[1]!.toLowerCase() as Kind : 'boundary';
        if (bd) {
          const type = (bd[1] ?? pos[2] ?? named.type ?? '').toLowerCase().replace('_', '');
          if (type === 'system' || type === 'container') kind = type;
        }
        raw = {
          key: `${id}#${alias}`, alias, name: pos[1] || named.label || alias, kind, isBoundary: !!bd,
          shape: el?.[2] ? el[2].toLowerCase() as Shape : 'default', external: !!el?.[3],
          technology: (hasTech ? pos[2] : '') || named.techn || '',
          description: (el ? pos[hasTech ? 3 : 2] : '') || named.descr || '',
          parentKey: parent?.key, source,
        };
        seen.set(alias, raw); diagram.elements.push(raw);
      }
      if (bd) { if (tail.startsWith('{')) { push(raw, at); if (tail.endsWith('}')) stack.pop(); } else pending = raw; }
    } else if (REL.test(macro)) {
      const a = macro === 'RelIndex' ? pos.slice(1) : pos;
      if (!a[0] || !a[1]) { warn(at, `${macro} needs two aliases`); continue; }
      const back = macro.startsWith('Rel_Back');
      diagram.rels.push({ from: back ? a[1] : a[0], to: back ? a[0] : a[1], label: a[2] || named.label || '', technology: a[3] || named.techn || '', bidirectional: macro === 'BiRel', source });
    } else if (!IGNORED.test(macro)) warn(at, `Unknown item "${macro}" was skipped`, 'warning');
  }
  if (stack.length) warn(lines.length - 1, `${stack.length} boundary not closed with "}"`, 'warning');
  diagram.rels = diagram.rels.filter(r => {
    const missing = [r.from, r.to].filter(a => !seen.has(a));
    if (missing.length) diagnostics.push({ severity: 'error', message: `Relationship uses unknown alias: ${missing.join(', ')}`, file, line: r.source.line });
    return !missing.length;
  });
  if (!diagram.title) diagram.title = `${file} (${diagram.type})`;
  return { diagram, diagnostics };
}
