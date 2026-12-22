// Tiny static server for local play: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = normalize(join(fileURLToPath(import.meta.url), '../..')), port = +process.argv[2] || 5190;
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
createServer(async (q, r) => {
  try { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = normalize(join(root, p.endsWith('/') ? p + 'index.html' : p)); if (!f.startsWith(root + sep) && f !== root) throw 0; const b = await readFile(f); r.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch { r.writeHead(404); r.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
