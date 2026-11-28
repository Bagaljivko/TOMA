// Tiny static server for tests (no dependencies). serve(dir) → Promise<server>; base URL http://127.0.0.1:<port>/TOMA/
// srv.swSuffix = '...' makes sw.js differ (= a new release) for the update test.
// srv.dir can be switched while running (an old build first, then the new one at the same address = a real update).
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
export function serve(dir, prefix = '/TOMA') {
  return new Promise((res) => {
    const srv = createServer((req, rsp) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (!p.startsWith(prefix)) { rsp.writeHead(404); rsp.end(); return; }
      p = p.slice(prefix.length) || '/'; if (p.endsWith('/')) p += 'index.html';
      try { let buf = readFileSync(join(srv.dir, p)); if (p === '/sw.js' && srv.swSuffix) buf = Buffer.concat([buf, Buffer.from(srv.swSuffix)]); /* tests: simulate a new release */ rsp.writeHead(200, { 'content-type': TYPES[p.slice(p.lastIndexOf('.'))] || 'application/octet-stream', 'cache-control': 'no-store' }); rsp.end(buf); }
      catch { rsp.writeHead(404); rsp.end('not found'); }
    });
    srv.dir = dir;
    srv.listen(0, '127.0.0.1', () => { srv.base = `http://127.0.0.1:${srv.address().port}${prefix}/`; res(srv); });
  });
}
