import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { RootContent } from 'mdast';
import type { Diagnostic, InputFile, Note } from './types';

export interface Block { code: string; line: number }
export const MAX_FILE_CHARS = 2_000_000;

/** Pull the Mermaid C4 blocks and the prose out of one Markdown file. */
export function extract(file: InputFile): { blocks: Block[]; notes: Note[]; diagnostics: Diagnostic[] } {
  const blocks: Block[] = [], notes: Note[] = [], diagnostics: Diagnostic[] = [];
  if (file.text.length > MAX_FILE_CHARS) {
    diagnostics.push({ severity: 'error', message: 'File is too large (limit 2 MB)', file: file.name, line: 1 });
    return { blocks, notes, diagnostics };
  }
  const slice = (n: RootContent | { position?: RootContent['position'] }) =>
    file.text.slice(n.position?.start.offset ?? 0, n.position?.end.offset ?? 0);
  for (const node of unified().use(remarkParse).use(remarkGfm).parse(file.text).children) {
    if (node.type === 'code') {
      const line = (node.position?.start.line ?? 0) + 1;
      const lang = node.lang?.toLowerCase() ?? '';
      if (lang === 'mermaid') {
        const head = node.value.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n').map(s => s.trim()).find(s => s && !s.startsWith('%%')) ?? '';
        if (/^C4(Context|Container|Component|Dynamic)\b/.test(head)) blocks.push({ code: node.value, line });
        else diagnostics.push({ severity: 'info', message: `Skipped Mermaid "${head.split(/\s/)[0]}" diagram: not supported yet`, file: file.name, line });
      } else if (lang === 'plantuml' || lang === 'puml') {
        diagnostics.push({ severity: 'info', message: 'Skipped PlantUML diagram: not supported yet', file: file.name, line });
      }
    } else if (node.type === 'list') {
      for (const item of node.children) notes.push({ file: file.name, text: slice(item).replace(/^[-*+]\s+|^\d+[.)]\s+/, '').replace(/\n {1,3}/g, '\n') });
    } else if (node.type === 'paragraph' || node.type === 'blockquote') {
      notes.push({ file: file.name, text: slice(node) });
    }
  }
  return { blocks, notes, diagnostics };
}
