import { runChecks, linkCounts } from '../core/checks';
import { ancestors } from '../core/query';
import type { Workspace } from '../core/types';

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number) => (s: string) => color ? `\x1b[${code}m${s}\x1b[0m` : s;
const red = paint(31), yellow = paint(33), dim = paint(2), bold = paint(1);
const tag = (level: string) => level === 'error' ? red('error  ') : level === 'warning' ? yellow('warning') : dim('note   ');

export interface CheckResult { errors: number; warnings: number; notes: number; text: string; json: object }

/** Everything the app's Messages, Checks and "Same thing?" sections would show. */
export function checkReport(ws: Workspace): CheckResult {
  const checks = runChecks(ws), lines: string[] = [];
  const messages = ws.diagnostics.map(d => ({ ...d, level: d.severity === 'info' ? 'note' : d.severity }));
  const count = (l: string) => messages.filter(m => m.level === l).length + checks.filter(c => c.level === l).length;
  const errors = count('error'), warnings = count('warning'), notes = count('note') + ws.suggestions.length;
  if (messages.length) {
    lines.push(bold('Messages'));
    for (const m of messages) lines.push(`  ${tag(m.level)}  ${m.message}  ${dim(`${m.file}:${m.line}`)}`);
  }
  if (checks.length) {
    lines.push(bold('Checks'));
    for (const c of checks) {
      lines.push(`  ${tag(c.level)}  ${c.title}`);
      for (const l of c.lines.slice(0, 12)) lines.push(dim(`             ${l}`));
      if (c.lines.length > 12) lines.push(dim(`             and ${c.lines.length - 12} more`));
    }
  }
  if (ws.suggestions.length) {
    lines.push(bold('Same thing?'), dim('  Answer in the 3D view (c4-3d open), then save c4-3d.json next to the files.'));
    for (const s of ws.suggestions) lines.push(`  ${tag('note')}  ${s.aLabel} and ${s.bLabel}: ${s.reason}`, dim(`             ${s.aWhere}  ·  ${s.bWhere}`));
  }
  lines.push('', `${ws.diagrams.length} diagrams, ${ws.elements.size} elements. ${errors ? red(`${errors} errors`) : '0 errors'}, ${warnings ? yellow(`${warnings} warnings`) : '0 warnings'}, ${notes} notes.`);
  return {
    errors, warnings, notes, text: lines.join('\n'),
    json: { summary: { diagrams: ws.diagrams.length, elements: ws.elements.size, errors, warnings, notes }, messages, checks: checks.map(({ id: _, ...c }) => c), suggestions: ws.suggestions.map(s => ({ a: s.aLabel, b: s.bLabel, aWhere: s.aWhere, bWhere: s.bWhere, reason: s.reason })) },
  };
}

/** The app's Busiest view as a table: most links first. */
export function statsReport(ws: Workspace, top: number, kind?: string): { text: string; json: object } {
  const counts = linkCounts(ws);
  const rows = [...ws.elements.values()].filter(e => !kind || e.kind === kind)
    .map(e => ({ name: e.name, kind: e.external ? `external ${e.kind}` : e.kind, links: counts.get(e.id) ?? 0, inside: ancestors(ws, e.id).map(a => ws.elements.get(a)!.name).reverse().join(' › ') }))
    .sort((a, b) => b.links - a.links || a.name.localeCompare(b.name)).slice(0, top);
  const w = Math.max(4, ...rows.map(r => r.name.length)), k = Math.max(4, ...rows.map(r => r.kind.length));
  const text = [bold(`${'Links'.padStart(5)}  ${'Name'.padEnd(w)}  ${'Kind'.padEnd(k)}  Inside`),
    ...rows.map(r => `${String(r.links).padStart(5)}  ${r.name.padEnd(w)}  ${r.kind.padEnd(k)}  ${dim(r.inside)}`)].join('\n');
  return { text, json: rows };
}
