import { DAY, json, norm, okDevice, body, getRec, putRec, check, forward, newCode, err_, errOut, nowIso_ } from './util.js';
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
  return owners.map((o) => {
    const s = byCode[o.code];
    return {
      code: o.code, shop_id: s ? s.shop_id : '', name: s ? s.name : (o.m.n || ''), plan: s ? s.plan : (o.m.p || ''),
      expires_at: s ? (s.expires_at || '') : '', status: s ? s.status : '', off: !!o.m.off, dev: !!o.m.dev, created: o.m.at || 0
    };
  });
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
    if (p.startsWith('/admin/')) {
      if (!env.ADMIN_KEY || req.headers.get('x-admin') !== env.ADMIN_KEY) return json({ ok: false, error: 'FORBIDDEN' }, 403);
      const b = await body(req);
      try {
        if (p === '/admin/new') {
          const plan = String(b.plan || 'basic');
          if (NEW_PLANS.indexOf(plan) === -1) return json({ ok: false, error: 'BAD_PLAN' });
          const r = await issueNew(env, { plan: plan, days: daysOf(b.days, 30), name: b.name, phone: b.phone, note: b.note });
          ctx.waitUntil(buildReg(env).catch(() => {}));
          return json({ ok: true, code: r.owner, pub: r.pub, shop_id: r.shopId });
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
          const r = await env.DB.prepare("SELECT pay_id,plan,months,amount,status,txid,shop_name,phone,error,created_at FROM Payments WHERE kind='order' AND status IN ('review','pending','paid') ORDER BY created_at DESC LIMIT 50").all();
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
