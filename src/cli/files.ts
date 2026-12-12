import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { CONFIG_NAME } from '../core/build';
import { MAX_FILE_CHARS } from '../core/extract';
import type { InputFile } from '../core/types';

const isInput = (name: string) => /\.(md|markdown|mmd)$/i.test(name) || basename(name) === CONFIG_NAME;
const SKIP = new Set(['node_modules', 'dist', 'build']);

/**
 * Read the Markdown files under each path. Names are "folder/file.md", relative to the parent of the
 * folder given; saved "same thing?" answers in c4-3d.json are keyed by them.
 */
export function collect(paths: string[]): { files: InputFile[]; roots: string[]; missing: string[] } {
  const files: InputFile[] = [], missing: string[] = [], roots: string[] = [], seen = new Set<string>();
  const read = (full: string, name: string) => {
    if (seen.has(full)) return;
    seen.add(full);
    const text = readFileSync(full, 'utf8').slice(0, MAX_FILE_CHARS + 1);
    files.push({ name: name.split('\\').join('/'), text: extname(full).toLowerCase() === '.mmd' ? '```mermaid\n' + text + '\n```' : text });
  };
  const walk = (dir: string, base: string) => {
    for (const d of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (d.name.startsWith('.') || SKIP.has(d.name)) continue;
      const full = join(dir, d.name);
      if (d.isDirectory()) walk(full, base);
      else if (d.isFile() && isInput(d.name)) read(full, relative(base, full));
    }
  };
  for (const p of paths) {
    const full = resolve(p);
    let st;
    try { st = statSync(full); } catch { missing.push(p); continue; }
    roots.push(full);
    if (st.isDirectory()) walk(full, dirname(full));
    else read(full, basename(full));
  }
  return { files, roots, missing };
}
