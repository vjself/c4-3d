// Put the export build's script and styles inside its index.html, so it is a single file.
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const dir = 'dist/export', file = join(dir, 'index.html');
let html = readFileSync(file, 'utf8');
html = html.replace(/<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/, (_, src) =>
  `<script type="module">${readFileSync(join(dir, src), 'utf8').replaceAll('</script', '<\\/script')}</script>`);
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/, (_, href) => `<style>${readFileSync(join(dir, href), 'utf8')}</style>`);
if (/src="\.\/|href="\.\/assets/.test(html)) throw new Error('export build still points at other files');
rmSync(join(dir, 'assets'), { recursive: true, force: true });
writeFileSync(join(dir, 'template.html'), html);
rmSync(file);
console.log(`export template: ${(html.length / 1e6).toFixed(1)} MB`);
