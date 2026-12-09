import { str_, nowIso_, addDaysStr_, addDaysIso_, dStr_, tStr_, timeToMin_, absMin_, shopNow_ } from './util.js';
import { fromDb, loadCfg, setCfg, cfgNum_ } from './d1.js';

async function runBatches(db, stm) {
  for (let i = 0; i < stm.length; i += 50) await db.batch(stm.slice(i, i + 50));
}

export async function tickJob(env) {
  const db = env.DB, cfg = await loadCfg(db);
  setCfg(cfg);
  const zeroAfter = cfgNum_('auto_zero_after_min', 15), fiveMs = cfgNum_('auto_five_after_hours', 24) * 3600000;
  const u = new Date().toISOString().slice(0, 10);
  const [a, f] = await db.batch([
    db.prepare("SELECT rowid AS _row,* FROM Bookings WHERE status IN ('booked','checked_in') AND date>=? AND date<=?").bind(addDaysStr_(u, -2), addDaysStr_(u, 1)),
    db.prepare("SELECT rowid AS _row,* FROM Bookings WHERE status='finished' AND (rating IS NULL OR rating='') AND finished_at<?").bind(new Date(Date.now() - fiveMs).toISOString())
  ]);
  const act = a.results.map(fromDb), fin = f.results.map(fromDb);
  const ids = [...new Set(act.map((r) => str_(r.shop_id)))];
  const tz = {};
  if (ids.length) (await db.prepare('SELECT shop_id,timezone FROM Shops WHERE shop_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()).results.forEach((r) => { tz[r.shop_id] = r.timezone || 'Asia/Tehran'; });
  const nowC = {}, nowS = nowIso_(), stm = [];
  const rate = (r, v) => {
    stm.push(db.prepare("UPDATE Bookings SET rating=?, rated_at=?, rating_source='auto', updated_at=? WHERE rowid=?").bind(v, nowS, nowS, r._row));
    stm.push(db.prepare('UPDATE Staff SET rating_sum=COALESCE(rating_sum,0)+?, rating_count=COALESCE(rating_count,0)+1 WHERE staff_id=?').bind(v, str_(r.staff_id)));
    stm.push(db.prepare('UPDATE Shops SET rating_sum=COALESCE(rating_sum,0)+?, rating_count=COALESCE(rating_count,0)+1 WHERE shop_id=?').bind(v, str_(r.shop_id)));
  };
  act.forEach((r) => {
    const z = tz[str_(r.shop_id)];
    if (!z) return;
    const now = nowC[z] || (nowC[z] = shopNow_(z)), endAbs = absMin_(dStr_(r.date), timeToMin_(tStr_(r.end_time)));
    if (String(r.status) === 'checked_in') {
      if (now.abs >= endAbs + zeroAfter) {
        stm.push(db.prepare("UPDATE Bookings SET status='finished', finished_at=? WHERE rowid=?").bind(nowS, r._row));
        rate(r, 0);
      }
    } else {
      const wait = str_(r.source) === 'manual' ? 1440 : zeroAfter;
      if (now.abs >= endAbs + wait) stm.push(db.prepare("UPDATE Bookings SET status='no_show', updated_at=? WHERE rowid=?").bind(nowS, r._row));
    }
  });
  fin.forEach((r) => rate(r, 5));
  if (stm.length) await runBatches(db, stm);
}

export async function nightlyJob(env) {
  const db = env.DB, cfg = await loadCfg(db);
  setCfg(cfg);
  const pairs = (await db.prepare('SELECT DISTINCT timezone, plan FROM Shops').all()).results, stm = [];
  for (const p of pairs) {
    const tz = p.timezone || 'Asia/Tehran', plan = p.plan === 'personal' ? 'special' : String(p.plan);
    const days = cfgNum_('cleanup_days_' + plan, 7), cut = addDaysStr_(shopNow_(tz).date, -days);
    stm.push(db.prepare("DELETE FROM Bookings WHERE shop_id IN (SELECT shop_id FROM Shops WHERE COALESCE(timezone,'Asia/Tehran')=? AND plan=?) AND date<?").bind(tz, p.plan, cut));
  }
  const u = new Date().toISOString().slice(0, 10);
  stm.push(db.prepare('DELETE FROM TimeOff WHERE date_to<?').bind(addDaysStr_(u, -2)));
  stm.push(db.prepare("DELETE FROM Invites WHERE status!='active' AND created_at<?").bind(addDaysIso_(new Date(), -30)));
  stm.push(db.prepare("DELETE FROM VerGuard WHERE k NOT IN (SELECT shop_id||':'||ver FROM Ver)"));
  stm.push(db.prepare("UPDATE Payments SET status='expired' WHERE kind='order' AND status='pending' AND created_at<?").bind(new Date(Date.now() - 86400000).toISOString()));
  await runBatches(db, stm);
}
