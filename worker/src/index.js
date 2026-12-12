import { DAY, json, norm, okDevice, body, getRec, putRec, check, forward, newCode, err_, errOut, nowIso_, hashPassword_, newSalt_, checkPassword_ } from './util.js';
import { runManager, runCustomer, buildReg, getReg, runSearch } from './routes.js';
import { PAY_PLANS, issueNew, renewShop, payCreate, payMail, payStatus, paySubmit, payIssue } from './pay.js';
import { tickJob, nightlyJob } from './jobs.js';
const MAX_SWITCH = 3;
const MAX_DAYS = 36500;
const NEW_PLANS = ['basic', 'pro'];
const PLAN_DEF = {
  basic: { staff: 2, shifts: 2, usdt: 1.49, irt: 199000, fa: 'پایه', en: 'Basic', ar: 'أساسية' },
  pro: { staff: 15, shifts: 3, usdt: 3.99, irt: 499000, fa: 'حرفه‌ای', en: 'Pro', ar: 'احترافية' }
};
const ADMIN_SESSION_TTL = 8 * 60 * 60;
const hex_ = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
async function digest_(text) { return hex_(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }
async function adminSession_(env, exp, nonce, signature) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.ADMIN_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const payload = `${exp}.${nonce}`;
  if (signature) {
    const sig = Uint8Array.from(signature.match(/.{2}/g) || [], (b) => parseInt(b, 16));
    return crypto.subtle.verify('HMAC', key, sig, new TextEncoder().encode(payload));
  }
  return hex_(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)));
}
async function adminAllowed_(req, env) {
  if (!env.ADMIN_KEY) return false;
  if (req.headers.get('x-admin') === env.ADMIN_KEY) return true; // compatibility for the existing Flutter admin
  const h = req.headers.get('authorization') || '', m = /^Bearer\s+(\d{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/i.exec(h);
  if (!m) return false;
  const exp = Number(m[1]);
  if (exp <= Date.now() || exp > Date.now() + ADMIN_SESSION_TTL * 1000 + 30_000) return false;
  try { return await adminSession_(env, m[1], m[2], m[3]); } catch { return false; }
}
async function adminCodes_(env) {
  const out = []; let cursor;
  do {
    const l = await env.CODES.list({ cursor });
    for (const k of l.keys) {
      if (k.metadata && k.metadata.k === 'owner') {
        const r = await getRec(env, k.name, true);
        if (r && r.kind === 'owner') out.push({ code: k.name, plan: r.plan || '', name: r.name || '', shop_id: r.shop || '', created: r.created || 0, used: !!r.device, used_at: r.act || 0, off: !!r.off });
      }
    }
    cursor = l.list_complete ? undefined : l.cursor;
  } while (cursor);
  if (out.some(x => x.shop_id)) {
    const r = await env.DB.prepare('SELECT shop_id,name FROM Shops').all();
    const names = new Map(r.results.map(x => [String(x.shop_id), String(x.name || '')]));
    for (const x of out) x.name = names.get(x.shop_id) || x.name;
  }
  return out.sort((a, b) => b.created - a.created);
}
function daysOf(v, def) {
  const n = Math.floor(Number(v) || def);
  return Math.min(MAX_DAYS, Math.max(1, n));
}
async function cfgNow(env) {
  const r = await env.DB.prepare('SELECT key,value FROM Config').all();
  const o = {};
  r.results.forEach((x) => { o[x.key] = x.value; });
  return o;
}
function planNum_(cfg, k, d) {
  const s = String(cfg[k] == null ? '' : cfg[k]).trim(), v = Number(s);
  return s !== '' && isFinite(v) ? v : d;
}
function planTxt_(cfg, k, d) {
  const s = String(cfg[k] == null ? '' : cfg[k]).trim();
  return s || d;
}
async function planInfo(env) {
  const cfg = await cfgNow(env), out = {};
  for (const k of Object.keys(PLAN_DEF)) {
    const d = PLAN_DEF[k];
    out[k] = {
      staff: planNum_(cfg, 'max_staff_' + k, d.staff),
      shifts: planNum_(cfg, 'max_shifts_' + k, d.shifts),
      usdt: planNum_(cfg, 'price_' + k + '_usdt', d.usdt),
      irt: planNum_(cfg, 'price_' + k + '_irt', d.irt),
      name_fa: planTxt_(cfg, 'plan_name_' + k + '_fa', d.fa),
      name_en: planTxt_(cfg, 'plan_name_' + k + '_en', d.en),
      name_ar: planTxt_(cfg, 'plan_name_' + k + '_ar', d.ar)
    };
  }
  return out;
}
async function setCfg_(env, k, v) {
  const r = await env.DB.prepare('UPDATE Config SET value=? WHERE key=?').bind(String(v), k).run();
  if (!r.meta || r.meta.changes < 1) await env.DB.prepare('INSERT INTO Config(key,value) VALUES(?,?)').bind(k, String(v)).run();
}
async function codeOf(env, b) {
  const c = norm(b.code);
  if (c) return c;
  const id = String(b.shop_id || b.shop || b.id || '').trim();
  if (!id) return '';
  const r = await env.DB.prepare('SELECT license_key FROM Shops WHERE shop_id=?').bind(id).first();
  return r && r.license_key ? norm(r.license_key) : '';
}
async function adminList(env) {
  const owners = [];
  let cursor;
  do {
    const l = await env.CODES.list({ cursor });
    for (const k of l.keys) if (k.metadata && k.metadata.k === 'owner') owners.push({ code: k.name, m: k.metadata });
    cursor = l.list_complete ? undefined : l.cursor;
  } while (cursor);
  const readShops = async () => {
    const r = await env.DB.prepare('SELECT shop_id,name,plan,status,expires_at,license_key FROM Shops').all();
    const by = {};
    for (const s of r.results) if (s.license_key) by[s.license_key] = s;
    return by;
  };
  let byCode = await readShops();
  const miss = owners.filter((o) => !byCode[o.code]).slice(0, 25);
  if (miss.length) {
    const stm = [];
    for (const o of miss) {
      const rec = await getRec(env, o.code, false);
      if (rec && rec.shop) stm.push(env.DB.prepare("UPDATE Shops SET license_key=? WHERE shop_id=? AND (license_key IS NULL OR license_key='')").bind(o.code, rec.shop));
    }
    if (stm.length) { await env.DB.batch(stm); byCode = await readShops(); }
  }
  return Promise.all(owners.map(async (o) => {
    const s = byCode[o.code];
    const rec = await getRec(env, o.code, true);
    let payment = rec && rec.payment ? rec.payment : null;
    if (s && !payment) {
      const paid = await env.DB.prepare("SELECT method,amount,currency,txid,paid_at,phone FROM Payments WHERE license_key=? AND status='paid' ORDER BY paid_at DESC LIMIT 1").bind(o.code).first();
      if (paid) payment = paid;
    }
    return {
      code: o.code, shop_id: s ? s.shop_id : '', name: s ? s.name : (o.m.n || ''), plan: s ? s.plan : (o.m.p || ''),
      expires_at: s ? (s.expires_at || '') : '', status: s ? s.status : '', off: !!(rec && rec.off) || !!o.m.off, dev: !!o.m.dev, created: o.m.at || 0, payment: payment || {}
    };
  }));
}
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), p = url.pathname;
    if (p === '/' && req.method === 'GET') return json({ ok: true, v: 'd1' });
    if (p === '/a' && req.method === 'POST') {
      const b = await body(req), code = norm(b.code);
      if (!code || !okDevice(b.device)) return json({ ok: false, error: 'BAD_CODE' });
      const rec = await getRec(env, code, true);
      if (!rec) return json({ ok: false, error: 'BAD_CODE' });
      if (rec.off) return json({ ok: false, error: 'DISABLED' });
      if (rec.kind === 'pub') return json({ ok: true, kind: 'pub', name: rec.name || '', plan: rec.plan || '' });
      if (rec.kind !== 'owner') return json({ ok: false, error: 'BAD_CODE' });
      const now = Date.now();
      if (rec.device && rec.device !== b.device) {
        if (!b.force) return json({ ok: false, error: 'OTHER_DEVICE' });
        rec.sw = (rec.sw || []).filter((t) => now - t < DAY);
        if (rec.sw.length >= MAX_SWITCH) return json({ ok: false, error: 'SWITCH_LIMIT' });
        rec.sw.push(now);
      }
      rec.device = b.device; rec.act = now;
      await putRec(env, code, rec);
      return json({ ok: true, kind: 'owner', name: rec.name || '', plan: rec.plan || '', license: rec.license || '' });
    }
    if (p === '/p' && req.method === 'POST') {
      const b = await body(req), code = norm(b.code);
      if (!code || !okDevice(b.device)) return json({ ok: false, error: 'BAD_CODE' });
      const r = await check(env, code, b.device);
      if (r.e) return json({ ok: false, error: r.e });
      return json({ ok: true, code: r.rec.pub || '' });
    }
    if (p === '/x' && req.method === 'POST') {
      const code = norm(req.headers.get('x-c')), device = req.headers.get('x-d') || '';
      if (!code) return json({ ok: false, error: 'BAD_CODE' });
      const r = await check(env, code, device);
      if (r.e) return json({ ok: false, error: r.e });
      let b;
      try { b = JSON.parse(await req.text()); } catch (_) { return json({ ok: false, error: 'BAD_REQUEST' }); }
      if (!b || typeof b !== 'object') return json({ ok: false, error: 'BAD_REQUEST' });
      if (r.rec.shop) return json(await runManager(env, r.rec, b));
      try { new URL(r.rec.exec); } catch (_) { return json({ ok: false, error: 'BAD_CONFIG' }); }
      return forward(r.rec.exec, b, env);
    }
    if (p === '/s' && req.method === 'POST') {
      const b = await body(req);
      try {
        if (b.action === 'popular') return json({ ok: true, data: { svc: [], biz: [], grp: [], city: [] } });
        return json({ ok: true, data: runSearch(await getReg(env), b) });
      } catch (e) { return json(errOut(e)); }
    }
    if (p === '/c' && req.method === 'POST') {
      let b;
      try { b = JSON.parse(await req.text()); } catch (_) { return json({ ok: false, error: 'BAD_REQUEST' }); }
      if (!b || typeof b !== 'object') return json({ ok: false, error: 'BAD_REQUEST' });
      return json(await runCustomer(env, b, String(req.headers.get('x-b') || '')));
    }
    if (p === '/config' && req.method === 'GET') {
      const cfg = await cfgNow(env);
      return json({ ok: true, config: { brand: cfg.brand_fa || '', brandEn: cfg.brand_en || '', brandAr: cfg.brand_ar || '', poweredBy: cfg.powered_by_fa || '', poweredByEn: cfg.powered_by_en || '', poweredByAr: cfg.powered_by_ar || '', contact: cfg.brand_contact || '', site: cfg.brand_site || '' } });
    }
    if (p === '/pay' && req.method === 'POST') {
      const b = await body(req);
      try {
        const a = String(b.action || '');
        let data;
        if (a === 'pay_create') data = await payCreate(env, b, req.headers.get('x-c') || '', req.headers.get('x-d') || '');
        else if (a === 'pay_mail') data = await payMail(env, b);
        else if (a === 'pay_submit') data = await paySubmit(env, b);
        else if (a === 'pay_status') data = await payStatus(env, b);
        else if (a === 'plan_info') data = await planInfo(env);
        else throw err_('UNKNOWN_ACTION', 'عملیات نامعتبر است');
        return json({ ok: true, data: data });
      } catch (e) { return json(errOut(e)); }
    }
    if ((p === '/admin' || p === '/admin/') && req.method === 'GET') {
      if (!env.ASSETS) return json({ ok: false, error: 'ADMIN_ASSETS_NOT_CONFIGURED' }, 503);
      return env.ASSETS.fetch(new Request(new URL('/', req.url), req));
    }
    if (p.startsWith('/admin/') && req.method === 'GET') {
      if (!env.ASSETS) return json({ ok: false, error: 'ADMIN_ASSETS_NOT_CONFIGURED' }, 503);
      return env.ASSETS.fetch(req);
    }
    if (p === '/admin/auth' && req.method === 'POST') {
      if (!env.ADMIN_KEY) return json({ ok: false, error: 'ADMIN_NOT_CONFIGURED' }, 503);
      const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
      const rateKey = 'admin_login_rate:' + await digest_(ip);
      const attempts = Number(await env.CODES.get(rateKey)) || 0;
      if (attempts >= 10) return json({ ok: false, error: 'RATE_LIMITED' }, 429);
      const b = await body(req);
      if (typeof b.key !== 'string' || b.key.length > 512 || b.key !== env.ADMIN_KEY) {
        await env.CODES.put(rateKey, String(attempts + 1), { expirationTtl: 600 });
        return json({ ok: false, error: 'BAD_ADMIN_KEY' }, 401);
      }
      await env.CODES.delete(rateKey);
      const exp = Date.now() + ADMIN_SESSION_TTL * 1000;
      const nonce = hex_(crypto.getRandomValues(new Uint8Array(16)));
      const signature = await adminSession_(env, exp, nonce);
      const token = `${exp}.${nonce}.${signature}`;
      return json({ ok: true, token, expires_at: exp });
    }
    if (p === '/admin/logout' && req.method === 'POST') return json({ ok: true });
    if (p.startsWith('/admin/')) {
      if (req.method !== 'POST') return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
      if (!(await adminAllowed_(req, env))) return json({ ok: false, error: 'FORBIDDEN' }, 403);
      const b = await body(req);
      try {
        if (p === '/admin/new') {
          const plan = String(b.plan || 'basic');
          if (NEW_PLANS.indexOf(plan) === -1) return json({ ok: false, error: 'BAD_PLAN' });
          const count = Math.floor(Number(b.count || 1));
          if (!Number.isInteger(count) || count < 1 || count > 100) return json({ ok: false, error: 'BAD_COUNT' });
          const created = [];
          const cardLast4 = String(b.card_last4 || '').replace(/\D/g, '').slice(0, 4);
          const payment = { method: String(b.payment_method || '').slice(0, 30), reference: String(b.payment_reference || '').slice(0, 180), amount: String(b.payment_amount || '').slice(0, 40), phone: String(b.phone || '').slice(0, 40), card_last4: cardLast4, note: String(b.payment_note || '').slice(0, 300), recorded_at: nowIso_() };
          for (let i = 0; i < count; i++) {
            const item = await issueNew(env, { plan: plan, days: daysOf(b.days, 30), name: b.name, phone: b.phone, note: b.note });
            if (Object.values(payment).some((v) => v && v !== payment.recorded_at)) {
              const rec = await getRec(env, item.owner, true);
              rec.payment = payment;
              await putRec(env, item.owner, rec);
            }
            created.push(item);
          }
          ctx.waitUntil(buildReg(env).catch(() => {}));
          return json({ ok: true, codes: created.map((r) => r.owner), items: created.map((r) => ({ code: r.owner, pub: r.pub, shop_id: r.shopId })) });
        }
        if (p === '/admin/adjust') {
          const code = await codeOf(env, b), rec = code && await getRec(env, code, true);
          if (!rec || rec.kind !== 'owner' || !rec.shop) return json({ ok: false, error: 'BAD_CODE' });
          const n = Number(b.days), mode = String(b.mode || 'set');
          if (!Number.isInteger(n) || n < (mode === 'add' ? -36500 : 0) || n > 36500 || !['add','set'].includes(mode)) return json({ ok: false, error: 'BAD_VALUE' });
          const shop = await env.DB.prepare('SELECT expires_at FROM Shops WHERE shop_id=?').bind(rec.shop).first();
          if (!shop) return json({ ok: false, error: 'NOT_FOUND' });
          const now = Date.now(), current = Date.parse(shop.expires_at || '');
          const base = mode === 'set' ? now : (Number.isFinite(current) && current > now ? current : now);
          const expiry = new Date(Math.max(0, base + n * DAY)).toISOString();
          await env.DB.prepare('UPDATE Shops SET expires_at=?,status=? WHERE shop_id=?').bind(expiry, rec.off ? 'deactive' : 'active', rec.shop).run();
          ctx.waitUntil(buildReg(env).catch(() => {}));
          return json({ ok: true, expires_at: expiry });
        }
        if (p === '/admin/codes') return json({ ok: true, items: await adminCodes_(env) });
        if (p === '/admin/accounts') {
          const code = await codeOf(env, b), rec = code && await getRec(env, code, true);
          if (!rec || rec.kind !== 'owner' || !rec.shop) return json({ ok: false, error: 'BAD_CODE' });
          const r = await env.DB.prepare('SELECT manager_id,shop_id,username,role,staff_id,created_at FROM Managers WHERE shop_id=? ORDER BY created_at').bind(rec.shop).all();
          return json({ ok: true, items: r.results });
        }
        if (p === '/admin/reset_pass') {
          const code = await codeOf(env, b), rec = code && await getRec(env, code, true);
          if (!rec || rec.kind !== 'owner' || !rec.shop) return json({ ok: false, error: 'BAD_CODE' });
          const managerId = String(b.manager_id || '');
          const m = await env.DB.prepare('SELECT manager_id,shop_id FROM Managers WHERE manager_id=? AND shop_id=?').bind(managerId, rec.shop).first();
          if (!m) return json({ ok: false, error: 'NOT_FOUND' });
          checkPassword_(b.password);
          const salt = newSalt_(), hash = hashPassword_(String(b.password), salt);
          await env.DB.prepare('UPDATE Managers SET password_hash=?,salt=?,token=\'\' WHERE manager_id=? AND shop_id=?').bind(hash, salt, managerId, rec.shop).run();
          return json({ ok: true });
        }
        if (p === '/admin/extend' || p === '/admin/unlimited') {
          const code = await codeOf(env, b), rec = code && (await getRec(env, code, true));
          if (!rec || !rec.shop) return json({ ok: false, error: 'BAD_CODE' });
          const days = p === '/admin/unlimited' ? MAX_DAYS : daysOf(b.days, 30);
          await renewShop(env, rec.shop, String(b.plan || rec.plan), days, code);
          ctx.waitUntil(buildReg(env).catch(() => {}));
          return json({ ok: true });
        }
        if (p === '/admin/add') {
          if (!b.exec) return json({ ok: false, error: 'EXEC_REQUIRED' });
          const owner = newCode(), pub = newCode(), now = Date.now();
          await putRec(env, pub, { kind: 'pub', exec: b.exec, name: b.name || '', plan: b.plan || '', owner: owner, created: now });
          await putRec(env, owner, { kind: 'owner', exec: b.exec, license: b.license || '', name: b.name || '', plan: b.plan || '', pub: pub, note: b.note || '', device: '', sw: [], created: now });
          return json({ ok: true, code: owner, pub: pub });
        }
        if (p === '/admin/list') return json({ ok: true, items: await adminList(env) });
        if (p === '/admin/get') {
          const code = await codeOf(env, b), rec = code && (await getRec(env, code, true));
          if (!rec) return json({ ok: false, error: 'BAD_CODE' });
          let shop = null;
          if (rec.shop) shop = await env.DB.prepare('SELECT shop_id,name,plan,status,expires_at,created_at FROM Shops WHERE shop_id=?').bind(rec.shop).first();
          return json({ ok: true, code: code, pub: rec.pub || '', rec: rec, shop: shop });
        }
        if (p === '/admin/refresh') { const d = await buildReg(env); return json({ ok: true, shops: d.cards.length }); }
        if (p === '/admin/set') {
          const code = await codeOf(env, b), rec = code && (await getRec(env, code, true));
          if (!rec || rec.kind !== 'owner') return json({ ok: false, error: 'BAD_CODE' });
          const planOk = (x) => PAY_PLANS.indexOf(x) !== -1 || x === 'personal';
          if (rec.shop && typeof b.plan === 'string' && !planOk(b.plan)) return json({ ok: false, error: 'BAD_PLAN' });
          if (typeof b.off === 'boolean') rec.off = b.off;
          if (b.resetDevice) { rec.device = ''; rec.sw = []; }
          for (const f of ['exec', 'license', 'name', 'plan', 'note']) if (typeof b[f] === 'string') rec[f] = b[f];
          await putRec(env, code, rec);
          const pubRec = rec.pub && (await getRec(env, rec.pub, true));
          if (pubRec) { pubRec.exec = rec.exec; pubRec.off = rec.off; pubRec.name = rec.name; pubRec.plan = rec.plan; await putRec(env, rec.pub, pubRec); }
          if (rec.shop) {
            const stm = [];
            if (typeof b.off === 'boolean') stm.push(env.DB.prepare('UPDATE Shops SET status=? WHERE shop_id=?').bind(b.off ? 'deactive' : 'active', rec.shop));
            if (typeof b.name === 'string' && b.name.trim()) stm.push(env.DB.prepare('UPDATE Shops SET name=? WHERE shop_id=?').bind(b.name.trim().slice(0, 60), rec.shop));
            if (typeof b.plan === 'string') stm.push(env.DB.prepare('UPDATE Shops SET plan=? WHERE shop_id=?').bind(b.plan, rec.shop));
            if (stm.length) { await env.DB.batch(stm); ctx.waitUntil(buildReg(env).catch(() => {})); }
          }
          return json({ ok: true });
        }
        if (p === '/admin/delete') {
          const code = await codeOf(env, b), rec = code && (await getRec(env, code, true));
          if (!rec || rec.kind !== 'owner') return json({ ok: false, error: 'BAD_CODE' });
          if (rec.shop) {
            const id = rec.shop, db = env.DB, stm = [];
            for (const t of ['Bookings', 'Staff', 'Services', 'TimeOff', 'Winback', 'Managers', 'Invites', 'Shops']) stm.push(db.prepare('DELETE FROM ' + t + ' WHERE shop_id=?').bind(id));
            stm.push(db.prepare('DELETE FROM Ver WHERE shop_id=?').bind(id));
            stm.push(db.prepare('DELETE FROM VerGuard WHERE k LIKE ?').bind(id + ':%'));
            await db.batch(stm);
          }
          rec.off = true; await putRec(env, code, rec);
          await env.CODES.delete(code);
          if (rec.pub) {
            const pr = await getRec(env, rec.pub, true);
            if (pr) { pr.off = true; await putRec(env, rec.pub, pr); }
            await env.CODES.delete(rec.pub);
          }
          ctx.waitUntil(buildReg(env).catch(() => {}));
          return json({ ok: true });
        }
        if (p === '/admin/brand_get') {
          const cfg = await cfgNow(env);
          return json({ ok: true, config: { brand_fa: cfg.brand_fa || '', brand_en: cfg.brand_en || '', brand_ar: cfg.brand_ar || '', powered_fa: cfg.powered_by_fa || '', powered_en: cfg.powered_by_en || '', powered_ar: cfg.powered_by_ar || '', contact: cfg.brand_contact || '', site: cfg.brand_site || '' } });
        }
        if (p === '/admin/brand_set') {
          const fields = { brand_fa: 30, brand_en: 30, brand_ar: 30, powered_fa: 80, powered_en: 80, powered_ar: 80, contact: 300, site: 200 };
          for (const [field, max] of Object.entries(fields)) {
            if (b[field] === undefined) continue;
            const value = String(b[field]).replace(/[\u0000-\u001f]/g, ' ').trim();
            if (value.length > max) return json({ ok: false, error: 'BAD_VALUE' });
            if (field === 'site' && value) { let u; try { u = new URL(value); } catch (_) { return json({ ok: false, error: 'BAD_VALUE' }); } if (u.protocol !== 'https:' || !u.hostname) return json({ ok: false, error: 'BAD_VALUE' }); }
            const key = field === 'contact' ? 'brand_contact' : field === 'site' ? 'brand_site' : field.startsWith('powered_') ? `powered_by_${field.slice(8)}` : field;
            await setCfg_(env, key, value);
          }
          return json({ ok: true, config: (await cfgNow(env)) });
        }
        if (p === '/admin/plans_get') return json({ ok: true, plans: await planInfo(env) });
        if (p === '/admin/plans_set') {
          const plan = String(b.plan || '');
          if (!PLAN_DEF[plan]) return json({ ok: false, error: 'BAD_PLAN' });
          const rules = {
            staff: ['max_staff_' + plan, 1, 30],
            shifts: ['max_shifts_' + plan, 1, 5],
            usdt: ['price_' + plan + '_usdt', 0, 100000],
            irt: ['price_' + plan + '_irt', 0, 1000000000]
          };
          const sets = [];
          for (const f of Object.keys(rules)) {
            if (b[f] === undefined || b[f] === null || String(b[f]).trim() === '') continue;
            const v = Number(b[f]);
            if (!isFinite(v) || v < rules[f][1] || v > rules[f][2]) return json({ ok: false, error: 'BAD_VALUE' });
            sets.push([rules[f][0], f === 'staff' || f === 'shifts' || f === 'irt' ? Math.floor(v) : v]);
          }
          for (const l of ['fa', 'en', 'ar']) {
            const s = typeof b['name_' + l] === 'string' ? b['name_' + l].trim().slice(0, 40) : '';
            if (s) sets.push(['plan_name_' + plan + '_' + l, s]);
          }
          for (const kv of sets) await setCfg_(env, kv[0], kv[1]);
          return json({ ok: true, plans: await planInfo(env) });
        }
        if (p === '/admin/pay_list') {
          const r = await env.DB.prepare("SELECT pay_id,plan,months,amount,currency,method,status,txid,shop_name,phone,error,created_at,expires_at,paid_at FROM Payments WHERE kind='order' ORDER BY created_at DESC LIMIT 100").all();
          return json({ ok: true, items: r.results });
        }
        if (p === '/admin/mail_list') {
          const r = await env.DB.prepare("SELECT pay_id,plan,months,contact,phone,shop_name,note,created_at FROM Payments WHERE kind='mail' ORDER BY created_at DESC LIMIT 100").all();
          return json({ ok: true, items: r.results });
        }
        if (p === '/admin/pay_approve') {
          const o = await env.DB.prepare("SELECT * FROM Payments WHERE pay_id=? AND kind='order'").bind(String(b.pay_id || '')).first();
          if (!o) return json({ ok: false, error: 'PAY_NOT_FOUND' });
          if (o.status === 'rejected') return json({ ok: false, error: 'PAY_CLOSED' });
          if (o.status !== 'paid') await env.DB.prepare("UPDATE Payments SET status='paid', paid_at=?, error='' WHERE pay_id=?").bind(nowIso_(), o.pay_id).run();
          const r = o.license_key ? o : await payIssue(env, Object.assign({}, o, { status: 'paid' }));
          return json({ ok: true, code: r.license_key });
        }
        if (p === '/admin/pay_reject') {
          await env.DB.prepare("UPDATE Payments SET status='rejected' WHERE pay_id=? AND status!='paid'").bind(String(b.pay_id || '')).run();
          return json({ ok: true });
        }
      } catch (e) { return json(errOut(e)); }
    }
    return json({ ok: false, error: 'NOT_FOUND' }, 404);
  },
  async scheduled(event, env, ctx) {
    if (String(event.cron || '').startsWith('*/10')) ctx.waitUntil(tickJob(env));
    else ctx.waitUntil(nightlyJob(env));
  },
};
