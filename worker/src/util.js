// ESMAIRO Time - util.js (ابزارهای عمومی، بدون وابستگی به فایل دیگر)
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const DAY = 86400000;
const cache = new Map();

export function json(o, s = 200) {
  return new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
export function norm(c) {
  const s = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 20 ? s.match(/.{5}/g).join('-') : '';
}
export function newCode() {
  const b = new Uint8Array(20); crypto.getRandomValues(b);
  let s = ''; for (const x of b) s += ALPHA[x % 32];
  return s.match(/.{5}/g).join('-');
}
export function okDevice(d) { return typeof d === 'string' && d.length >= 8 && d.length <= 80; }
export async function body(req) { try { return await req.json(); } catch (_) { return {}; } }
export function nrm(s) {
  return String(s == null ? '' : s).toLowerCase()
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim();
}
export async function getRec(env, code, fresh) {
  const c = cache.get(code);
  if (!fresh && c && Date.now() - c.t < 30000) return c.v;
  const v = await env.CODES.get(code, 'json');
  cache.set(code, { t: Date.now(), v });
  return v;
}
export async function putRec(env, code, rec) {
  const meta = { k: rec.kind, n: String(rec.name || '').slice(0, 60), p: rec.plan || '', off: rec.off ? 1 : 0, dev: rec.device ? 1 : 0, at: rec.created || 0 };
  await env.CODES.put(code, JSON.stringify(rec), { metadata: meta });
  cache.set(code, { t: Date.now(), v: rec });
}
export async function check(env, code, device) {
  const rec = await getRec(env, code, false);
  if (!rec) return { e: 'BAD_CODE' };
  if (rec.off) return { e: 'DISABLED' };
  if (rec.kind === 'owner') {
    if (!rec.device) return { e: 'NOT_ACTIVE' };
    if (rec.device !== device) return { e: 'KICKED' };
  }
  return { rec };
}
export async function forward(exec, b, env) {
  if (env.PROXY_KEY) b.pk = env.PROXY_KEY; else delete b.pk;
  let res;
  try {
    res = await fetch(exec, { method: 'POST', redirect: 'follow', headers: { 'content-type': 'text/plain; charset=utf-8' }, body: JSON.stringify(b) });
  } catch (_) { return json({ ok: false, error: 'UPSTREAM' }, 502); }
  return new Response(await res.text(), { status: res.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
export function err_(code, message) { const e = new Error(message); e.code = code; return e; }
export function errOut(e) {
  if (e && e.code) return { ok: false, error: e.code, message: e.message };
  console.error(e && e.stack ? e.stack : e);
  return { ok: false, error: 'SERVER_ERROR', message: 'خطای سرور، دوباره تلاش کنید' };
}
export function str_(v) { return v === null || v === undefined ? '' : String(v); }
export function isTrue_(v) { return v === true || v === 1 || v === '1' || String(v).toUpperCase() === 'TRUE'; }
export function uid_() { return crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase(); }
export function nowIso_() { return new Date().toISOString(); }
export function addDaysIso_(d, n) { return new Date(d.getTime() + n * 86400000).toISOString(); }

// ---- sha256 ----
const K256 = [], H0 = [];
(function () {
  let n = 2, c = 0;
  while (c < 64) {
    let p = true;
    for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; }
    if (p) { if (c < 8) H0.push((Math.pow(n, 0.5) * 4294967296) | 0); K256.push((Math.pow(n, 1 / 3) * 4294967296) | 0); c++; }
    n++;
  }
})();
export function sha256_(str) {
  const m = new TextEncoder().encode(str), l = m.length, n = ((l + 8) >> 6) + 1, w = new Uint32Array(n * 16);
  for (let i = 0; i < l; i++) w[i >> 2] |= m[i] << (24 - (i & 3) * 8);
  w[l >> 2] |= 0x80 << (24 - (l & 3) * 8);
  w[n * 16 - 1] = l * 8;
  let h = H0.slice();
  const x = new Uint32Array(64);
  for (let o = 0; o < n * 16; o += 16) {
    for (let i = 0; i < 16; i++) x[i] = w[o + i];
    for (let i = 16; i < 64; i++) {
      const a = x[i - 15], b = x[i - 2];
      x[i] = (x[i - 16] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + x[i - 7] + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10))) | 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K256[i] + x[i]) | 0;
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h = [(h[0] + a) | 0, (h[1] + b) | 0, (h[2] + c) | 0, (h[3] + d) | 0, (h[4] + e) | 0, (h[5] + f) | 0, (h[6] + g) | 0, (h[7] + hh) | 0];
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
export function hashPassword_(pw, salt) { let h = pw + salt; for (let i = 0; i < 150; i++) h = sha256_(h + salt + pw); return h; }
export function newSalt_() { return [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''); }

// ---- پاک‌سازی ورودی‌ها ----
export function latinDigits_(s) {
  return String(s == null ? '' : s).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}
export function cleanText_(v, max) {
  let s = String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim();
  s = s.replace(/^[=+\-@\s]+/, '');
  return s.slice(0, max || 100);
}
export function cleanLong_(v, max) {
  let s = String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim();
  s = s.replace(/^[=+\-@\s]+/, '');
  return s.slice(0, max || 1500);
}
export function cleanPhone_(v) {
  const s = latinDigits_(v).replace(/[\s\-()]/g, '');
  if (!/^\+?\d{7,15}$/.test(s)) throw err_('BAD_PHONE', 'شماره تلفن معتبر نیست');
  return s;
}
export function cleanUsername_(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!/^[a-z0-9_.]{4,30}$/.test(s)) throw err_('BAD_USERNAME', 'نام کاربری باید ۴ تا ۳۰ حرف انگلیسی، عدد، _ یا . باشد');
  return s;
}
export function checkPassword_(p) {
  const s = String(p || '');
  if (s.length < 6 || s.length > 100) throw err_('BAD_PASSWORD', 'رمز باید حداقل ۶ کاراکتر باشد');
}
export function cleanDevice_(v) {
  const s = String(v || '');
  if (!/^[A-Za-z0-9\-_]{8,64}$/.test(s)) throw err_('BAD_DEVICE', 'شناسه‌ی دستگاه نامعتبر است');
  return s;
}
const tzf = {};
export function tzFmt(tz) {
  return tzf[tz] || (tzf[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
}
export function cleanTime_(v, label) {
  const s = latinDigits_(v).trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw err_('BAD_TIME', label + ' معتبر نیست (مثل 09:00)');
  return s;
}
export function cleanDate_(v) {
  const s = latinDigits_(v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw err_('BAD_DATE', 'تاریخ معتبر نیست');
  const p = s.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  if (d.getUTCFullYear() !== p[0] || d.getUTCMonth() !== p[1] - 1 || d.getUTCDate() !== p[2]) throw err_('BAD_DATE', 'تاریخ معتبر نیست');
  return s;
}
export function numOr_(v, def) {
  if (v === '' || v === null || v === undefined) return def;
  const n = Number(v);
  return isNaN(n) ? def : n;
}
export function numField_(v, lo, hi, intOnly) {
  const s = latinDigits_(v).replace(/,/g, '').trim(), n = Number(s);
  if (s === '' || isNaN(n) || n < lo || n > hi || (intOnly && Math.floor(n) !== n)) throw err_('BAD_NUMBER', 'عدد واردشده معتبر نیست');
  return n;
}
export function idList_(v) {
  if (Array.isArray(v)) v = v.join(',');
  const out = [];
  String(v == null ? '' : v).split(/[\s,|;]+/).forEach((x) => { if (x && out.indexOf(x) === -1) out.push(x); });
  return out;
}
export function normDaysOff_(v) {
  const out = [];
  idList_(v).forEach((x) => { const n = Number(latinDigits_(x)); if (!isNaN(n) && n >= 0 && n <= 6 && Math.floor(n) === n && out.indexOf(n) === -1) out.push(n); });
  out.sort();
  return out.join('|');
}
export function ratingAvg_(sum, count) { const c = Number(count) || 0; return c > 0 ? Math.round((Number(sum) || 0) / c * 10) / 10 : 0; }
export function cleanCat_(v) { const s = String(v == null ? '' : v).trim().toLowerCase(); return /^[a-z0-9_]{1,30}$/.test(s) ? s : ''; }
export function shopGender_(s) { const g = str_(s && s.gender).trim().toLowerCase(); return g === 'men' || g === 'women' ? g : 'both'; }
export function cleanGenderIn_(v) {
  const g = String(v == null ? '' : v).trim().toLowerCase();
  if (g === '') return 'both';
  if (['men', 'women', 'both'].indexOf(g) === -1) throw err_('BAD_REQUEST', 'مقدار جنسیت معتبر نیست');
  return g;
}
export function boolIn_(v) { return v === true || String(v).toLowerCase() === 'true'; }

// ---- محدودیت تلاش ----
const RL = new Map();
export function rateCheck_(k, max) {
  const e = RL.get(k);
  if (e && e.exp > Date.now() && e.n >= max) throw err_('TOO_MANY', 'تلاش‌های زیاد بود، کمی بعد دوباره امتحان کنید');
}
export function rateFail_(k, ttl) {
  const now = Date.now();
  let e = RL.get(k);
  if (!e || e.exp <= now) e = { n: 0, exp: now + ttl * 1000 };
  e.n++; RL.set(k, e);
  if (RL.size > 5000) for (const [kk, v] of RL) if (v.exp <= now) RL.delete(kk);
}
export function rateReset_(k) { RL.delete(k); }

// ---- تاریخ و ساعت ----
export function dStr_(v) { return v === null || v === undefined ? '' : String(v).trim().slice(0, 10); }
export function tStr_(v) {
  const s = v === null || v === undefined ? '' : String(v).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return s;
  return (m[1].length < 2 ? '0' : '') + m[1] + ':' + m[2];
}
export function timeToMin_(s) { const p = String(s).split(':'); return (Number(p[0]) || 0) * 60 + (Number(p[1]) || 0); }
export function minToTime_(m) { const h = Math.floor(m / 60), mm = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm; }
export function dayNum_(d) { const p = String(d).split('-').map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000); }
export function addDaysStr_(d, n) { const p = String(d).split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2]) + n * 86400000).toISOString().slice(0, 10); }
export function weekday_(d) { const p = String(d).split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay(); }
export function absMin_(d, min) { return dayNum_(d) * 1440 + min; }
export function shopNow_(tz) {
  let p;
  try { p = tzFmt(tz || 'Asia/Tehran').formatToParts(new Date()); } catch (e) { p = tzFmt('Asia/Tehran').formatToParts(new Date()); }
  const g = {}; p.forEach((x) => { g[x.type] = x.value; });
  const date = g.year + '-' + g.month + '-' + g.day, time = (g.hour === '24' ? '00' : g.hour) + ':' + g.minute, min = timeToMin_(time);
  return { date: date, time: time, min: min, abs: absMin_(date, min) };
}
export function tzOf_(shop) { return str_(shop && shop.timezone) || 'Asia/Tehran'; }
