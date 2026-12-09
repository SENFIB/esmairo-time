// ESMAIRO Time - d1.js (لایه‌ی دیتابیس D1)
import { addDaysStr_, str_, tzFmt } from './util.js';

const BOOLC = new Set(['active', 'ad_on', 'no_ads_on', 'schedule_set']);
const colCache = new Map();
async function colsOf(db, t) {
  if (colCache.has(t)) return colCache.get(t);
  const r = await db.prepare('PRAGMA table_info(' + t + ')').all();
  const s = new Set(r.results.map((x) => x.name));
  colCache.set(t, s);
  return s;
}
export function fromDb(r) {
  const o = {};
  for (const k in r) {
    let v = r[k];
    if (BOOLC.has(k)) v = !(v === null || v === undefined || v === 0 || v === '0' || v === '' || String(v).toUpperCase() === 'FALSE');
    else if (v === null || v === undefined) v = '';
    o[k] = v;
  }
  return o;
}
function toDb(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}
let CUR = null, CFG = {}, cfgC = null;
export async function loadCfg(db) {
  if (cfgC && Date.now() - cfgC.t < 300000) return cfgC.v;
  const r = await db.prepare('SELECT key,value FROM Config').all(), m = {};
  for (const x of r.results) m[String(x.key)] = x.value == null ? '' : String(x.value);
  cfgC = { t: Date.now(), v: m };
  return m;
}
export function setCfg(c) { CFG = c; }
export function curStore() { return CUR; }
export function config_() { return CFG; }
export function cfgNum_(key, def) {
  const raw = CFG[key];
  if (raw === undefined || raw === '') return def;
  const v = Number(raw);
  return isNaN(v) ? def : v;
}
export function cleanTimezone_(v) {
  const tz = String(v || '').trim() || config_().default_timezone || 'Asia/Tehran';
  try { tzFmt(tz); return tz; } catch (e) { return 'Asia/Tehran'; }
}
export class Store {
  constructor(db, shopId) { this.db = db; this.shopId = shopId || ''; this.t = {}; this.ver = 0; this.ops = []; this.pend = new Map(); this.neg = 0; this.extra = []; }
  tbl(n) { return this.t[n] || (this.t[n] = []); }
  async loadShop(id, o) {
    o = o || {};
    this.shopId = id;
    const db = this.db;
    const q = (t) => db.prepare('SELECT rowid AS _row,* FROM ' + t + ' WHERE shop_id=?').bind(id);
    const names = ['Shops', 'Staff', 'Services', 'TimeOff', 'Winback'];
    if (!o.lite) names.push('Managers', 'Invites');
    const md = o.minDate || addDaysStr_(new Date().toISOString().slice(0, 10), -2);
    const st = names.map(q);
    st.push(o.noBook ? db.prepare('SELECT rowid AS _row,* FROM Bookings WHERE 0') : db.prepare('SELECT rowid AS _row,* FROM Bookings WHERE shop_id=? AND date>=?').bind(id, md));
    st.push(db.prepare('SELECT ver FROM Ver WHERE shop_id=?').bind(id));
    const res = await db.batch(st);
    names.forEach((n, i) => { this.t[n] = res[i].results.map(fromDb); });
    this.t.Bookings = res[names.length].results.map(fromDb);
    if (o.lite) { this.t.Managers = []; this.t.Invites = []; }
    const v = res[names.length + 1].results[0];
    this.ver = v ? Number(v.ver) || 0 : 0;
  }
  async loadCustomer(dev) {
    const db = this.db;
    const r = await db.prepare('SELECT rowid AS _row,* FROM Bookings WHERE customer_id=? ORDER BY date DESC LIMIT 100').bind(dev).all();
    this.t.Bookings = r.results.map(fromDb);
    const uniq = (k) => [...new Set(this.t.Bookings.map((x) => str_(x[k])).filter(Boolean))];
    const q = (t, col, a) => db.prepare('SELECT rowid AS _row,* FROM ' + t + ' WHERE ' + col + ' IN (SELECT value FROM json_each(?))').bind(JSON.stringify(a));
    const res = await db.batch([q('Shops', 'shop_id', uniq('shop_id')), q('Staff', 'staff_id', uniq('staff_id')), q('Services', 'service_id', uniq('service_id'))]);
    this.t.Shops = res[0].results.map(fromDb); this.t.Staff = res[1].results.map(fromDb); this.t.Services = res[2].results.map(fromDb);
  }
  read(n) { return { headers: [], rows: this.tbl(n).slice() }; }
  append(t, obj) {
    const r = Object.assign({}, obj);
    r._row = --this.neg;
    this.tbl(t).push(r);
    this.ops.push({ k: 'i', t: t, r: r });
    return r._row;
  }
  update(t, n, patch) {
    const row = this.tbl(t).filter((x) => x._row === n)[0];
    if (!row) return;
    Object.assign(row, patch);
    if (n > 0) {
      const key = t + ':' + n;
      this.pend.set(key, Object.assign(this.pend.get(key) || {}, patch));
    }
  }
  del(t, n) {
    const a = this.tbl(t), i = a.findIndex((x) => x._row === n);
    if (i < 0) return;
    a.splice(i, 1);
    if (n < 0) this.ops = this.ops.filter((o) => !(o.k === 'i' && o.r._row === n));
    else { this.pend.delete(t + ':' + n); this.ops.push({ k: 'd', t: t, n: n }); }
  }
  dirty() { return this.ops.length > 0 || this.pend.size > 0 || this.extra.length > 0; }
  async flush() {
    const db = this.db, stm = [], tabs = new Set(this.ops.map((o) => o.t));
    for (const k of this.pend.keys()) tabs.add(k.split(':')[0]);
    const cs = {};
    for (const t of tabs) cs[t] = await colsOf(db, t);
    if (this.shopId) {
      stm.push(db.prepare('INSERT INTO VerGuard(k) VALUES(?)').bind(this.shopId + ':' + (this.ver + 1)));
      stm.push(db.prepare('INSERT INTO Ver(shop_id,ver) VALUES(?,?) ON CONFLICT(shop_id) DO UPDATE SET ver=excluded.ver').bind(this.shopId, this.ver + 1));
    }
    for (const o of this.ops) {
      if (o.k === 'i') {
        const ks = Object.keys(o.r).filter((k) => k !== '_row' && cs[o.t].has(k));
        stm.push(db.prepare('INSERT INTO ' + o.t + '(' + ks.join(',') + ') VALUES(' + ks.map(() => '?').join(',') + ')').bind(...ks.map((k) => toDb(o.r[k]))));
      } else stm.push(db.prepare('DELETE FROM ' + o.t + ' WHERE rowid=?').bind(o.n));
    }
    for (const [key, p] of this.pend) {
      const i = key.indexOf(':'), t = key.slice(0, i), n = Number(key.slice(i + 1));
      const ks = Object.keys(p).filter((k) => cs[t].has(k));
      if (!ks.length) continue;
      stm.push(db.prepare('UPDATE ' + t + ' SET ' + ks.map((k) => k + '=?').join(',') + ' WHERE rowid=?').bind(...ks.map((k) => toDb(p[k])), n));
    }
    for (const e of this.extra) stm.push(db.prepare(e[0]).bind(...e.slice(1)));
    if (stm.length) await db.batch(stm);
  }
}
export function runSync(store, cfg, fn) { CUR = store; CFG = cfg; try { return fn(); } finally { CUR = null; } }
export async function withStore(env, loader, work) {
  const cfg = await loadCfg(env.DB);
  for (let i = 0; ; i++) {
    const s = new Store(env.DB);
    await loader(s);
    const out = runSync(s, cfg, work);
    if (!s.dirty()) return out;
    try { await s.flush(); return out; } catch (e) {
      if (i < 2 && /UNIQUE|constraint/i.test(String((e && e.message) || e))) continue;
      throw e;
    }
  }
}
export const readTable_ = (n) => CUR.read(n);
export const appendRow_ = (t, o) => CUR.append(t, o);
export const updateRow_ = (t, n, p) => CUR.update(t, n, p);
export const deleteRow_ = (t, n) => CUR.del(t, n);
export const deleteRows_ = (t, ns) => ns.forEach((n) => CUR.del(t, n));
export function findShop_(id) { return readTable_('Shops').rows.filter((r) => r.shop_id === id)[0]; }
