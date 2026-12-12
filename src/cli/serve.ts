import { createServer, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, watch, type FSWatcher } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { spawn } from 'node:child_process';
import type { InputFile } from '../core/types';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

export interface ServeOptions { appDir: string; port: number; open: boolean; read: () => InputFile[]; roots: string[] }

/** Serve the app on this computer only, with the files, and tell open pages when a file changes. */
export function serve(o: ServeOptions): Promise<string> {
  const clients = new Set<ServerResponse>();
  // Read on every page load: a rebuild while this runs renames the scripts the page must ask for.
  const index = () => readFileSync(join(o.appDir, 'index.html'), 'utf8')
    .replace('<head>', '<head><script>window.__C4__={"mode":"serve"}</script>');
  let port = 0;
  const server = createServer((req, res) => {
    // Only answer pages that are really on this computer, so no other website can read the files.
    if (!/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(req.headers.host ?? '') || req.headers.host!.split(':').pop() !== String(port)) {
      res.writeHead(403).end('Forbidden'); return;
    }
    const url = new URL(req.url ?? '/', 'http://x');
    res.setHeader('Cache-Control', 'no-store');
    if (url.pathname === '/' || url.pathname === '/index.html') { res.writeHead(200, { 'Content-Type': TYPES['.html'] }).end(index()); return; }
    if (url.pathname === '/api/files') {
      try { res.writeHead(200, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(o.read())); } catch (e) { res.writeHead(500).end(String(e)); }
      return;
    }
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' }).write(': connected\n\n');
      clients.add(res); req.on('close', () => clients.delete(res));
      return;
    }
    const file = normalize(join(o.appDir, decodeURIComponent(url.pathname)));
    if (!file.startsWith(o.appDir + sep) || !existsSync(file)) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  // Saving often fires several events at once; wait for them to settle.
  let timer: NodeJS.Timeout | undefined;
  const changed = (name: string | null) => {
    if (name && !/\.(md|markdown|mmd|json)$/i.test(name)) return;
    clearTimeout(timer);
    timer = setTimeout(() => { for (const c of clients) c.write('event: change\ndata: {}\n\n'); }, 150);
  };
  const watchers: FSWatcher[] = o.roots.map(r => watch(r, { recursive: true }, (_, name) => changed(name)));
  const stop = () => { watchers.forEach(w => w.close()); server.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(o.port, '127.0.0.1', () => {
      port = (server.address() as { port: number }).port;
      const url = `http://localhost:${port}/`;
      if (o.open) openBrowser(url);
      ok(url);
    });
  });
}

function openBrowser(url: string) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  spawn(cmd, args as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}
