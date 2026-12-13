'use strict';
{
const MON = ['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentyabr','oktyabr','noyabr','dekabr'];
const WD = ['yakshanba','dushanba','seshanba','chorshanba','payshanba','juma','shanba'];
const PAL = ['#D9533B','#3E8E4F','#C9A44C','#8E5BB5','#D97A2B','#2F7FA8','#C2456E'];
const ERR = {
  LOGIN_FAILED: "Telefon raqam yoki parol noto'g'ri", LOCKED: "Ko'p marta xato kiritildi. 10 daqiqadan keyin urinib ko'ring",
  BAD_PHONE: "Telefon raqam noto'g'ri", WEAK_PASSWORD: "Parol kamida 6 belgidan iborat bo'lsin", PHONE_TAKEN: "Bu raqam allaqachon bor",
  FORBIDDEN: "Bu amal uchun ruxsat yo'q", SERVICE_UNAVAILABLE: "Server javob bermadi. Birozdan keyin urinib ko'ring",
  BAD_KG: "Kg noto'g'ri", BAD_PRICE: "Narx noto'g'ri", UNKNOWN_SORT: "Sort topilmadi, sahifani yangilang", EMPTY_SALE: "Hech narsa tanlanmagan",
  BAD_AMOUNT: "Summa noto'g'ri", BAD_CATEGORY: "Turini tanlang", BAD_DAY: "Sana noto'g'ri", BAD_REQUEST: "So'rov noto'g'ri. Sahifani yangilang",
  NET: "Internet yo'q", ALREADY_SET_UP: "Ilova allaqachon sozlangan. Kirish sahifasini oching"
};
const K = { state: 'agrosot.state.v1', queue: 'agrosot.queue.v1', cart: 'agrosot.cart.v1' };

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => { const v = Math.round(Number(n) || 0); return (v < 0 ? '-' : '') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
const fkg = n => { const r = Math.round((Number(n) || 0) * 10) / 10; const i = Math.trunc(r), d = Math.round(Math.abs(r - i) * 10); return fmt(i) + (d ? ',' + d : ''); };
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.').replace(/\s/g, '')); return isFinite(n) ? n : 0; };
const pad = n => String(n).padStart(2, '0');
const dayOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, k) => { const d = parseDay(s); d.setDate(d.getDate() + k); return dayOf(d); };
const longDay = s => { const d = parseDay(s); return d.getDate() + '-' + MON[d.getMonth()] + ', ' + WD[d.getDay()]; };
const shortDay = s => { const d = parseDay(s); return d.getDate() + '-' + MON[d.getMonth()]; };
const hm = ts => { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const today = () => dayOf(new Date());
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] % 16; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

/* ---------- server ---------- */
class ApiError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
async function api(path, body) {
  let res;
  try {
    res = await fetch(path, body === undefined ? { credentials: 'same-origin' } :
      { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new ApiError('NET', 0); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data.error === 'SIGN_IN_REQUIRED') { onSignedOut(); }
    throw new ApiError(data.error || 'SERVICE_UNAVAILABLE', res.status);
  }
  return data;
}
const errText = e => ERR[e?.code] || "Xatolik yuz berdi. Qayta urinib ko'ring";

/* ---------- holat ---------- */
let S = load(K.state, null);          // {me, products, sorts, users, today}
let queue = load(K.queue, []);        // yuborilmagan sotuvlar
let cart = load(K.cart, {});
let view = 'sotuv', curP = null, histDay = today(), per = 'bugun', rFrom = addDays(today(), -6), rTo = today();
let online = true;
const isOwner = () => S?.me?.role === 'owner';

function setState(st) { S = st; store(K.state, st); }
const products = () => (S?.products || []).filter(p => !p.hidden);
const sortsOf = pid => (S?.sorts || []).filter(s => s.pid === pid && !s.hidden);
const sortById = id => (S?.sorts || []).find(s => s.id === id);
const prodById = id => (S?.products || []).find(p => p.id === id);
const colorOf = (p, s) => {
  const base = /^#[0-9a-fA-F]{6}$/.test(p?.color || '') ? p.color : PAL[0];
  const t = Math.min(Math.max(0, (s?.order || 1) - 1) * 0.15, 0.6);
  const n = parseInt(base.slice(1), 16), f = c => Math.round(c + (235 - c) * t);
  return 'rgb(' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].join(',') + ')';
};

/* ---------- ekranlar ---------- */
const NAV_ALL = [
  ['sotuv', 'Sotuv', '<path d="M3 4h2l2.4 11h11l2-8H6.3"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>'],
  ['xarajat', 'Xarajat', '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><path d="M7 15h4"/>'],
  ['tarix', 'Tarix', '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'],
  ['hisobot', 'Hisobot', '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>', true],
  ['sozlama', 'Sozlamalar', '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>']
];
const TITLES = { sotuv: 'Sotuv', xarajat: 'Kirim-chiqim', narxlar: 'Narxlar', tarix: 'Tarix', hisobot: 'Hisobot', sozlama: 'Sozlamalar' };

function renderNav() {
  const items = NAV_ALL.filter(n => !n[3] || isOwner());
  const cur = view === 'narxlar' ? 'sozlama' : view;
  $('navIn').innerHTML = items.map(([k, l, ic]) => `<a href="#${k}" data-v="${k}"${k === cur ? ' aria-current="page"' : ''}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ic}</svg>${l}</a>`).join('');
  $('nav').hidden = false;
}

function paint(html) {
  const v = $('view'); v.innerHTML = html;
  v.querySelectorAll('[data-w]').forEach(el => { el.style.width = el.dataset.w + '%'; });
  v.querySelectorAll('[data-bg]').forEach(el => { el.style.background = el.dataset.bg; });
}

function render() {
  if (!S) return;
  $('ttl').textContent = TITLES[view];
  $('sub').textContent = longDay(today()) + (S.me ? ' · ' + S.me.name : '');
  renderNav();
  if (view === 'sotuv') { paint(vSotuv()); cartBar(); }
  else if (view === 'narxlar') paint(vNarx());
  else if (view === 'xarajat') { paint(vKassa()); loadKassa(); }
  else if (view === 'tarix') { paint(vTarixShell()); loadHistory(); }
  else if (view === 'hisobot') { paint(vReportShell()); loadReport(); }
  else if (view === 'sozlama') paint(vSettings());
  pill();
}

function pill() {
  const p = $('pill'); if (!S) { p.hidden = true; return; }
  p.hidden = false;
  const n = queue.length;
  p.className = 'pill ' + (n ? 'wait' : online ? 'ok' : 'off');
  p.textContent = n ? (online ? 'Yuborilmoqda · ' + n : 'Kutmoqda · ' + n) : online ? 'Sinxron ✓' : "Internet yo'q";
  p.dataset.state = n ? 'wait' : online ? 'ok' : 'off';
}
function pillInfo() {
  const n = queue.length;
  if (n) { toast(online ? `${n} ta yozuv yuborilmoqda…` : `${n} ta yozuv telefonda kutmoqda. Internet kelishi bilan o'zi yuboriladi`); flush(); }
  else toast(online ? "Hammasi serverga saqlangan" : "Internet yo'q. Yangi yozuvlar telefonda saqlanib turadi");
}

/* Sotuv (D: kassa) */
function vSotuv() {
  const ps = products();
  if (!ps.length) return isOwner()
    ? `<div class="empty"><b>Mahsulot yo'q</b>Pomidor va Bodring (1–5 sort) bilan boshlang yoki o'zingiz qo'shing.<p><button class="btn p w" data-a="tpl">Pomidor va Bodring qo'shish</button></p><a class="link" href="#narxlar">O'zim qo'shaman</a></div>`
    : `<div class="empty"><b>Mahsulot yo'q</b>Egasi Narxlar bo'limida mahsulot qo'shishi kerak.</div>`;
  const list = ps.map(p => `<p class="sec">${esc(p.name)}</p>` + (sortsOf(p.id).map(s => {
    const c = cart[s.id], kg = num(c?.kg), base = Number(s.price) || 0;
    return `<button class="lrow${kg > 0 ? ' on' : ''}" data-a="pick" data-id="${esc(s.id)}"><span class="dot" data-bg="${colorOf(p, s)}"></span>
      <span class="mid"><b>${esc(s.name)}</b><span class="${base ? '' : 'o'}">${base ? fmt(base) + " so'm/" + esc(s.unit || 'kg') : 'Narx yozilmagan'}</span></span>
      ${kg > 0 ? `<span class="kgb">${fkg(kg)} ${esc(s.unit || 'kg')}</span>` : '<span class="plus" aria-hidden="true">+</span>'}</button>`;
  }).join('') || `<p class="muted small">Sort yo'q</p>`)).join('');
  const L = cartLines();
  const rec = `<p class="sec">Chek</p>` + (L.length ? L.map(l => `<div class="ln"><button class="m" data-a="pick" data-id="${esc(l.sid)}"><b>${esc(prodById(l.s.pid)?.name || '')} ${esc(l.s.name)}</b>
      <span>${fkg(l.kg)} ${esc(l.s.unit || 'kg')} × ${l.price !== l.base ? `<s>${fmt(l.base)}</s> <span class="o">${fmt(l.price)}</span>` : fmt(l.price)}</span></button>
      <b class="s">${fmt(l.sum)}</b><button class="x" data-a="rm" data-id="${esc(l.sid)}" aria-label="Chekdan olib tashlash"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('')
    : `<p class="muted small">Sortni bosing, kilo yozing va "Qo'shish"ni bosing.</p>`);
  return list + rec + `<div class="spacer"></div><div class="cart"><div class="in"><div class="t"><div class="l" id="cartL"></div><div class="v" id="cartV"></div></div><button class="sold" data-a="sell" id="sellB">Sotildi</button></div></div>`;
}
function cartLines() {
  const out = [];
  for (const [sid, c] of Object.entries(cart)) {
    const s = sortById(sid); if (!s || s.hidden) continue;
    const kg = num(c.kg); if (kg <= 0) continue;
    const price = c.price != null ? c.price : Number(s.price) || 0;
    out.push({ sid, kg, price, base: Number(s.price) || 0, sum: Math.round(kg * price), s });
  }
  return out;
}
function cartBar() {
  if (!$('cartV')) return;
  const L = cartLines(), kg = L.reduce((a, l) => a + l.kg, 0), tot = L.reduce((a, l) => a + l.sum, 0);
  const noPrice = L.some(l => !l.price), chg = L.filter(l => l.price !== l.base).length;
  $('cartL').textContent = !L.length ? "Chek bo'sh" : noPrice ? "Narxi yo'q sort bor" : `${fkg(kg)} kg · ${L.length} ta sort${chg ? ` · ${chg} ta narx o'zgargan` : ''}`;
  $('cartV').textContent = fmt(tot) + " so'm";
  $('sellB').disabled = !L.length || noPrice;
}

async function sell() {
  const L = cartLines(); if (!L.length || L.some(l => !l.price)) return;
  const sale = { id: uuid(), client_at: new Date().toISOString(),
    items: L.map(l => ({ sid: l.sid, kg: Math.round(l.kg * 1000) / 1000, price: l.price })) };
  const view_ = { ...sale, ts: Date.now(), day: today(), total: L.reduce((a, l) => a + l.sum, 0), kg: L.reduce((a, l) => a + l.kg, 0),
    items: L.map(l => ({ sid: l.sid, product: prodById(l.s.pid)?.name || '', sort: l.s.name, unit: l.s.unit, kg: l.kg, price: l.price, base: l.base, sum: l.sum })) };
  $('sellB').disabled = true;
  try {
    const r = await api('/api/cmd', { cmd: 'sale_create', body: sale });
    online = true; cart = {}; store(K.cart, cart); render();
    toast(`Saqlandi · ${fmt(r.sale.total)} so'm`, 'Bekor qilish', () => cancelSale(sale.id, view_));
  } catch (e) {
    if (e.code === 'NET' || e.code === 'SERVICE_UNAVAILABLE') {
      online = e.code !== 'NET';
      queue.push({ sale, view: view_ }); store(K.queue, queue);
      cart = {}; store(K.cart, cart); render();
      toast(`Internet yo'q: sotuv telefonda turibdi, internet kelganda o'zi yuboriladi`);
      setTimeout(flush, 15000);
    } else { toast(errText(e)); cartBar(); }
  }
}
let flushing = false;
async function flush() {
  if (flushing || !queue.length) return;
  flushing = true; let sent = 0;
  while (queue.length) {
    const q = queue[0];
    try { await api('/api/cmd', q.kind === 'cash' ? { cmd: 'cash_create', body: q.body } : { cmd: 'sale_create', body: q.sale }); online = true; queue.shift(); store(K.queue, queue); sent++; pill(); }
    catch (e) {
      if (e.code === 'NET' || e.code === 'SERVICE_UNAVAILABLE' || e.status === 401) { online = e.code !== 'NET'; setTimeout(flush, 30000); break; }
      q.failed = errText(e); queue.shift(); store(K.queue, queue);
      const bad = load('agrosot.rejected.v1', []); bad.push(q); store('agrosot.rejected.v1', bad);
      toast('Bitta sotuv server tomonidan qabul qilinmadi: ' + q.failed);
    }
  }
  flushing = false; pill();
  if (sent && !queue.length) toast(`Sinxronlandi: ${sent} ta yozuv serverga yuborildi ✓`);
  if (view === 'tarix' && !queue.length) loadHistory();
  if (view === 'xarajat' && !queue.length) loadKassa();
}
addEventListener('online', () => { online = true; flush(); pill(); });
addEventListener('offline', () => { online = false; pill(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && queue.length) flush(); });
setInterval(() => { if (queue.length && navigator.onLine) flush(); }, 60000);
$('pill').addEventListener('click', pillInfo);

async function cancelSale(id, restore) {
  const qi = queue.findIndex(q => q.sale?.id === id);
  if (qi >= 0) { queue.splice(qi, 1); store(K.queue, queue); }
  else {
    try { await api('/api/cmd', { cmd: 'sale_cancel', body: { id } }); }
    catch (e) { toast(e.code === 'NET' ? "Internet yo'q: bekor qilib bo'lmadi" : errText(e)); return; }
  }
  if (restore) { restore.items.forEach(i => { cart[i.sid] = { kg: String(i.kg).replace('.', ','), price: i.price !== i.base ? i.price : null }; }); store(K.cart, cart); }
  render(); toast('Sotuv bekor qilindi. Tarixda iz qoldi');
}

/* Narxlar (egasi) */
function vNarx() {
  if (!isOwner()) return `<div class="empty">Narxlarni faqat egasi o'zgartiradi.</div>`;
  const ps = products();
  const body = ps.map(p => `<div class="ph"><span class="dot" data-bg="${colorOf(p, { order: 1 })}"></span><input class="inp" data-pname="${esc(p.id)}" value="${esc(p.name)}" aria-label="Mahsulot nomi">
    <button class="x" data-a="delp" data-id="${esc(p.id)}" aria-label="${esc(p.name)}ni olib tashlash"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>
    ${sortsOf(p.id).map(s => `<div class="prow"><span class="dot" data-bg="${colorOf(p, s)}"></span><input class="inp" data-sname="${esc(s.id)}" value="${esc(s.name)}" aria-label="Sort nomi">
      <label class="pw"><input class="inp n" data-sprice="${esc(s.id)}" value="${s.price ? fmt(s.price) : ''}" placeholder="narx" inputmode="numeric" aria-label="${esc(s.name)} narxi, so'm"></label>
      <button class="x" data-a="dels" data-id="${esc(s.id)}" aria-label="${esc(s.name)}ni olib tashlash"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`).join('')}
    <button class="link" data-a="adds" data-id="${esc(p.id)}">+ Sort qo'shish</button>`).join('');
  return (ps.length ? '' : `<div class="empty"><b>Mahsulot yo'q</b><button class="btn p w" data-a="tpl">Pomidor va Bodring (1–5 sort) qo'shish</button></div>`) + body +
    `<p class="sec">Yangi mahsulot</p><form id="addP" class="g2"><input class="inp" id="newP" placeholder="Masalan: Qulupnay" aria-label="Yangi mahsulot nomi" maxlength="40" required><button class="btn p">Qo'shish</button></form>
    <p class="muted small mt">Narx so'm/kg. O'zgartirsangiz keyingi sotuvlarga qo'llanadi, eski sotuvlar o'z narxida qoladi.</p>`;
}
async function cmd(c, body, okText) {
  try { const r = await api('/api/cmd', { cmd: c, body }); await refresh(); if (okText) toast(okText); return r; }
  catch (e) { toast(e.code === 'NET' ? "Internet yo'q: o'zgarish saqlanmadi" : errText(e)); render(); throw e; }
}

/* Tarix */
function vTarixShell() {
  return `<div class="daybar"><button class="sq" data-a="dprev" aria-label="Oldingi kun"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
  <input class="inp" type="date" id="hDay" value="${histDay}" max="${today()}" aria-label="Kun"><button class="sq" data-a="dnext" aria-label="Keyingi kun"${histDay >= today() ? ' disabled' : ''}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></div><div id="hist"><p class="muted center">Yuklanmoqda…</p></div>`;
}
function saleHtml(s, pending) {
  const cx = s.status === 'cancelled';
  const items = (s.items || []).map(i => `<div class="it"><span>${esc(i.product)} ${esc(i.sort)} · ${fkg(i.kg)} ${esc(i.unit || 'kg')} × <span class="${Number(i.price) !== Number(i.base) ? 'o' : ''}">${fmt(i.price)}</span></span><span>${fmt(i.sum)}</span></div>`).join('');
  const canCancel = !cx && (pending || isOwner() || (s.user_id === S.me.id && Date.now() - s.ts < 30 * 60000));
  return `<div class="sale${cx ? ' cx' : ''}"><div class="hd"><b>${hm(s.ts)}</b>${pending ? '<span class="tag o">Yuborilmagan</span>' : ''}${cx ? `<span class="tag r">Bekor qilingan${s.cancelled_by ? ' · ' + esc(s.cancelled_by) : ''}</span>` : ''}${isOwner() && s.user ? `<span class="tag">${esc(s.user)}</span>` : ''}<span class="sum">${fmt(s.total)}</span></div>${items}
  ${canCancel ? `<button class="link d" data-a="cancel" data-id="${esc(s.id)}">Bekor qilish</button>` : ''}</div>`;
}
function cashHtml(x, pending) {
  const cx = x.status === 'cancelled', out = x.kind === 'out';
  const canCancel = !cx && (pending || isOwner() || (x.user_id === S.me.id && Date.now() - x.ts < 30 * 60000));
  return `<div class="sale cash${cx ? ' cx' : ''}"><div class="hd"><b>${hm(x.ts)}</b><span class="tag ${out ? 'r' : 'g'}">${out ? 'Xarajat' : 'Kirim'}</span>${pending ? '<span class="tag o">Yuborilmagan</span>' : ''}${cx ? `<span class="tag r">Bekor qilingan${x.cancelled_by ? ' · ' + esc(x.cancelled_by) : ''}</span>` : ''}${isOwner() && x.user ? `<span class="tag">${esc(x.user)}</span>` : ''}<span class="sum ${out ? 'neg' : ''}">${out ? '−' : '+'}${fmt(x.amount)}</span></div>
  <div class="it"><span>${esc(x.category)}${x.note ? ' · ' + esc(x.note) : ''}</span></div>
  ${canCancel ? `<button class="link d" data-a="ccancel" data-id="${esc(x.id)}">Bekor qilish</button>` : ''}</div>`;
}
const HK = 'agrosot.hist.v1';
function histCache(day, data) {
  const all = load(HK, {});
  if (data) { all[day] = { ...data, at: Date.now() }; const ks = Object.keys(all).sort().reverse(); ks.slice(14).forEach(k => delete all[k]); store(HK, all); }
  return all[day];
}
async function dayData(day) {
  try {
    const [sales, cash] = await Promise.all([api('/api/sales?day=' + day), api('/api/cash?day=' + day)]);
    online = true; histCache(day, { sales, cash }); return { sales, cash };
  } catch (e) {
    if (e.code === 'NET') online = false;
    const c = histCache(day);
    if (c && (e.code === 'NET' || e.code === 'SERVICE_UNAVAILABLE')) return { sales: c.sales, cash: c.cash, stale: c.at, err: e };
    return { sales: [], cash: [], err: e };
  }
}
let histSeq = 0;
async function loadHistory() {
  const seq = ++histSeq, day = histDay;
  const d = await dayData(day);
  if (seq !== histSeq || view !== 'tarix') return;
  const pendS = queue.filter(q => !q.kind && q.view.day === day).map(q => q.view);
  const pendC = queue.filter(q => q.kind === 'cash' && q.view.day === day).map(q => q.view);
  const sales = d.sales.filter(s => !pendS.find(p => p.id === s.id)), cash = d.cash.filter(x => !pendC.find(p => p.id === x.id));
  const okS = sales.filter(s => s.status !== 'cancelled').concat(pendS), okC = cash.filter(x => x.status !== 'cancelled').concat(pendC);
  const tot = okS.reduce((a, s) => a + Number(s.total || 0), 0), kg = okS.reduce((a, s) => a + Number(s.kg || 0), 0);
  const cin = okC.filter(x => x.kind === 'in').reduce((a, x) => a + Number(x.amount), 0), cout = okC.filter(x => x.kind === 'out').reduce((a, x) => a + Number(x.amount), 0);
  const err = d.err && !d.stale ? (d.err.code === 'NET' ? "Internet yo'q: tarixni ko'rsatib bo'lmadi" : errText(d.err)) : '';
  const rows = [...pendS.map(s => [s.ts, saleHtml(s, true)]), ...sales.map(s => [s.ts, saleHtml(s, false)]),
    ...pendC.map(x => [x.ts, cashHtml(x, true)]), ...cash.map(x => [x.ts, cashHtml(x, false)])].sort((a, b) => b[0] - a[0]).map(r => r[1]).join('');
  $('hist').innerHTML = `<div class="total"><div class="l">${day === today() ? 'Bugun' : longDay(day)} · ${isOwner() ? 'sotuv tushumi' : 'mening sotuvlarim'}</div><div class="v">${fmt(tot)} so'm</div></div>
    <div class="stats"><span><b>${fkg(kg)}</b>kg</span><span><b>${okS.length}</b>chek</span>${cout ? `<span><b class="neg">−${fmt(cout)}</b>xarajat</span>` : ''}${cin ? `<span><b>+${fmt(cin)}</b>kirim</span>` : ''}</div>
    ${cout || cin ? `<div class="stats"><span><b>${fmt(tot + cin - cout)} so'm</b>kun natijasi (kirim − chiqim)</span></div>` : ''}
    ${d.stale ? `<p class="warn">Internet yo'q. Oxirgi ko'rilgan holat (${hm(d.stale)}). Yangi yozuvlar internet kelganda yuboriladi.</p>` : ''}
    ${err ? `<p class="err">${esc(err)}</p>` : ''}
    ${rows || (!err ? `<div class="empty">Bu kunda yozuv yo'q</div>` : '')}`;
  pill();
}

/* Kirim-chiqim */
const CATS = { out: ["O'g'it", 'Dori', 'Ish haqi', 'Gaz', 'Svet', 'Suv', "Ko'chat, urug'", 'Transport', "Ta'mir", 'Boshqa'],
  in: ['Qarz qaytdi', 'Subsidiya', 'Boshqa'] };
let kKind = 'out', kCat = '', kSeq = 0;
function vKassa() {
  const cats = CATS[kKind];
  if (!cats.includes(kCat)) kCat = '';
  return `<div class="seg" role="group" aria-label="Turi"><button data-a="kkind" data-id="out" aria-pressed="${kKind === 'out'}">Xarajat</button><button data-a="kkind" data-id="in" aria-pressed="${kKind === 'in'}">Boshqa kirim</button></div>
  <form id="kF">
    <p class="sec">${kKind === 'out' ? 'Nimaga sarflandi?' : 'Qayerdan kirim?'}</p>
    <div class="cats">${cats.map(x => `<button type="button" data-a="kcat" data-id="${esc(x)}" aria-pressed="${x === kCat}">${esc(x)}</button>`).join('')}</div>
    <label class="field mt"><span>Summa, so'm</span><input class="inp amt" id="kA" inputmode="numeric" autocomplete="off" placeholder="0"></label>
    <label class="field"><span>Izoh (ixtiyoriy)</span><input class="inp" id="kN" maxlength="200" placeholder="${kKind === 'out' ? 'Masalan: 2 qop karbamid' : 'Masalan: Aliyev qarzi'}"></label>
    <label class="field"><span>Sana</span><input class="inp" type="date" id="kD" value="${today()}" max="${today()}"></label>
    <p class="err" id="kE"></p>
    <button class="btn p w" id="kS">Saqlash</button>
  </form>
  <div id="kList"></div>`;
}
async function loadKassa() {
  const seq = ++kSeq, day = today();
  const d = await dayData(day);
  if (seq !== kSeq || view !== 'xarajat' || !$('kList')) return;
  const pend = queue.filter(q => q.kind === 'cash' && q.view.day === day).map(q => q.view);
  const list = d.cash.filter(x => !pend.find(p => p.id === x.id));
  const ok = list.filter(x => x.status !== 'cancelled').concat(pend);
  const out = ok.filter(x => x.kind === 'out').reduce((a, x) => a + Number(x.amount), 0);
  $('kList').innerHTML = `<p class="sec">Bugun${out ? ` · xarajat ${fmt(out)} so'm` : ''}</p>` +
    (d.stale ? `<p class="warn">Internet yo'q. Oxirgi ko'rilgan holat.</p>` : '') +
    ([...pend.map(x => cashHtml(x, true)), ...list.map(x => cashHtml(x, false))].join('') || `<p class="muted small">Bugun hali yozuv yo'q.</p>`);
}
async function saveCash() {
  const amount = num($('kA').value.replace(/\s/g, '')), day = $('kD').value || today(), note = $('kN').value.trim();
  const err = $('kE'); err.textContent = '';
  if (!kCat) { err.textContent = 'Turini tanlang'; return; }
  if (!(amount > 0)) { err.textContent = 'Summani yozing'; $('kA').focus(); return; }
  if (day > today()) { err.textContent = "Kelajak sanasi bo'lmaydi"; return; }
  const body = { id: uuid(), client_at: new Date().toISOString(), kind: kKind, category: kCat, amount, note, day };
  const view_ = { ...body, ts: Date.now(), status: 'ok', user_id: S.me.id };
  $('kS').disabled = true;
  try {
    await api('/api/cmd', { cmd: 'cash_create', body }); online = true;
    toast(`Saqlandi · ${kKind === 'out' ? '−' : '+'}${fmt(amount)} so'm`, 'Bekor qilish', () => cancelCash(body.id));
  } catch (e) {
    if (e.code === 'NET' || e.code === 'SERVICE_UNAVAILABLE') {
      online = e.code !== 'NET';
      queue.push({ kind: 'cash', body, view: view_ }); store(K.queue, queue);
      toast("Internet yo'q: yozuv telefonda turibdi, internet kelganda o'zi yuboriladi");
      setTimeout(flush, 15000);
    } else { $('kS').disabled = false; err.textContent = errText(e); return; }
  }
  kCat = ''; render();
}
async function cancelCash(id) {
  const qi = queue.findIndex(q => q.kind === 'cash' && q.body.id === id);
  if (qi >= 0) { queue.splice(qi, 1); store(K.queue, queue); }
  else {
    try { await api('/api/cmd', { cmd: 'cash_cancel', body: { id } }); }
    catch (e) { toast(e.code === 'NET' ? "Internet yo'q: bekor qilib bo'lmadi" : errText(e)); return; }
  }
  render(); toast('Bekor qilindi. Tarixda iz qoldi');
}

/* Hisobot */
function period() {
  const t = today(), d = parseDay(t);
  if (per === 'bugun') return [t, t, 'Bugun'];
  if (per === 'kecha') { const k = addDays(t, -1); return [k, k, 'Kecha']; }
  if (per === 'hafta') return [addDays(t, -6), t, 'Oxirgi 7 kun'];
  if (per === 'oy') return [dayOf(new Date(d.getFullYear(), d.getMonth(), 1)), t, MON[d.getMonth()]];
  if (per === 'yil') return [d.getFullYear() + '-01-01', t, d.getFullYear() + '-yil'];
  const a = rFrom <= rTo ? rFrom : rTo, b = rFrom <= rTo ? rTo : rFrom;
  return [a, b, shortDay(a) + ' – ' + shortDay(b)];
}
function vReportShell() {
  if (!isOwner()) return `<div class="empty">Hisobotni faqat egasi ko'radi.</div>`;
  const chips = [['bugun','Bugun'],['kecha','Kecha'],['hafta','7 kun'],['oy','Oy'],['yil','Yil'],['oraliq','Oraliq']]
    .map(([k, l]) => `<button data-a="per" data-id="${k}" aria-pressed="${per === k}">${l}</button>`).join('');
  return `<div class="chips" role="group" aria-label="Davr">${chips}</div>${per === 'oraliq' ? `<div class="range"><input class="inp" type="date" id="rFrom" value="${rFrom}" aria-label="Boshi"><input class="inp" type="date" id="rTo" value="${rTo}" aria-label="Oxiri"></div>` : ''}<div id="rep"><p class="muted center">Yuklanmoqda…</p></div>`;
}
let repSeq = 0;
async function loadReport() {
  if (!isOwner()) return;
  const seq = ++repSeq, [from, to, label] = period();
  let r;
  try { r = await api(`/api/report?from=${from}&to=${to}`); online = true; }
  catch (e) { if (seq === repSeq && $('rep')) $('rep').innerHTML = `<p class="err">${esc(e.code === 'NET' ? "Internet yo'q: hisobotni yuklab bo'lmadi" : errText(e))}</p>`; return; }
  if (seq !== repSeq || view !== 'hisobot') return;
  const by = {};
  r.sorts.forEach(x => { (by[x.product] = by[x.product] || { kg: 0, sum: 0, rows: [] }); by[x.product].kg += Number(x.kg); by[x.product].sum += Number(x.sum); by[x.product].rows.push(x); });
  const prod = Object.entries(by).sort((a, b) => b[1].sum - a[1].sum).map(([pn, P]) => `<p class="sec">${esc(pn)} · ${fmt(P.sum)} so'm · ${fkg(P.kg)} kg</p>` +
    P.rows.map(x => `<div class="br"><div class="a"><b>${esc(x.sort)}</b><span>${fmt(x.sum)} so'm</span></div><div class="bar"><i data-w="${P.sum ? Math.max(1, x.sum / P.sum * 100).toFixed(1) : 0}"></i></div><div class="s"><span>${fkg(x.kg)} ${esc(x.unit || 'kg')}</span><span>o'rtacha ${fmt(x.kg ? x.sum / x.kg : 0)} so'm</span></div></div>`).join('')).join('');
  const mx = Math.max(1, ...r.days.map(d => Number(d.sum)));
  const days = r.days.length > 1 ? `<p class="sec">Kunlar bo'yicha</p>` + r.days.map(d => `<div class="br"><div class="a"><b>${shortDay(d.day)}</b><span>${fmt(d.sum)} so'm</span></div><div class="bar"><i data-w="${Math.max(d.sum ? 1 : 0, d.sum / mx * 100).toFixed(1)}"></i></div><div class="s"><span>${fkg(d.kg)} kg · ${d.n} chek</span><span>${Number(d.out) ? `<span class="neg">xarajat −${fmt(d.out)}</span>` : ''}</span></div></div>`).join('') : '';
  const outs = (r.cats || []).filter(x => x.kind === 'out'), ins = (r.cats || []).filter(x => x.kind === 'in');
  const exp = Number(r.expense || 0), oin = Number(r.other_in || 0), profit = Number(r.profit ?? r.total);
  const catHtml = (list, total, title) => list.length ? `<p class="sec">${title} · ${fmt(total)} so'm</p>` + list.map(x => `<div class="br"><div class="a"><b>${esc(x.category)}</b><span>${fmt(x.sum)} so'm</span></div><div class="bar ${x.kind === 'out' ? 'red' : ''}"><i data-w="${total ? Math.max(1, x.sum / total * 100).toFixed(1) : 0}"></i></div><div class="s"><span>${x.n} ta yozuv</span><span></span></div></div>`).join('') : '';
  const money = `<div class="money"><div><span>Sotuv tushumi</span><b>${fmt(r.total)}</b></div>${oin ? `<div><span>Boshqa kirim</span><b>+${fmt(oin)}</b></div>` : ''}<div><span>Xarajat</span><b class="neg">−${fmt(exp)}</b></div><div class="pf"><span>Foyda</span><b class="${profit < 0 ? 'neg' : ''}">${fmt(profit)} so'm</b></div></div>`;
  const lines = [['Davr', label], [], ['Mahsulot', 'Sort', 'Kg', "O'rtacha narx", 'Summa']]
    .concat(r.sorts.map(x => [x.product, x.sort, String(Math.round(x.kg * 10) / 10).replace('.', ','), Math.round(x.kg ? x.sum / x.kg : 0), Math.round(x.sum)]))
    .concat([['Jami sotuv', '', String(Math.round(r.kg * 10) / 10).replace('.', ','), '', Math.round(r.total)]])
    .concat([[], ['Kirim-chiqim', 'Turi', '', '', 'Summa']], (r.cats || []).map(x => [x.kind === 'out' ? 'Xarajat' : 'Boshqa kirim', x.category, '', '', Math.round(x.kind === 'out' ? -x.sum : x.sum)]))
    .concat([['Jami xarajat', '', '', '', -Math.round(exp)], ['Foyda', '', '', '', Math.round(profit)]]);
  lastReport = lines.map(l => l.join('\t')).join('\n');
  $('rep').innerHTML = `<div class="total"><div class="l">${esc(label)}</div></div>${money}
    <div class="stats"><span><b>${fkg(r.kg)}</b>kg</span><span><b>${r.count}</b>chek</span><span><b>${fmt(r.kg ? r.total / r.kg : 0)}</b>o'rtacha so'm/kg</span></div>
    ${r.count || outs.length || ins.length ? prod + catHtml(outs, exp, 'Xarajatlar') + catHtml(ins, oin, 'Boshqa kirimlar') + days + `<p><button class="btn w" data-a="copy">Excel uchun nusxa olish</button></p>` : `<div class="empty">Bu davrda yozuv yo'q</div>`}`;
  $('rep').querySelectorAll('[data-w]').forEach(el => { el.style.width = el.dataset.w + '%'; });
}
let lastReport = '';

/* Sozlamalar */
function vSettings() {
  const users = isOwner() ? (S.users || []) : [];
  const sellers = users.filter(u => u.role !== 'owner');
  return `<div class="card"><b>${esc(S.me.name)}</b><span class="muted">+${esc(S.me.phone)} · ${S.me.role === 'owner' ? 'Egasi' : 'Sotuvchi'}</span></div>
  ${isOwner() ? `<p class="sec">Mahsulotlar</p><a class="fold lnk" href="#narxlar">Narxlar va mahsulotlar<span aria-hidden="true">›</span></a>` : ''}
  ${isOwner() ? `<p class="sec">Foydalanuvchilar</p><div class="list">${users.filter(u => u.id !== S.me.id).map(u => `<div class="li"><div class="mid"><b>${esc(u.name)}</b><span>+${esc(u.phone)} · ${u.role === 'owner' ? '<span class="tag g">Egasi</span>' : 'Sotuvchi'}${u.active ? '' : " · o'chirilgan"}</span></div>
    <button class="link" data-a="${u.role === 'owner' ? 'rseller' : 'rowner'}" data-id="${esc(u.id)}">${u.role === 'owner' ? 'Sotuvchi qilish' : 'Egasi qilish'}</button>
    <button class="link${u.active ? ' d' : ''}" data-a="${u.active ? 'uoff' : 'uon'}" data-id="${esc(u.id)}">${u.active ? "O'chirish" : 'Yoqish'}</button></div>`).join('') || `<p class="muted small">Hali hech kim qo'shilmagan.</p>`}</div>
    <p class="muted small">Egasi hammasini ko'radi: hisobot, foyda, narxlar, xarajatlar. Sotuvchi faqat sotuv va xarajat yozadi, o'zinikini ko'radi.</p>
    <details class="fold"><summary>Sotuvchi qo'shish</summary><form id="uF" class="fb"><label class="field"><span>Ismi</span><input class="inp" id="uN" maxlength="60" required></label>
    <label class="field"><span>Telefon raqami</span><input class="inp" id="uP" inputmode="tel" placeholder="90 123 45 67" required></label>
    <label class="field"><span>Parol (kamida 6 belgi)</span><input class="inp" id="uW" minlength="6" required></label><button class="btn p w">Qo'shish</button>
    <p class="muted small mt">Sotuvchi faqat sotuv yozadi va o'z sotuvlarini ko'radi.</p></form></details>` : ''}
  <p class="sec">Boshqa</p>
  <details class="fold"><summary>Parolni o'zgartirish</summary><form id="pwF" class="fb"><label class="field"><span>Hozirgi parol</span><input class="inp" type="password" id="pwC" autocomplete="current-password" required></label>
  <label class="field"><span>Yangi parol (kamida 6 belgi)</span><input class="inp" type="password" id="pwN" autocomplete="new-password" minlength="6" required></label><button class="btn p w">Saqlash</button></form></details>
  <details class="fold"><summary>Telefonga o'rnatish</summary><div class="fb muted small">iPhone (Safari): pastdagi Ulashish tugmasi → "Bosh ekranga qo'shish". Android (Chrome): menyu ⋮ → "Ilovani o'rnatish". Shunda AgroSot oddiy ilova kabi ochiladi.</div></details>
  <p class="mt"><button class="btn w d" data-a="logout">Chiqish</button></p>`;
}

/* Kirish */
function authScreen(setup) {
  $('nav').hidden = true; $('pill').hidden = true;
  $('ttl').textContent = 'AgroSot'; $('sub').textContent = setup ? 'Birinchi sozlash' : 'Kirish';
  $('view').innerHTML = `<form class="auth" id="authF">
    ${setup ? `<p class="muted">Siz egasi sifatida ro'yxatdan o'tasiz. Keyin sotuvchilarni qo'shasiz.</p><label class="field"><span>Ismingiz</span><input class="inp" id="aN" autocomplete="name" maxlength="60" required></label>` : ''}
    <label class="field"><span>Telefon raqam</span><input class="inp" id="aP" inputmode="tel" autocomplete="username" placeholder="90 123 45 67" required></label>
    <label class="field"><span>Parol</span><input class="inp" type="password" id="aW" autocomplete="${setup ? 'new-password' : 'current-password'}" ${setup ? 'minlength="6"' : ''} required></label>
    ${setup ? `<label class="field"><span>Parolni takrorlang</span><input class="inp" type="password" id="aW2" autocomplete="new-password" required></label>` : ''}
    <p class="err" id="aE"></p><button class="btn p w" id="aB">${setup ? 'Boshlash' : 'Kirish'}</button></form>`;
  $('authF').dataset.setup = setup ? '1' : '';
  if (!setup) { const ph = load('agrosot.phone.v1', ''); if (ph) { $('aP').value = ph; } }
}
function onSignedOut() { S = null; localStorage.removeItem(K.state); start(); }

async function refresh() {
  const st = await api('/api/state'); online = true; setState(st); return st;
}
async function start() {
  try {
    const st = await api('/api/status');
    if (st.needs_setup) return authScreen(true);
    if (!st.signed_in) return authScreen(false);
    await refresh();
  } catch (e) {
    if (e.status === 401) return;            // onSignedOut ko'rsatadi
    if (!S) { $('view').innerHTML = `<div class="empty"><b>Ulanib bo'lmadi</b>${esc(errText(e))}<p><button class="btn w" data-a="retry">Qayta urinish</button></p></div>`; return; }
    online = e.code !== 'NET';
  }
  route(); flush(); fixZeroPrices();
}

/* ---------- kilo va narx oynasi ---------- */
let edSid = null, eKg = '', ePr = '', eF = 'kg', eFresh = false;
function openSheet(sid) {
  const s = sortById(sid); if (!s) return;
  edSid = sid; const p = prodById(s.pid), c = cart[sid] || {};
  eKg = c.kg ? String(c.kg) : ''; ePr = String(c.price != null ? c.price : (Number(s.price) || ''));
  eF = 'kg'; eFresh = !!eKg;
  $('shName').textContent = (p?.name || '') + ', ' + s.name;
  $('shBase').textContent = Number(s.price) ? 'Asosiy narx: ' + fmt(s.price) + " so'm/" + (s.unit || 'kg') : (isOwner() ? "Asosiy narx hali yozilmagan. Bu yerda yozgan narxingiz asosiy narx bo'ladi" : 'Asosiy narx yozilmagan');
  $('shKgU').textContent = 'Kilo' + ((s.unit || 'kg') !== 'kg' ? ' (' + s.unit + ')' : '');
  $('shSave').textContent = c.kg ? 'Saqlash' : "Qo'shish";
  $('sheet').hidden = false; sheetPaint();
}
function sheetPaint() {
  const s = sortById(edSid); if (!s) return;
  const base = Number(s.price) || 0, kg = num(eKg), pr = num(ePr), ch = base && pr !== base;
  $('shKg').textContent = eKg || '0'; $('shPr').textContent = pr ? fmt(pr) : '0';
  $('fKg').classList.toggle('on', eF === 'kg'); $('fPr').classList.toggle('on', eF === 'pr'); $('fPr').classList.toggle('ch', !!ch);
  $('fKg').setAttribute('aria-pressed', eF === 'kg'); $('fPr').setAttribute('aria-pressed', eF === 'pr');
  $('shLine').textContent = kg && pr ? `${fkg(kg)} × ${fmt(pr)} = ${fmt(kg * pr)} so'm${ch ? " · faqat shu sotuvga" : ''}` : !pr ? 'Narxni yozing' : 'Kilo yozing';
  $('shSave').disabled = !(kg > 0 && pr > 0) && !(cart[edSid] && !eKg);
}
function closeSheet() { $('sheet').hidden = true; edSid = null; }
function keyIn(k) {
  let t = eF === 'kg' ? eKg : ePr;
  if (eFresh && k !== '⌫') t = '';
  eFresh = false;
  if (k === '⌫') t = t.slice(0, -1);
  else if (k === ',') { if (eF === 'kg' && !t.includes(',')) t = (t || '0') + ','; }
  else if (eF === 'kg' ? (t.split(',')[1] || '').length < 3 && t.replace(',', '').length < 7 : t.length < 9) t = (t === '0' ? '' : t) + k;
  if (eF === 'kg') eKg = t; else ePr = t;
  sheetPaint();
}
$('shKeys').innerHTML = ['1','2','3','4','5','6','7','8','9',',','0','⌫'].map(k => `<button class="key" data-key="${k}" aria-label="${k === '⌫' ? "O'chirish" : k === ',' ? 'vergul' : k}">${k}</button>`).join('');
$('shKeys').addEventListener('click', e => { const b = e.target.closest('[data-key]'); if (b) keyIn(b.dataset.key); });
$('fKg').addEventListener('click', () => { eF = 'kg'; eFresh = !!eKg; sheetPaint(); });
$('fPr').addEventListener('click', () => { eF = 'pr'; eFresh = true; sheetPaint(); });
addEventListener('keydown', e => {
  if ($('sheet').hidden) return;
  if (/^[0-9]$/.test(e.key)) keyIn(e.key);
  else if (e.key === ',' || e.key === '.') keyIn(',');
  else if (e.key === 'Backspace') keyIn('⌫');
  else if (e.key === 'Tab') { e.preventDefault(); (eF === 'kg' ? $('fPr') : $('fKg')).click(); }
  else if (e.key === 'Enter') { e.preventDefault(); if (!$('shSave').disabled) $('shSave').click(); }
  else if (e.key === 'Escape') closeSheet();
  else return;
});
$('sheetBd').addEventListener('click', closeSheet);
$('shClose').addEventListener('click', closeSheet);
$('shSave').addEventListener('click', () => {
  const s = sortById(edSid), sid = edSid; if (!s) return;
  const kg = num(eKg), pr = num(ePr), base = Number(s.price) || 0;
  closeSheet();
  if (!(kg > 0)) { delete cart[sid]; store(K.cart, cart); render(); return; }
  if (isOwner() && !base && pr > 0) {
    // asosiy narx hali yozilmagan: egasi yozgan narx asosiy narx bo'ladi
    cart[sid] = { kg: eKg, price: null }; store(K.cart, cart);
    cmd('sort_save', { id: s.id, price: pr }, `${s.name}: ${fmt(pr)} so'm asosiy narx bo'ldi`).then(render).catch(() => {});
    return;
  }
  cart[sid] = { kg: eKg, price: pr === base ? null : pr }; store(K.cart, cart); render();
});
// Eski holat: asosiy narx 0 bo'lganda sotuv ekranida yozilgan narxlarni asosiy narx qilib saqlash (faqat egasi)
async function fixZeroPrices() {
  if (!isOwner()) return;
  for (const [sid, c] of Object.entries(cart)) {
    const s = sortById(sid);
    if (!s || Number(s.price) || !(Number(c.price) > 0)) continue;
    try { await api('/api/cmd', { cmd: 'sort_save', body: { id: sid, price: Number(c.price) } }); c.price = null; }
    catch { return; }
  }
  for (const k of Object.keys(cart)) if (!num(cart[k].kg) && cart[k].price == null) delete cart[k];
  store(K.cart, cart);
  try { await refresh(); render(); } catch {}
}

/* ---------- xabar ---------- */
let toastT = 0;
function toast(text, btn, fn) {
  $('toastT').textContent = text; $('toast').hidden = false;
  $('toastB').hidden = !btn; $('toastB').textContent = btn || '';
  $('toastB').onclick = () => { $('toast').hidden = true; fn && fn(); };
  clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; }, btn ? 8000 : 4000);
}

/* ---------- hodisalar ---------- */
const armed = {};
function arm(btn, key, label) {
  if (armed[key]) return true;
  armed[key] = true; const old = btn.innerHTML; btn.classList.add('sure'); btn.textContent = label;
  setTimeout(() => { armed[key] = false; if (btn.isConnected) { btn.classList.remove('sure'); btn.innerHTML = old; } }, 3000);
  return false;
}
$('view').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.dataset.id;
  if (a === 'retry') start();
  else if (a === 'tpl') cmd('template', {}, 'Qo\'shildi. Endi narxlarni yozing').then(() => { location.hash = '#narxlar'; render(); }).catch(() => {});
  else if (a === 'pick') openSheet(id);
  else if (a === 'kkind') { kKind = id; kCat = ''; render(); }
  else if (a === 'kcat') { kCat = id; b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('kE').textContent = ''; $('kA').focus(); }
  else if (a === 'ccancel') { if (arm(b, 'k' + id, 'Rostdan bekor qilinsinmi?')) { await cancelCash(id); } }
  else if (a === 'rm') { delete cart[id]; store(K.cart, cart); render(); }
  else if (a === 'sell') sell();
  else if (a === 'cancel') { if (arm(b, 'c' + id, 'Rostdan bekor qilinsinmi?')) { await cancelSale(id); if (view === 'tarix') loadHistory(); } }
  else if (a === 'dprev') { histDay = addDays(histDay, -1); render(); }
  else if (a === 'dnext') { if (histDay < today()) { histDay = addDays(histDay, 1); render(); } }
  else if (a === 'per') { per = id; render(); }
  else if (a === 'copy') navigator.clipboard.writeText(lastReport).then(() => toast("Nusxa olindi. Excel'ga qo'ying (Ctrl+V)"), () => toast("Nusxa olib bo'lmadi"));
  else if (a === 'adds') { const n = sortsOf(id).reduce((m, s) => Math.max(m, s.order || 0), 0) + 1; cmd('sort_save', { pid: id, name: n + '-sort', price: 0 }).then(render).catch(() => {}); }
  else if (a === 'dels') { if (arm(b, 's' + id, 'Olib tashlash?')) { cmd('sort_save', { id, hidden: true }, 'Sort olib tashlandi. Eski sotuvlarda saqlanadi').then(render).catch(() => {}); delete cart[id]; store(K.cart, cart); } }
  else if (a === 'delp') { if (arm(b, 'p' + id, 'Olib tashlash?')) cmd('product_save', { id, hidden: true }, 'Mahsulot olib tashlandi').then(render).catch(() => {}); }
  else if (a === 'rowner' || a === 'rseller') { if (arm(b, 'r' + id, a === 'rowner' ? 'Rostdan egasi?' : 'Rostdan?')) cmd('user_role', { id, role: a === 'rowner' ? 'owner' : 'seller' }, a === 'rowner' ? "Endi u ham egasi: hisobot va moliya ochildi" : 'Endi u sotuvchi').then(render).catch(() => {}); }
  else if (a === 'uoff' || a === 'uon') { if (a === 'uon' || arm(b, 'u' + id, 'Rostdan?')) cmd('user_save', { id, active: a === 'uon' }, 'Saqlandi').then(render).catch(() => {}); }
  else if (a === 'logout') { try { await api('/api/logout', {}); } catch {} S = null; localStorage.removeItem(K.state); localStorage.removeItem(K.cart); cart = {}; start(); }
});
$('view').addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.kg) {
    const v = t.value.replace(/[^0-9.,]/g, '').slice(0, 9); if (v !== t.value) t.value = v;
    const sid = t.dataset.kg; cart[sid] = cart[sid] || { price: null }; cart[sid].kg = v;
    if (!v && cart[sid].price == null) delete cart[sid];
    store(K.cart, cart); t.closest('.row').classList.toggle('on', num(v) > 0); cartBar();
  }
  if (t.id === 'kA') { const v = t.value.replace(/[^0-9]/g, '').slice(0, 11); t.value = v ? fmt(Number(v)) : ''; }
  if (t.dataset.sprice) { const v = t.value.replace(/[^0-9]/g, '').slice(0, 9); t.value = v ? fmt(Number(v)) : ''; }
});
$('view').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.sprice) { const s = sortById(t.dataset.sprice), v = num(t.value.replace(/\s/g, '')); if (s && v !== Number(s.price)) cmd('sort_save', { id: s.id, price: v }, `${s.name}: ${fmt(v)} so'm saqlandi`).catch(() => {}); }
  if (t.dataset.sname) { const s = sortById(t.dataset.sname), v = t.value.trim(); if (s && v && v !== s.name) cmd('sort_save', { id: s.id, name: v }, 'Saqlandi').catch(() => {}); }
  if (t.dataset.pname) { const p = prodById(t.dataset.pname), v = t.value.trim(); if (p && v && v !== p.name) cmd('product_save', { id: p.id, name: v }, 'Saqlandi').catch(() => {}); }
  if (t.id === 'hDay' && t.value) { histDay = t.value > today() ? today() : t.value; render(); }
  if (t.id === 'rFrom' && t.value) { rFrom = t.value; loadReport(); }
  if (t.id === 'rTo' && t.value) { rTo = t.value; loadReport(); }
});
$('view').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-sprice],[data-sname],[data-pname]')) e.target.blur(); });
$('view').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'authF') {
    const setup = !!f.dataset.setup, err = $('aE'); err.textContent = '';
    if (setup && $('aW').value !== $('aW2').value) { err.textContent = 'Parollar bir xil emas'; return; }
    const ab = $('aB'); ab.disabled = true;
    try {
      await api(setup ? '/api/setup' : '/api/login', { phone: $('aP').value, password: $('aW').value, name: setup ? $('aN').value : undefined });
      store('agrosot.phone.v1', $('aP').value.trim());
      await refresh(); location.hash = '#sotuv'; route(); flush();
    } catch (x) { err.textContent = errText(x); }
    ab.disabled = false;
  }
  if (f.id === 'addP') { const name = $('newP').value.trim(); if (!name) return; const n = products().length;
    cmd('product_save', { name, color: PAL[n % PAL.length] }).then(async r => { await cmd('sort_save', { pid: r.id, name: '1-sort', price: 0 }); curP = r.id; render(); toast(name + " qo'shildi. Narxini yozing"); }).catch(() => {}); }
  if (f.id === 'kF') { saveCash(); return; }
  if (f.id === 'pwF') { try { await api('/api/cmd', { cmd: 'password', body: { current: $('pwC').value, next: $('pwN').value } }); toast("Parol o'zgardi"); f.reset(); } catch (x) { toast(errText(x)); } }
  if (f.id === 'uF') { cmd('user_save', { name: $('uN').value, phone: $('uP').value, password: $('uW').value }, "Sotuvchi qo'shildi").then(render).catch(() => {}); }
});

function route() {
  const h = location.hash.slice(1);
  view = TITLES[h] && (h !== 'narxlar' && h !== 'hisobot' || isOwner()) ? h : 'sotuv';
  if (S) { render(); scrollTo(0, 0); }
}
addEventListener('hashchange', route);
setInterval(() => { if (S && $('sub').textContent.indexOf(longDay(today())) !== 0) render(); }, 60000);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
if (S) route();                 // oxirgi ma'lumot bilan darhol ochiladi (internet bo'lmasa ham)
start();
}
