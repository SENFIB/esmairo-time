import { err_, str_, uid_, newCode, norm, check, putRec, getRec, cleanText_, cleanPhone_, cleanDevice_, rateCheck_, rateFail_, addDaysIso_, nowIso_ } from './util.js';
import { loadCfg, Store, runSync, appendRow_, updateRow_, findShop_, withStore, cleanTimezone_ } from './d1.js';
import { slotStepOf_, cancelBeforeOf_ } from './plan.js';

const PAY_DISCOUNT = { 1: 0, 3: 10, 6: 15, 9: 20, 12: 25 };
export const PAY_PLANS = ['basic', 'pro', 'special'];
const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const TRANSFER_TOPIC = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const TRON_API = 'https://api.trongrid.io';

export async function issueNew(env, o) {
  const cfg = await loadCfg(env.DB), shopId = 'S' + uid_(), owner = newCode(), pub = newCode(), now = Date.now();
  const name = cleanText_(o.name, 60) || 'New business';
  let phone = '';
  try { if (o.phone) phone = cleanPhone_(o.phone); } catch (e) { phone = ''; }
  await putRec(env, pub, { kind: 'pub', shop: shopId, name: name, plan: o.plan, owner: owner, created: now });
  await putRec(env, owner, { kind: 'owner', shop: shopId, name: name, plan: o.plan, pub: pub, note: o.note || '', device: '', sw: [], created: now });
  const st = new Store(env.DB, shopId);
  runSync(st, cfg, () => {
    appendRow_('Shops', {
      shop_id: shopId, name: name, phone: phone, address: '', city: '', plan: o.plan, status: 'active', license_key: owner, expires_at: addDaysIso_(new Date(now), o.days),
      language: 'fa', calendar: 'jalali', created_at: new Date(now).toISOString(), description: '', photo_url: '', timezone: cleanTimezone_(''),
      buffer_min: Number(cfg.default_buffer_min) || 0, slot_step_min: slotStepOf_({}), overtime_min: Number(cfg.default_overtime_min) || 0, cancel_before_min: cancelBeforeOf_({}),
      currency: 'toman', rating_sum: 0, rating_count: 0, rules: '', gender: 'both', book_mode: '', book_days: '', weekly_off: '', biz_type: ''
    });
  });
  await st.flush();
  return { shopId: shopId, owner: owner, pub: pub };
}

export async function renewShop(env, shopId, plan, days, ownerCode) {
  await withStore(env, (s) => s.loadShop(shopId, { lite: true, noBook: true }), () => {
    const sh = findShop_(shopId);
    if (!sh) throw err_('NOT_FOUND', 'کسب‌وکار پیدا نشد');
    const now = new Date(), exp = sh.expires_at ? new Date(str_(sh.expires_at)) : null;
    const still = exp && !isNaN(exp.getTime()) && exp > now && String(sh.status) === 'active';
    updateRow_('Shops', sh._row, { plan: plan, status: 'active', expires_at: addDaysIso_(still ? exp : now, days) });
  });
  const rec = ownerCode && (await getRec(env, ownerCode, true));
  if (rec) {
    rec.plan = plan; await putRec(env, ownerCode, rec);
    const pr = rec.pub && (await getRec(env, rec.pub, true));
    if (pr) { pr.plan = plan; await putRec(env, rec.pub, pr); }
  }
}

function pcfg(cfg, k, d) { const v = cfg[k]; return v === undefined || String(v).trim() === '' ? d : String(v).trim(); }

function b58hex20(a) {
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = 0n;
  for (const ch of String(a || '').trim()) { const v = A.indexOf(ch); if (v < 0) return null; n = n * 58n + BigInt(v); }
  const h = n.toString(16).padStart(50, '0');
  if (h.length !== 50 || h.slice(0, 2) !== '41') return null;
  return h.slice(2, 42);
}

// قیمت ماهانه × ماه × (۱۰۰ - تخفیف)، با دو رقم اعشار (مثلاً ۱٫۴۹ یا ۴٫۰۲)
function payTotal(cfg, plan, months) {
  const m = Number(pcfg(cfg, 'price_' + plan + '_usdt', 0));
  if (!(m > 0)) return 0;
  const cents = Math.round(m * months * (100 - (PAY_DISCOUNT[months] || 0)));
  return Math.max(0.01, cents / 100);
}

const payDays = (m) => (m === 12 ? 365 : m * 30);

function payOut(o) {
  const m = Number(o.months) || 0;
  return { pay_id: o.pay_id, plan: o.plan, months: m, days: payDays(m), method: 'usdt', amount: String(o.amount), currency: 'USDT', status: o.status, expires_at: o.expires_at, license_key: o.status === 'paid' ? str_(o.license_key) : '' };
}

export async function payCreate(env, b, hCode, hDev) {
  const dev = cleanDevice_(b.device_id), plan = String(b.plan || '').trim().toLowerCase(), months = Number(b.months);
  if (PAY_PLANS.indexOf(plan) === -1) throw err_('PAY_NOT_AUTO', 'این پلن خرید خودکار ندارد');
  if (!Object.prototype.hasOwnProperty.call(PAY_DISCOUNT, months)) throw err_('BAD_REQUEST', 'مدت نامعتبر است');
  const rk = 'payc:' + dev;
  rateCheck_(rk, 15); rateFail_(rk, 3600);
  const cfg = await loadCfg(env.DB), addr = pcfg(cfg, 'usdt_address', '');
  if (!b58hex20(addr)) throw err_('PAY_DISABLED', 'پرداخت با تتر فعلاً فعال نیست');
  const total = payTotal(cfg, plan, months);
  if (total <= 0) throw err_('PAY_NOT_FOR_SALE', 'این پلن فعلاً برای فروش نیست');
  let note = '';
  if (hCode) {
    const code = norm(hCode), r = await check(env, code, hDev);
    if (r.e || r.rec.kind !== 'owner' || !r.rec.shop) throw err_('BAD_CODE', 'کد معتبر نیست');
    note = 'renew:' + r.rec.shop + ':' + code;
  }
  const since = new Date(Date.now() - 86400000).toISOString();
  const used = {};
  (await env.DB.prepare("SELECT amount FROM Payments WHERE kind='order' AND method='usdt' AND status='pending' AND created_at>?").bind(since).all()).results.forEach((r) => { used[String(r.amount)] = true; });
  let amt, tries = 0;
  do { amt = (total + Math.floor(Math.random() * 49 + 1) / 1000).toFixed(3); tries++; } while (used[amt] && tries < 80);
  if (used[amt]) throw err_('PAY_BUSY', 'سفارش‌ها زیاد است، چند دقیقه بعد دوباره تلاش کنید');
  const now = new Date(), o = {
    pay_id: 'P' + uid_(), kind: 'order', plan: plan, months: months, amount: amt, currency: 'USDT', method: 'usdt', status: 'pending', device_id: dev,
    shop_name: cleanText_(b.shop_name, 60), phone: String(b.phone || '').slice(0, 20), contact: cleanText_(b.email, 80), note: note,
    created_at: now.toISOString(), expires_at: new Date(now.getTime() + 180 * 60000).toISOString()
  };
  const ks = Object.keys(o);
  await env.DB.prepare('INSERT INTO Payments(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').bind(...ks.map((k) => o[k])).run();
  const out = payOut(o);
  out.address = addr; out.network = 'TRC20';
  return out;
}

// درخواست خرید با ایمیل (فارسی): ذخیره در D1 با قفل ۲۴ ساعته برای ایمیل و دستگاه
export async function payMail(env, b) {
  const dev = cleanDevice_(b.device_id), plan = String(b.plan || '').trim().toLowerCase(), months = Number(b.months);
  if (PAY_PLANS.indexOf(plan) === -1) throw err_('BAD_REQUEST', 'پلن نامعتبر است');
  if (!Object.prototype.hasOwnProperty.call(PAY_DISCOUNT, months)) throw err_('BAD_REQUEST', 'مدت نامعتبر است');
  const email = String(b.email || '').trim().toLowerCase().slice(0, 80);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err_('BAD_EMAIL', 'ایمیل معتبر نیست');
  const rk = 'paym:' + dev;
  rateCheck_(rk, 20); rateFail_(rk, 3600);
  const since = new Date(Date.now() - 86400000).toISOString();
  const dup = await env.DB.prepare("SELECT pay_id FROM Payments WHERE kind='mail' AND created_at>? AND (contact=? OR device_id=?) LIMIT 1").bind(since, email, dev).first();
  if (dup) throw err_('MAIL_LIMIT', 'در ۲۴ ساعت گذشته یک درخواست ثبت شده است. لطفاً منتظر پاسخ بمانید');
  const now = new Date(), o = {
    pay_id: 'M' + uid_(), kind: 'mail', plan: plan, months: months, amount: '', currency: 'IRT', method: 'mail', status: 'request', device_id: dev,
    shop_name: cleanText_(b.shop_name, 60), phone: String(b.phone || '').slice(0, 20), contact: email, note: 'lang:' + String(b.lang || 'fa').slice(0, 5),
    created_at: now.toISOString(), expires_at: new Date(now.getTime() + 86400000).toISOString()
  };
  const ks = Object.keys(o);
  await env.DB.prepare('INSERT INTO Payments(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').bind(...ks.map((k) => o[k])).run();
  return { pay_id: o.pay_id, status: 'request' };
}

async function payRow(env, b) {
  const dev = cleanDevice_(b.device_id);
  const o = await env.DB.prepare("SELECT * FROM Payments WHERE pay_id=? AND kind='order'").bind(String(b.pay_id || '').trim()).first();
  if (!o || o.device_id !== dev) throw err_('PAY_NOT_FOUND', 'سفارش پیدا نشد');
  return o;
}

export async function payStatus(env, b) {
  const rk = 'payst:' + cleanDevice_(b.device_id);
  rateCheck_(rk, 120); rateFail_(rk, 3600);
  return payOut(await payRow(env, b));
}

export async function payIssue(env, o) {
  const days = payDays(Number(o.months)), note = str_(o.note);
  let key = '';
  if (note.startsWith('renew:')) {
    const p = note.split(':');
    await renewShop(env, p[1], o.plan, days, p[2]);
    key = p[2];
  } else key = (await issueNew(env, { plan: o.plan, days: days, name: o.shop_name, phone: o.phone })).owner;
  await env.DB.prepare('UPDATE Payments SET license_key=? WHERE pay_id=?').bind(key, o.pay_id).run();
  return Object.assign({}, o, { license_key: key });
}

export async function paySubmit(env, b) {
  const dev = cleanDevice_(b.device_id), rk = 'pays:' + dev;
  rateCheck_(rk, 20); rateFail_(rk, 3600);
  const txid = String(b.txid || '').trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(txid)) throw err_('PAY_BAD_TXID', 'TXID معتبر نیست');
  let o = await payRow(env, b);
  if (o.status === 'paid') { if (!o.license_key) o = await payIssue(env, o); return payOut(o); }
  if (o.status !== 'pending') throw err_('PAY_CLOSED', 'این سفارش بسته شده است');
  if (Date.now() - new Date(o.created_at).getTime() > 86400000) throw err_('PAY_EXPIRED', 'مهلت این سفارش تمام شده است');
  const dup = await env.DB.prepare("SELECT 1 AS x FROM Payments WHERE txid=? AND pay_id!=? AND status IN ('paid','review')").bind(txid, o.pay_id).first();
  if (dup) throw err_('PAY_TXID_USED', 'این TXID قبلاً استفاده شده است');
  const cfg = await loadCfg(env.DB), addr = pcfg(cfg, 'usdt_address', ''), me = b58hex20(addr), usdt = b58hex20(USDT_CONTRACT);
  if (!me) throw err_('PAY_DISABLED', 'پرداخت با تتر فعلاً فعال نیست');
  let res, j;
  try {
    res = await fetch(TRON_API + '/walletsolidity/gettransactioninfobyid', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, env.TRONGRID_KEY ? { 'TRON-PRO-API-KEY': env.TRONGRID_KEY } : {}), body: JSON.stringify({ value: txid }) });
    if (res.status !== 200) throw new Error('http ' + res.status);
    j = JSON.parse(await res.text());
  } catch (e) { throw err_('PAY_CHAIN_BUSY', 'شبکه در دسترس نیست، کمی بعد دوباره تلاش کنید'); }
  if (!j || !j.id) throw err_('PAY_NOT_CONFIRMED', 'تراکنش هنوز تأیید نشده، چند دقیقه بعد دوباره امتحان کنید');
  const rr = j.receipt && j.receipt.result;
  if (rr && rr !== 'SUCCESS') throw err_('PAY_TX_FAILED', 'این تراکنش ناموفق بوده است');
  let got = -1;
  (Array.isArray(j.log) ? j.log : []).forEach((lg) => {
    let a = String(lg.address || '').toLowerCase().replace(/^0x/, '');
    if (a.length === 42) a = a.slice(2);
    const t = lg.topics || [];
    if (a !== usdt || t.length < 3) return;
    if (String(t[0]).toLowerCase().replace(/^0x/, '') !== TRANSFER_TOPIC) return;
    if (String(t[2]).toLowerCase().replace(/^0x/, '').slice(-40) !== me) return;
    const data = String(lg.data || '').replace(/^0x/, ''), v = data ? Number('0x' + data) / 1e6 : NaN;
    if (isFinite(v)) got = (got < 0 ? 0 : got) + v;
  });
  if (got < 0) throw err_('PAY_NO_TRANSFER', 'در این تراکنش واریز USDT به کیف پول ما پیدا نشد');
  const ts = Number(j.blockTimeStamp) || 0;
  if (ts && ts < new Date(o.created_at).getTime() - 60000) throw err_('PAY_TX_OLD', 'این تراکنش قبل از ساخت سفارش انجام شده است');
  if (!(Math.abs(got - Number(o.amount)) < 0.0005)) {
    await env.DB.prepare("UPDATE Payments SET status='review', txid=?, error=? WHERE pay_id=? AND status='pending'").bind(txid, 'مبلغ واریزی ' + got + ' با مبلغ سفارش ' + o.amount + ' فرق دارد', o.pay_id).run();
    throw err_('PAY_AMOUNT_MISMATCH', 'مبلغ واریزی با سفارش یکی نیست. برای بررسی ثبت شد');
  }
  const paidAt = nowIso_();
  const c = await env.DB.prepare("UPDATE Payments SET status='paid', txid=?, paid_at=?, error='' WHERE pay_id=? AND status='pending'").bind(txid, paidAt, o.pay_id).run();
  if (!c.meta || c.meta.changes !== 1) return payOut(await payRow(env, b));
  o = Object.assign({}, o, { status: 'paid', txid: txid, paid_at: paidAt });
  return payOut(await payIssue(env, o));
}
