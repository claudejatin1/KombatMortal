// Dreadoath server: serves the game and hosts online matches from one small Node process.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MultiplayerServer } from './MultiplayerServer.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'frontend');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.prop': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8' };
const ZIP = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.bin', '.prop', '.txt']);

/** static files with compression, ETags and a small in-memory cache */
function files() {
  const cache = new Map(); return (req, res) => {
    let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; } if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, path.normalize(p)); if (!f.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    fs.stat(f, (e, st) => { if (e || !st.isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; } const ext = path.extname(f), tag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`, head = { 'content-type': TYPES[ext] || 'application/octet-stream', etag: tag, 'cache-control': /\/assets\/|\/vendor\//.test(p) ? 'public, max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff', vary: 'accept-encoding' }; if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return; }
      const enc = ZIP.has(ext) ? (/\bbr\b/.test(req.headers['accept-encoding'] || '') ? 'br' : /\bgzip\b/.test(req.headers['accept-encoding'] || '') ? 'gzip' : null) : null; const send = (b) => { if (enc) head['content-encoding'] = enc; head['content-length'] = b.length; res.writeHead(200, head); res.end(req.method === 'HEAD' ? undefined : b); }; const key = f + enc + tag, hit = cache.get(key); if (hit) { send(hit); return; } fs.readFile(f, (e2, b) => { if (e2) { res.writeHead(500).end(); return; } if (!enc) { send(b); return; } const done = (e3, z) => { if (e3) { res.writeHead(500).end(); return; } if (cache.size > 300) cache.clear(); cache.set(key, z); send(z); }; if (enc === 'br') zlib.brotliCompress(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }, done); else zlib.gzip(b, { level: 6 }, done); }); });
  };
}
export function start(o = {}) {
  const serve = files(); let mp; const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; if (u === '/healthz') { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }).end(JSON.stringify({ ok: true, ...mp.stats() })); return; } if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; } serve(req, res); });
  mp = new MultiplayerServer(server, { log: o.quiet ? () => {} : (...a) => console.log(new Date().toISOString(), ...a), origins: (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()), ...o }); return new Promise((ok) => server.listen(o.port ?? (+process.env.PORT || 3000), o.host || '0.0.0.0', () => ok({ server, mp, port: server.address().port, close: () => { mp.close(); server.close(); } })));
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { const s = await start(); console.log(`Dreadoath is running on http://localhost:${s.port}`); const bye = () => { s.close(); setTimeout(() => process.exit(0), 300).unref(); }; process.on('SIGTERM', bye); process.on('SIGINT', bye); }
