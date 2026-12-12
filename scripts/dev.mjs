// Mahalliy sinov serveri: Worker kodini + xotiradagi PostgreSQL (PGlite) bilan ishga tushiradi.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import worker from '../src/worker.mjs';
import { makeDb, rpc } from '../tests/db.mjs';

const db = await makeDb();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const env = {
  SUPABASE_URL: 'http://pg', SUPABASE_KEY: 'test',
  ASSETS: { async fetch(req) {
    let p = new URL(req.url).pathname; if (p === '/') p = '/index.html';
    try { const b = await readFile(join(process.cwd(), 'public', p.replace(/\.\./g, ''))); return new Response(b, { headers: { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' } }); }
    catch { return new Response('Not found', { status: 404 }); }
  } }
};
globalThis.__offline = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('http://pg/rest/v1/rpc/')) {
    if (globalThis.__offline) throw new TypeError('down');
    const fn = String(url).split('/').pop();
    const r = await rpc(db, fn, JSON.parse(init.body));
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  }
  return realFetch(url, init);
};
const port = Number(process.env.PORT || 8788);
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request('http://localhost:' + port + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), env);
  const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
  const sc = r.headers.getSetCookie(); if (sc.length) h['set-cookie'] = sc;
  res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, () => console.log('AgroSot: http://localhost:' + port));
