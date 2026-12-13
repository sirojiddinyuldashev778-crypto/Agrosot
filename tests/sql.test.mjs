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

test('kirim-chiqim: xarajat, boshqa kirim, foyda, ruxsatlar', async () => {
  const db = await makeDb();
  const tok = (await rpc(db, 'agro_setup', { p_phone: '901234567', p_name: 'Ega', p_password: 'parol123' })).body.token;
  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'template', p_body: {} });
  const st = (await rpc(db, 'agro_state', { p_token: tok })).body, today = st.today, s1 = st.sorts[0];
  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sort_save', p_body: { id: s1.id, price: 10000 } });
  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'sale_create', p_body: { id: crypto.randomUUID(), items: [{ sid: s1.id, kg: 100 }] } });
  const cash = b => rpc(db, 'agro_cash_command', { p_token: tok, p_cmd: 'cash_create', p_body: b });
  const e1 = { id: crypto.randomUUID(), kind: 'out', category: "O'g'it", amount: 250000, note: 'karbamid' };
  assert.equal(Number((await cash(e1)).body.cash.amount), 250000);
  assert.equal((await cash(e1)).body.duplicate, true, 'takror yozilmaydi');
  await cash({ id: crypto.randomUUID(), kind: 'out', category: 'Ish haqi', amount: 300000 });
  await cash({ id: crypto.randomUUID(), kind: 'in', category: 'Boshqa', amount: 50000 });
  assert.equal((await cash({ id: crypto.randomUUID(), kind: 'out', category: 'Gaz', amount: -5 })).body.message, 'BAD_AMOUNT');
  assert.equal((await cash({ id: crypto.randomUUID(), kind: 'out', category: '', amount: 5 })).body.message, 'BAD_CATEGORY');
  assert.equal((await cash({ id: crypto.randomUUID(), kind: 'x', category: 'Gaz', amount: 5 })).body.message, 'BAD_REQUEST');
  assert.equal((await cash({ id: crypto.randomUUID(), kind: 'out', category: 'Gaz', amount: 5, day: '2000-01-01' })).body.message, 'BAD_DAY');
  assert.equal((await db.query('select count(*)::int c from agro.cash')).rows[0].c, 3, 'xatolar yozilmasligi kerak');
  let rep = (await rpc(db, 'agro_report', { p_token: tok, p_from: today, p_to: today })).body;
  assert.equal(Number(rep.total), 1000000); assert.equal(Number(rep.expense), 550000);
  assert.equal(Number(rep.other_in), 50000); assert.equal(Number(rep.profit), 500000);
  assert.equal(rep.cats.length, 3); assert.equal(Number(rep.days[0].out), 550000);
  // kecha uchun yozish
  const y = (await db.query("select (agro.local_day(now()) - 1)::text d")).rows[0].d;
  await cash({ id: crypto.randomUUID(), kind: 'out', category: 'Svet', amount: 100000, day: y });
  assert.equal((await rpc(db, 'agro_cash', { p_token: tok, p_day: y })).body.length, 1);
  // bekor qilish
  await rpc(db, 'agro_cash_command', { p_token: tok, p_cmd: 'cash_cancel', p_body: { id: e1.id } });
  rep = (await rpc(db, 'agro_report', { p_token: tok, p_from: today, p_to: today })).body;
  assert.equal(Number(rep.expense), 300000); assert.equal(Number(rep.profit), 750000);
  // sotuvchi: o'zinikini ko'radi, hisobot yo'q, egasi yozganini bekor qila olmaydi
  await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'user_save', p_body: { phone: '911112233', name: 'Ali', password: 'sotuv12' } });
  const stok = (await rpc(db, 'agro_login', { p_phone: '911112233', p_password: 'sotuv12' })).body.token;
  const mine = crypto.randomUUID();
  await rpc(db, 'agro_cash_command', { p_token: stok, p_cmd: 'cash_create', p_body: { id: mine, kind: 'out', category: 'Transport', amount: 20000 } });
  assert.equal((await rpc(db, 'agro_cash', { p_token: stok, p_day: today })).body.length, 1);
  assert.equal((await rpc(db, 'agro_cash', { p_token: tok, p_day: today })).body.length, 4);
  assert.equal((await rpc(db, 'agro_report', { p_token: stok, p_from: today, p_to: today })).body.message, 'FORBIDDEN');
  const other = (await db.query("select id from agro.cash where category = 'Ish haqi'")).rows[0].id;
  assert.equal((await rpc(db, 'agro_cash_command', { p_token: stok, p_cmd: 'cash_cancel', p_body: { id: other } })).body.message, 'FORBIDDEN');
  assert.equal((await rpc(db, 'agro_cash_command', { p_token: stok, p_cmd: 'cash_cancel', p_body: { id: mine } })).body.cash.status, 'cancelled');
});

test('rollar: egasi boshqani egasi qiladi, o\'zini o\'zgartira olmaydi', async () => {
  const db = await makeDb();
  const tok = (await rpc(db, 'agro_setup', { p_phone: '901234567', p_name: 'Ega', p_password: 'parol123' })).body.token;
  const uid = (await rpc(db, 'agro_command', { p_token: tok, p_cmd: 'user_save', p_body: { phone: '911112233', name: 'Bosh', password: 'sotuv12' } })).body.id;
  const stok = (await rpc(db, 'agro_login', { p_phone: '911112233', p_password: 'sotuv12' })).body.token;
  const today = (await rpc(db, 'agro_state', { p_token: tok })).body.today;
  assert.equal((await rpc(db, 'agro_report', { p_token: stok, p_from: today, p_to: today })).body.message, 'FORBIDDEN');
  assert.equal((await rpc(db, 'agro_admin_command', { p_token: stok, p_cmd: 'user_role', p_body: { id: uid, role: 'owner' } })).body.message, 'FORBIDDEN', 'sotuvchi o\'zini egasi qila olmaydi');
  assert.equal((await rpc(db, 'agro_admin_command', { p_token: tok, p_cmd: 'user_role', p_body: { id: uid, role: 'owner' } })).body.role, 'owner');
  assert.ok((await rpc(db, 'agro_report', { p_token: stok, p_from: today, p_to: today })).body.from, 'yangi egasi hisobotni ko\'radi');
  const me = (await rpc(db, 'agro_state', { p_token: tok })).body.me.id;
  assert.equal((await rpc(db, 'agro_admin_command', { p_token: tok, p_cmd: 'user_role', p_body: { id: me, role: 'seller' } })).body.message, 'FORBIDDEN');
  assert.equal((await rpc(db, 'agro_admin_command', { p_token: tok, p_cmd: 'user_role', p_body: { id: uid, role: 'boss' } })).body.message, 'BAD_REQUEST');
});
