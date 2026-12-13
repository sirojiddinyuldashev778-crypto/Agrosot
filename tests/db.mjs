import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
export async function makeDb() {
  const db = new PGlite({ extensions: { pgcrypto } });
  for (const f of ['001_agrosot.sql', '002_kassa.sql', '003_rollar.sql', '004_uzoq_sessiya.sql']) await db.exec(readFileSync(new URL('../sql/' + f, import.meta.url), 'utf8'));
  return db;
}
// PostgREST-ga o'xshash RPC: /rest/v1/rpc/<fn> body {p_x: ...}
export async function rpc(db, fn, args) {
  const names = Object.keys(args);
  const sql = `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(',')}) as r`;
  try {
    const r = await db.query(sql, names.map(n => typeof args[n] === 'object' && args[n] !== null ? JSON.stringify(args[n]) : args[n]));
    return { status: 200, body: r.rows[0].r };
  } catch (e) {
    return { status: 400, body: { code: e.code || 'P0001', message: e.message } };
  }
}
