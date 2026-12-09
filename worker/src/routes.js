import { err_, errOut, str_, idList_, nrm, cleanDevice_, addDaysStr_ } from './util.js';
import { fromDb, loadCfg, runSync, Store, withStore } from './d1.js';
import { shopLive_, bizGroupOf_, bizKey_, API_BIZ_WORDS_, cleanBizLoose_, assertSubscription_ } from './plan.js';
import { calMonthRoute_, calPartsRoute_ } from './cal.js';
import { registerShop_, login_, me_, logout_, renew_, authenticate_ } from './auth.js';
import { shopUpdate_, timeoffList_, timeoffAdd_, timeoffRemove_, winbackList_, winbackSet_, storeGet_, storeSave_ } from './shop.js';
import { staffList_, staffAdd_, staffUpdate_, staffRemove_, ownerBarber_, inviteCreate_, inviteRevoke_, joinWithInvite_, serviceList_, serviceSave_, serviceAddMany_, serviceRemove_ } from './staff.js';
import { slots_, book_, myBookings_, customerCancel_, customerCheckin_, customerRate_, bookingsList_, bookingManual_, bookingCancel_, bookingFinish_, bookingNoShow_ } from './book.js';
import { shopCard_, shopDetail_, adActive_, normAdCode_, adGet_, adSave_, adRedeem_ } from './detail.js';

const REG_KEY = '_reg', REG_EVERY = 600000;
let regC = null;

const M = {
  register_shop: { fn: registerShop_, auth: false }, login: { fn: login_, auth: false }, join_with_invite: { fn: joinWithInvite_, auth: false },
  cal_month: { fn: calMonthRoute_, pure: true }, cal_parts: { fn: calPartsRoute_, pure: true },
  me: { fn: me_, auth: true, allowExpired: true }, logout: { fn: logout_, auth: true, allowExpired: true },
  renew: { fn: renew_, auth: true, allowExpired: true, owner: true },
  shop_update: { fn: shopUpdate_, auth: true, owner: true },
  staff_list: { fn: staffList_, auth: true }, staff_add: { fn: staffAdd_, auth: true, owner: true }, staff_update: { fn: staffUpdate_, auth: true },
  staff_remove: { fn: staffRemove_, auth: true, owner: true }, owner_barber: { fn: ownerBarber_, auth: true, owner: true },
  invite_create: { fn: inviteCreate_, auth: true, owner: true }, invite_revoke: { fn: inviteRevoke_, auth: true, owner: true },
  service_list: { fn: serviceList_, auth: true }, service_save: { fn: serviceSave_, auth: true, owner: true },
  service_add_many: { fn: serviceAddMany_, auth: true, owner: true }, service_remove: { fn: serviceRemove_, auth: true, owner: true },
  timeoff_list: { fn: timeoffList_, auth: true }, timeoff_add: { fn: timeoffAdd_, auth: true }, timeoff_remove: { fn: timeoffRemove_, auth: true },
  bookings_list: { fn: bookingsList_, auth: true }, booking_manual: { fn: bookingManual_, auth: true }, booking_cancel: { fn: bookingCancel_, auth: true },
  booking_finish: { fn: bookingFinish_, auth: true }, booking_noshow: { fn: bookingNoShow_, auth: true },
  winback_list: { fn: winbackList_, auth: true, owner: true }, winback_set: { fn: winbackSet_, auth: true, owner: true },
  ad_get: { fn: adGet_, auth: true, owner: true }, ad_save: { fn: adSave_, auth: true, owner: true }, ad_redeem: { fn: adRedeem_, auth: true, owner: true },
  store_get: { fn: storeGet_, auth: true, owner: true }, store_save: { fn: storeSave_, auth: true, owner: true }
};
const C = { shop_detail: shopDetail_, slots: slots_, book: book_, my_bookings: myBookings_, customer_cancel: customerCancel_, customer_checkin: customerCheckin_, customer_rate: customerRate_ };
const C_CUSTOMER = new Set(['my_bookings', 'customer_cancel', 'customer_checkin', 'customer_rate']);

export async function runManager(env, rec, b) {
  try {
    const act = String(b.action || ''), def = M[act];
    if (!def) throw err_('UNKNOWN_ACTION', 'عملیات نامعتبر است');
    if (def.pure) return { ok: true, data: runSync(new Store(env.DB), await loadCfg(env.DB), () => def.fn(b)) };
    const rt = { shopId: rec.shop, kind: rec.kind, taken: false, adRow: null };
    if (act === 'register_shop' || act === 'join_with_invite') {
      const u = String(b.username || '').trim().toLowerCase();
      rt.taken = !!(await env.DB.prepare('SELECT 1 AS x FROM Managers WHERE username=?').bind(u).first());
    }
    if (act === 'ad_redeem') {
      const row = await env.DB.prepare('SELECT * FROM AdCodes WHERE code=?').bind(normAdCode_(b.code)).first();
      rt.adRow = row ? fromDb(row) : null;
    }
    const f = String(b.date_from || '').slice(0, 10);
    const opts = { lite: false, minDate: act === 'bookings_list' && /^\d{4}-\d{2}-\d{2}$/.test(f) && f < addDaysStr_(new Date().toISOString().slice(0, 10), -2) ? f : null };
    const data = await withStore(env, (s) => s.loadShop(rec.shop, opts), () => {
      let ctx = null;
      if (def.auth) {
        ctx = authenticate_(b);
        if (def.owner && ctx.manager.role !== 'owner') throw err_('FORBIDDEN', 'این کار فقط برای صاحب کسب‌وکار است');
        if (!def.allowExpired) assertSubscription_(ctx.shop);
      }
      return def.fn(b, ctx, rt);
    });
    return { ok: true, data: data };
  } catch (e) { return errOut(e); }
}

export async function runCustomer(env, b, pid) {
  try {
    const act = String(b.action || '');
    if (act === 'cal_month' || act === 'cal_parts') return { ok: true, data: runSync(new Store(env.DB), await loadCfg(env.DB), () => (act === 'cal_month' ? calMonthRoute_(b) : calPartsRoute_(b))) };
    if (act === 'ads_list') return { ok: true, data: await adsList(env, b) };
    const fn = C[act];
    if (!fn) throw err_('FORBIDDEN', 'دسترسی مجاز نیست');
    let loader;
    if (C_CUSTOMER.has(act)) { const dev = cleanDevice_(b.device_id); loader = (s) => s.loadCustomer(dev); }
    else {
      const shopId = String(b.shop_id || pid || '');
      b.shop_id = shopId;
      loader = (s) => s.loadShop(shopId, { lite: true });
    }
    return { ok: true, data: await withStore(env, loader, () => fn(b)) };
  } catch (e) { return errOut(e); }
}

export async function buildReg(env) {
  const db = env.DB, cfg = await loadCfg(db);
  const [a, bb] = await db.batch([
    db.prepare("SELECT rowid AS _row,* FROM Shops WHERE status='active' LIMIT 3000"),
    db.prepare('SELECT shop_id,name,cat FROM Services WHERE active=1')
  ]);
  const st = new Store(db, '');
  st.t.Shops = a.results.map(fromDb);
  const sv = {};
  for (const r of bb.results) {
    const o = sv[r.shop_id] || (sv[r.shop_id] = { names: [], cats: {} });
    o.names.push(r.name || '');
    if (r.cat) o.cats[r.cat] = 1;
  }
  const cards = runSync(st, cfg, () => {
    const out = [];
    st.t.Shops.forEach((s) => {
      if (!shopLive_(s)) return;
      const c = shopCard_(s, false), g = bizGroupOf_(bizKey_(s)), x = sv[str_(s.shop_id)] || { names: [], cats: {} };
      c.lat = s.lat === '' ? null : Number(s.lat); c.lng = s.lng === '' ? null : Number(s.lng);
      c.svc_names = x.names.join(' '); c.kw = API_BIZ_WORDS_[g]; c.cats = Object.keys(x.cats); c.grp = g; c.svc_count = x.names.length; c.pid = c.shop_id;
      if (adActive_(s)) { c.ad_text = str_(s.ad_text); c.ad_cats = idList_(s.ad_cats); }
      out.push(c);
    });
    return out.slice(0, 2500);
  });
  const doc = { t: Date.now(), cards: cards };
  await env.CODES.put(REG_KEY, JSON.stringify(doc));
  regC = { t: Date.now(), v: doc };
  return doc;
}

export async function getReg(env) {
  if (regC && Date.now() - regC.t < 60000) return regC.v;
  let doc = await env.CODES.get(REG_KEY, 'json');
  if (!doc || !Array.isArray(doc.cards) || Date.now() - (doc.t || 0) > REG_EVERY) doc = await buildReg(env);
  regC = { t: Date.now(), v: doc };
  return doc;
}

export function runSearch(doc, b) {
  const tokens = nrm(String(b.q || '').slice(0, 40)).split(' ').filter(Boolean), city = nrm(b.city || '');
  const g = String(b.gender == null ? '' : b.gender).trim().toLowerCase(), gender = g === 'men' || g === 'women' ? g : '';
  const bt = String(b.biz_type || '').trim().toLowerCase(), grp = String(b.biz_group || '').trim().toLowerCase(), cat = String(b.cat || '').trim();
  const cities = {}, out = [];
  for (const c of (doc && doc.cards) || []) {
    if (c.city) cities[nrm(c.city)] = c.city;
    if (tokens.length) {
      const hay = nrm([c.name, c.city, c.address, c.description, c.svc_names, String(c.biz_type || '').replace(/_/g, ' '), c.kw].join(' '));
      if (!tokens.every((t) => hay.indexOf(t) !== -1)) continue;
    }
    if (city && nrm(c.city) !== city) continue;
    if (gender && c.gender && c.gender !== 'both' && c.gender !== gender) continue;
    if (bt && String(c.biz_type || '') !== bt) continue;
    if (grp && String(c.grp || '') !== grp) continue;
    if (cat && !(c.cats || []).includes(cat)) continue;
    const o = Object.assign({}, c, { paid: true });
    delete o.svc_names; delete o.kw; delete o.cats; delete o.grp; delete o.ad_text; delete o.ad_cats;
    o._r = (Number(c.rating_avg) || 0) * 1000 + Math.random();
    out.push(o);
  }
  out.sort((a, c) => c._r - a._r);
  return { shops: out.slice(0, 40).map((o) => { delete o._r; return o; }), cities: Object.values(cities).sort().slice(0, 200) };
}

async function adsList(env, b) {
  const doc = await getReg(env), type = cleanBizLoose_(b.type) || 'barber', ex = String(b.exclude_shop_id || ''), out = [];
  for (const c of doc.cards || []) {
    if (ex && c.shop_id === ex) continue;
    if (!(c.ad_cats || []).includes(type)) continue;
    const o = Object.assign({}, c);
    delete o.svc_names; delete o.kw; delete o.cats; delete o.grp; delete o.ad_cats;
    out.push(o);
  }
  out.sort(() => Math.random() - 0.5);
  return { ads: out.slice(0, 20) };
}
