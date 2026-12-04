import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildWorkspace, splitConfig } from '../core/build';
import { collect } from './files';
import { checkReport, statsReport } from './report';
import { serve } from './serve';

const HELP = `c4-3d: explore Mermaid C4 diagrams in Markdown files in 3D.

Usage
  c4-3d [open] [paths...]       Open the 3D view in your browser. It updates when you save a file.
  c4-3d check [paths...]        List errors, checks and possible duplicates.
  c4-3d stats [paths...]        List the elements with the most links.
  c4-3d export [paths...] -o model.html
                                Save the 3D view as one HTML file that works without this tool.

Paths are folders or files (.md, .markdown, .mmd). The default is the current folder.
A c4-3d.json among them holds your answers to "same thing?" questions.

Options
  --port <n>      open: port to use (default: any free port)
  --no-open       open: do not start the browser
  --json          check, stats: print JSON
  --strict        check: also fail on warnings
  --top <n>       stats: how many to list (default 15)
  --kind <kind>   stats: only person, system, container or component
  -o, --out <f>   export: file to write
  -h, --help      show this help

check exits with 1 when there are errors (or warnings, with --strict), so it can run in CI.`;

const here = dirname(fileURLToPath(import.meta.url));
const COMMANDS = ['open', 'check', 'stats', 'export'];

function fail(msg: string, code = 2): never { console.error(`c4-3d: ${msg}`); process.exit(code); }

async function main() {
  let a;
  try {
    a = parseArgs({ allowPositionals: true, options: {
      port: { type: 'string' }, 'no-open': { type: 'boolean' }, json: { type: 'boolean' }, strict: { type: 'boolean' },
      top: { type: 'string' }, kind: { type: 'string' }, out: { type: 'string', short: 'o' }, help: { type: 'boolean', short: 'h' },
    } });
  } catch (e) { fail(`${e instanceof Error ? e.message : String(e)}\nRun c4-3d --help for usage.`); }
  if (a.values.help) { console.log(HELP); return; }
  const [first, ...rest] = a.positionals, command = COMMANDS.includes(first ?? '') ? first! : 'open';
  const paths = (COMMANDS.includes(first ?? '') ? rest : a.positionals).length ? (COMMANDS.includes(first ?? '') ? rest : a.positionals) : ['.'];

  const load = () => {
    const { files, roots, missing } = collect(paths);
    if (missing.length) fail(`not found: ${missing.join(', ')}`);
    return { files, roots };
  };
  const workspace = () => {
    const { md, decisions, error } = splitConfig(load().files), ws = buildWorkspace(md, decisions);
    if (error) ws.diagnostics.unshift({ severity: 'error', message: error, file: 'c4-3d.json', line: 1 });
    if (!ws.diagrams.length) fail(`no Mermaid C4 diagrams found in ${paths.join(', ')}`, 1);
    return ws;
  };

  if (command === 'check') {
    const r = checkReport(workspace());
    console.log(a.values.json ? JSON.stringify(r.json, null, 2) : r.text);
    process.exitCode = r.errors || (a.values.strict && r.warnings) ? 1 : 0;
  } else if (command === 'stats') {
    const top = a.values.top ? Number(a.values.top) : 15;
    if (!Number.isInteger(top) || top < 1) fail('--top needs a whole number above 0');
    const kind = a.values.kind;
    if (kind && !['person', 'system', 'container', 'component'].includes(kind)) fail('--kind must be person, system, container or component');
    const r = statsReport(workspace(), top, kind);
    console.log(a.values.json ? JSON.stringify(r.json, null, 2) : r.text);
  } else if (command === 'export') {
    if (!a.values.out) fail('export needs -o <file.html>');
    workspace();
    const template = readFileSync(join(here, '../export/template.html'), 'utf8');
    // Inside a <script>, "<" must be escaped so the files cannot end it early.
    const data = JSON.stringify({ mode: 'export', files: load().files }).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, c => `\\u${c.charCodeAt(0).toString(16)}`);
    const out = resolve(a.values.out);
    writeFileSync(out, template.replace('<head>', () => `<head><script>window.__C4__=${data}</script>`));
    console.log(`Saved ${out}`);
  } else {
    const port = a.values.port ? Number(a.values.port) : 0;
    if (!Number.isInteger(port) || port < 0 || port > 65535) fail('--port needs a number from 0 to 65535');
    const ws = workspace(), { roots } = load();
    const url = await serve({ appDir: join(here, '../app'), port, open: !a.values['no-open'], roots, read: () => load().files })
      .catch((e: NodeJS.ErrnoException) => fail(e.code === 'EADDRINUSE' ? `port ${port} is in use` : String(e)));
    console.log(`Showing ${ws.diagrams.length} diagrams from ${paths.join(', ')} at ${url}\nUpdates when you save a file. Press Ctrl+C to stop.`);
  }
}
void main();
