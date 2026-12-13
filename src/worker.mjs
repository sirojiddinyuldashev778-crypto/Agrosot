// AgroSot server (Cloudflare Worker): ilova fayllarini beradi va /api/ so'rovlarini
// bazadagi agro_* funksiyalariga uzatadi. Kirish tokeni faqat HttpOnly cookie'da turadi.
const COOKIE = '__Host-agrosot';
const MAX_AGE = 365 * 24 * 3600;   // 1 yil; har kirishda yangilanadi

class Fault extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }

const MESSAGES = new Set(['SIGN_IN_REQUIRED', 'ALREADY_SET_UP', 'BAD_PHONE', 'WEAK_PASSWORD', 'LOGIN_FAILED', 'LOCKED',
  'FORBIDDEN', 'BAD_PERIOD', 'EMPTY_SALE', 'UNKNOWN_SORT', 'BAD_KG', 'BAD_PRICE', 'NOT_FOUND', 'NOT_EMPTY', 'PHONE_TAKEN', 'UNKNOWN_COMMAND',
  'BAD_CATEGORY', 'BAD_AMOUNT', 'BAD_DAY', 'BAD_REQUEST']);
const STATUS = { SIGN_IN_REQUIRED: 401, LOGIN_FAILED: 401, LOCKED: 429, FORBIDDEN: 403, NOT_FOUND: 404 };

function getCookie(req) {
  const c = (req.headers.get('Cookie') || '').split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
  const v = c ? c.slice(COOKIE.length + 1) : '';
  return /^[0-9a-f]{64}$/.test(v) ? v : '';
}
const setCookie = tok => tok
  ? `${COOKIE}=${tok}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}`
  : `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;

function json(data, status = 200, cookie) {
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  if (cookie !== undefined) h.append('Set-Cookie', setCookie(cookie));
  return new Response(JSON.stringify(data), { status, headers: h });
}

async function rpc(env, fn, args, fetcher = fetch) {
  let res;
  try {
    res = await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: env.SUPABASE_KEY },
      body: JSON.stringify(args)
    });
  } catch (e) { throw new Fault('SERVICE_UNAVAILABLE', 503); }
  if (res.status >= 500 || res.status === 429) throw new Fault('SERVICE_UNAVAILABLE', 503);
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const code = MESSAGES.has(body?.message) ? body.message : 'BAD_REQUEST';
    throw new Fault(code, STATUS[code] || 400);
  }
  return body;
}

async function readBody(req) {
  const t = await req.text();
  if (t.length > 64000) throw new Fault('TOO_LARGE', 413);
  try { const b = JSON.parse(t || '{}'); return b && typeof b === 'object' ? b : {}; } catch { throw new Fault('BAD_REQUEST'); }
}
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function api(req, env, fetcher = fetch) {
  const url = new URL(req.url), path = url.pathname;
  if (req.method === 'POST') {
    const origin = req.headers.get('Origin');
    if (origin && origin !== url.origin) throw new Fault('FORBIDDEN', 403);
  }
  if (path === '/api/status' && req.method === 'GET') {
    const st = await rpc(env, 'agro_status', {}, fetcher);
    return json({ needs_setup: !!st.needs_setup, signed_in: !!getCookie(req) });
  }
  if (path === '/api/setup' && req.method === 'POST') {
    const b = await readBody(req);
    const r = await rpc(env, 'agro_setup', { p_phone: String(b.phone || ''), p_name: String(b.name || ''), p_password: String(b.password || '') }, fetcher);
    return json({ ok: true }, 200, r.token);
  }
  if (path === '/api/login' && req.method === 'POST') {
    const b = await readBody(req);
    const r = await rpc(env, 'agro_login', { p_phone: String(b.phone || ''), p_password: String(b.password || '').slice(0, 200) }, fetcher);
    if (!r.token) throw new Fault(r.error || 'LOGIN_FAILED', 401);
    return json({ ok: true }, 200, r.token);
  }
  const tok = getCookie(req);
  if (path === '/api/logout' && req.method === 'POST') {
    if (tok) await rpc(env, 'agro_logout', { p_token: tok }, fetcher).catch(() => {});
    return json({ ok: true }, 200, '');
  }
  if (!tok) throw new Fault('SIGN_IN_REQUIRED', 401);
  try {
    if (path === '/api/state' && req.method === 'GET') return json(await rpc(env, 'agro_state', { p_token: tok }, fetcher), 200, tok);   // cookie muddatini yangilaydi
    if (path === '/api/sales' && req.method === 'GET') {
      const day = url.searchParams.get('day'); if (!isDay(day)) throw new Fault('BAD_REQUEST');
      return json(await rpc(env, 'agro_sales', { p_token: tok, p_day: day }, fetcher));
    }
    if (path === '/api/cash' && req.method === 'GET') {
      const day = url.searchParams.get('day'); if (!isDay(day)) throw new Fault('BAD_REQUEST');
      return json(await rpc(env, 'agro_cash', { p_token: tok, p_day: day }, fetcher));
    }
    if (path === '/api/report' && req.method === 'GET') {
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      if (!isDay(from) || !isDay(to)) throw new Fault('BAD_REQUEST');
      return json(await rpc(env, 'agro_report', { p_token: tok, p_from: from, p_to: to }, fetcher));
    }
    if (path === '/api/cmd' && req.method === 'POST') {
      const b = await readBody(req);
      if (typeof b.cmd !== 'string' || b.cmd.length > 40) throw new Fault('BAD_REQUEST');
      const fn = b.cmd.startsWith('cash_') ? 'agro_cash_command' : b.cmd === 'user_role' ? 'agro_admin_command' : 'agro_command';
      return json(await rpc(env, fn, { p_token: tok, p_cmd: b.cmd, p_body: b.body || {} }, fetcher));
    }
  } catch (e) {
    if (e.code === 'SIGN_IN_REQUIRED') return json({ error: e.code }, 401, '');
    throw e;
  }
  throw new Fault('NOT_FOUND', 404);
}

function secure(res) {
  const h = new Headers(res.headers);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('X-Frame-Options', 'DENY');
  h.set('Strict-Transport-Security', 'max-age=31536000');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  h.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

export async function handleApi(req, env, fetcher = fetch) {
  try { return secure(await api(req, env, fetcher)); }
  catch (e) {
    const code = e instanceof Fault ? e.code : 'SERVER_ERROR';
    return secure(json({ error: code }, e instanceof Fault ? e.status : 500));
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) return handleApi(req, env);
    return secure(await env.ASSETS.fetch(req));
  }
};
export { Fault };
