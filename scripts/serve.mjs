// Minimal static server for app/, mounted under /lune/ like on GitHub Pages.
// Usage: node scripts/serve.mjs [port]   → http://127.0.0.1:<port>/lune/
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
export const BASE = '/lune/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Starts the server on 127.0.0.1. Port 0 picks a free port. Resolves to { url, port, close, log }.
 * `log` lists { url, headers } of everything received, with the browser's own requests, which
 * the page cannot see. While `down(true)`, every request is logged, then cut without an answer.
 */
export function startServer(port = 0, root = ROOT, base = BASE) {
  const log = [];
  let isDown = false;
  const server = http.createServer(async (req, res) => {
    try {
      log.push({ url: req.url, headers: req.headers });
      if (isDown) {
        req.socket.destroy();
        return;
      }
      const { pathname } = new URL(req.url, 'http://127.0.0.1');
      if (!pathname.startsWith(base)) {
        res.writeHead(404).end('not found');
        return;
      }
      let rel = decodeURIComponent(pathname.slice(base.length));
      if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      const file = path.resolve(root, rel);
      if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        // As GitHub Pages does.
        'Cache-Control': 'max-age=600',
        Vary: 'Accept-Encoding',
      });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const actual = server.address().port;
      resolve({
        port: actual,
        log,
        down: (value) => { isDown = value; },
        origin: `http://127.0.0.1:${actual}`,
        url: `http://127.0.0.1:${actual}${base}`,
        close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
      });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await startServer(Number(process.argv[2] ?? 4173));
  console.log(`Lune: ${s.url}`);
}
