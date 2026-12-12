import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, rpc } from './db.mjs';

test('setup, login, sotuv, bekor qilish, hisobot', async () => {
  const db = await makeDb();
  assert.equal((await rpc(db, 'agro_status', {})).body.needs_setup, true);
  const s = await rpc(db, 'agro_setup', { p_phone: '90 123 45 67', p_name: 'Sirojiddin', p_password: 'parol123' });
  const tok = s.body.token; assert.equal(tok.length, 64);
  assert.equal((await rpc(db, 'agro_setup', { p_phone: '901111111', p_name: 'X', p_password: 'parol123' })).body.message, 'ALREADY_SET_UP');
  assert.equal((await rpc(db, 'agro_login', { p_phone: '+998901234567', p_password: 'xato' })).body.error, 'LOGIN_FAILED');
  assert.ok((await rpc(db, 'agro_login', { p_phone: '+998 90 123 45 67', p_password: 'parol123' })).body.token);
  assert.equal((await rpc(db, 'agro_state', { p_token: 'a'.repeat(64) })).body.message, 'SIGN_IN_REQUIRED');

  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'template', p_body: {} });
  let st = (await rpc(db, 'agro_state', { p_token: tok })).body;
  assert.equal(st.products.length, 2); assert.equal(st.sorts.length, 10);
  const [s1, s2] = st.sorts;
  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sort_save', p_body: { id: s1.id, price: 14000 } });
  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sort_save', p_body: { id: s2.id, price: 11000 } });

  const id = crypto.randomUUID();
  const body = { id, items: [{ sid: s1.id, kg: 120 }, { sid: s2.id, kg: 60.5, price: 10000 }] };
  const r = await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sale_create', p_body: body });
  assert.equal(Number(r.body.sale.total), 120 * 14000 + 605000);
  // takror yuborilsa ikki marta yozilmaydi
  const r2 = await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sale_create', p_body: body });
  assert.equal(r2.body.duplicate, true);
  // narx o'zgarsa eski sotuv o'zgarmaydi
  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sort_save', p_body: { id: s1.id, price: 15000 } });
  const today = st.today;
  let rep = (await rpc(db, 'agro_report', { p_token: tok, p_from: today, p_to: today })).body;
  assert.equal(Number(rep.total), 2285000); assert.equal(rep.count, 1); assert.equal(rep.sorts.length, 2);
  const bad = await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sale_create', p_body: { id: crypto.randomUUID(), items: [{ sid: s1.id, kg: -1 }] } });
  assert.equal(bad.body.message, 'BAD_KG');
  assert.equal((await db.query('select count(*)::int c from agro.sales')).rows[0].c, 1, 'xato sotuv yozilmasligi kerak');

  // sotuvchi
  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'user_save', p_body: { phone: '911112233', name: 'Ali', password: 'sotuv12' } });
  const stok = (await rpc(db, 'agro_login', { p_phone: '911112233', p_password: 'sotuv12' })).body.token;
  assert.equal((await rpc(db, 'agro_command', { p_token: stok, p_cmd: 'sort_save', p_body: { id: s1.id, price: 1 } })).body.message, 'FORBIDDEN');
  assert.equal((await rpc(db, 'agro_report', { p_token: stok, p_from: today, p_to: today })).body.message, 'FORBIDDEN');
  assert.equal((await rpc(db, 'agro_command', { p_token: stok, p_cmd: 'sale_cancel', p_body: { id } })).body.message, 'FORBIDDEN');
  assert.deepEqual((await rpc(db, 'agro_sales', { p_token: stok, p_day: today })).body, []);

  const c = await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sale_cancel', p_body: { id } });
  assert.equal(c.body.sale.status, 'cancelled');
  rep = (await rpc(db, 'agro_report', { p_token: tok, p_from: today, p_to: today })).body;
  assert.equal(Number(rep.total), 0); assert.equal(rep.cancelled, 1);
  assert.equal((await rpc(db, 'agro_sales', { p_token: tok, p_day: today })).body.length, 1, 'bekor qilingan ham tarixda qoladi');

  // 5 marta xato parol -> qulf
  for (let i = 0; i < 5; i++) await rpc(db, 'agro_login', { p_phone: '911112233', p_password: 'xato' });
  assert.equal((await rpc(db, 'agro_login', { p_phone: '911112233', p_password: 'sotuv12' })).body.message, 'LOCKED');
  await rpc(db, 'agro_logout', { p_token: tok });
  assert.equal((await rpc(db, 'agro_state', { p_token: tok })).body.message, 'SIGN_IN_REQUIRED');
});
