// ESMAIRO Time - book.js (رزرو، اسلات، رزروهای مشتری و مدیر)
import {
  err_, str_, uid_, nowIso_, cleanDevice_, cleanText_, cleanPhone_, cleanDate_, cleanTime_, idList_,
  rateCheck_, rateFail_, dStr_, tStr_, timeToMin_, minToTime_, dayNum_, addDaysStr_, weekday_, absMin_, shopNow_, tzOf_, isTrue_
} from './util.js';
import { readTable_, appendRow_, updateRow_, findShop_, cfgNum_ } from './d1.js';
import { staffShifts_, shopLive_, bookRange_, slotStepOf_, cancelBeforeOf_, currencyOut_ } from './plan.js';

export function blocking_(s) { return s === 'booked' || s === 'checked_in' || s === 'finished'; }
export function buildCtx_(shop, date) {
  const shopId = shop.shop_id, wd = weekday_(date), shopOt = Number(shop.overtime_min) || 0, buffer = Number(shop.buffer_min) || 0;
  const shopClosed = idList_(shop.weekly_off).indexOf(String(wd)) !== -1;
  const bookings = readTable_('Bookings').rows.filter((r) => r.shop_id === shopId && dStr_(r.date) === date && blocking_(String(r.status)));
  const offs = readTable_('TimeOff').rows.filter((r) => r.shop_id === shopId && dStr_(r.date_from) <= date && dStr_(r.date_to) >= date);
  const staff = [];
  readTable_('Staff').rows.forEach((r) => {
    if (r.shop_id !== shopId || !isTrue_(r.active)) return;
    const shifts = staffShifts_(r);
    const sc = {
      id: str_(r.staff_id), services: idList_(r.service_ids), shifts: shifts,
      ot: (r.overtime_min === '' || r.overtime_min == null) ? shopOt : (Number(r.overtime_min) || 0),
      working: !shopClosed && isTrue_(r.schedule_set) && shifts.length > 0 && idList_(r.days_off).indexOf(String(wd)) === -1, busy: []
    };
    bookings.forEach((bk) => { if (bk.staff_id === sc.id) sc.busy.push({ s: timeToMin_(tStr_(bk.start_time)), e: timeToMin_(tStr_(bk.end_time)), buf: true }); });
    offs.forEach((o) => {
      const who = str_(o.staff_id);
      if (who !== '' && who !== sc.id) return;
      const st = tStr_(o.start_time), en = tStr_(o.end_time);
      if (!st || !en) sc.working = false; else sc.busy.push({ s: timeToMin_(st), e: timeToMin_(en), buf: false });
    });
    staff.push(sc);
  });
  return { staff: staff, buffer: buffer };
}
export function canStart_(sc, start, dur, buffer) {
  if (!sc.working) return false;
  const end = start + dur;
  let ok = false;
  for (let i = 0; i < sc.shifts.length; i++) {
    const sf = sc.shifts[i];
    if (start < sf.s || start >= sf.e) continue;
    const next = sc.shifts[i + 1];
    let ot = sc.ot;
    if (next) ot = Math.min(ot, Math.max(0, next.s - sf.e));
    if (end <= sf.e + ot) ok = true;
    break;
  }
  if (!ok) return false;
  for (let i = 0; i < sc.busy.length; i++) {
    const bz = sc.busy[i], bb = bz.buf ? buffer : 0;
    if (start < bz.e + bb && end + bb > bz.s) return false;
  }
  return true;
}
export function eligible_(sc, serviceId) { return sc.services.length === 0 || sc.services.indexOf(serviceId) !== -1; }
export function tryAssign_(ctx, svcs, start, choice) {
  const used = {}, out = [];
  function rec(i) {
    if (i === svcs.length) return true;
    const sv = svcs[i];
    const cands = ctx.staff.filter((sc) => !used[sc.id] && eligible_(sc, sv.service_id) && (!choice[sv.service_id] || choice[sv.service_id] === sc.id) && canStart_(sc, start, sv.dur, ctx.buffer));
    for (let k = 0; k < cands.length; k++) {
      used[cands[k].id] = true;
      out[i] = { service_id: sv.service_id, staff_id: cands[k].id, start: minToTime_(start), end: minToTime_(start + sv.dur) };
      if (rec(i + 1)) return true;
      used[cands[k].id] = false;
    }
    return false;
  }
  return rec(0) ? out : null;
}
export function computeSlots_(ctx, svcs, choice, step, minStart) {
  let from = Infinity;
  ctx.staff.forEach((sc) => { if (sc.working && sc.shifts.length && sc.shifts[0].s < from) from = sc.shifts[0].s; });
  const slots = [];
  if (from === Infinity) return slots;
  const cand = {};
  ctx.staff.forEach((sc) => {
    if (!sc.working) return;
    sc.shifts.forEach((sf) => { cand[sf.s] = true; for (let t = from; t < sf.e; t += step) if (t >= sf.s) cand[t] = true; });
  });
  Object.keys(cand).map(Number).sort((a, b) => a - b).forEach((t) => {
    if (t < minStart) return;
    const a = tryAssign_(ctx, svcs, t, choice);
    if (a) slots.push({ start: minToTime_(t), assign: a });
  });
  return slots;
}
export function resolveServices_(shopId, ids) {
  const list = idList_(ids);
  if (!list.length) throw err_('BAD_REQUEST', 'خدمتی انتخاب نشده است');
  if (list.length > cfgNum_('max_services_per_booking', 3)) throw err_('TOO_MANY_SERVICES', 'تعداد خدمت‌ها بیشتر از حد مجاز است');
  const rows = readTable_('Services').rows.filter((r) => r.shop_id === shopId && isTrue_(r.active));
  const svcs = list.map((id) => {
    const r = rows.filter((x) => x.service_id === id)[0];
    if (!r) throw err_('NOT_FOUND', 'خدمت پیدا نشد');
    return { service_id: id, dur: Number(r.duration_min) || 0, comb: idList_(r.combinable_with) };
  });
  for (let i = 0; i < svcs.length; i++) for (let j = i + 1; j < svcs.length; j++) {
    if (!(svcs[i].comb.indexOf(svcs[j].service_id) !== -1 || svcs[j].comb.indexOf(svcs[i].service_id) !== -1)) throw err_('NOT_COMBINABLE', 'این خدمت‌ها را نمی‌شود با هم رزرو کرد');
  }
  return svcs;
}
export function choiceMap_(v) {
  const o = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) Object.keys(v).forEach((k) => { if (v[k]) o[String(k)] = String(v[k]); });
  return o;
}
export function createBookings_(shopId, assign, date, extra) {
  const gid = 'G' + uid_(), nowS = nowIso_(), ids = [];
  assign.forEach((a) => {
    const id = 'B' + uid_();
    ids.push(id);
    appendRow_('Bookings', {
      booking_id: id, shop_id: shopId, staff_id: a.staff_id, service_id: a.service_id, customer_id: extra.customer_id, customer_name: extra.customer_name,
      customer_phone: extra.customer_phone, date: date, start_time: a.start, end_time: a.end, status: 'booked', source: extra.source, rating: '', created_at: nowS, updated_at: nowS, group_id: gid
    });
  });
  return { group_id: gid, booking_ids: ids, assign: assign, date: date };
}
export function liveShopOrThrow_(shopId) {
  const s = findShop_(String(shopId || ''));
  if (!s || !shopLive_(s)) throw err_('NOT_FOUND', 'کسب‌وکار پیدا نشد');
  return s;
}
export function slots_(b) {
  const shop = liveShopOrThrow_(b.shop_id), date = cleanDate_(b.date), svcs = resolveServices_(shop.shop_id, b.service_ids), choice = choiceMap_(b.staff_choice);
  const now = shopNow_(tzOf_(shop)), diff = dayNum_(date) - dayNum_(now.date);
  if (diff < 0) return { date: date, today: now.date, slots: [] };
  const rg = bookRange_(shop, now.date);
  if (diff > rg.last) throw err_('TOO_FAR', 'رزرو برای این تاریخ هنوز باز نیست');
  const ctx = buildCtx_(shop, date), step = Math.max(5, slotStepOf_(shop)), minStart = diff === 0 ? now.min + 1 : 0;
  return { date: date, today: now.date, slots: computeSlots_(ctx, svcs, choice, step, minStart) };
}
export function book_(b) {
  const dev = cleanDevice_(b.device_id), rk = 'book:' + dev;
  rateCheck_(rk, 15); rateFail_(rk, 3600);
  const shop = liveShopOrThrow_(b.shop_id), name = cleanText_(b.customer_name, 60);
  if (name.length < 2) throw err_('BAD_NAME', 'نام معتبر نیست');
  const phone = cleanPhone_(b.customer_phone), date = cleanDate_(b.date), startMin = timeToMin_(cleanTime_(b.start_time, 'ساعت'));
  const now = shopNow_(tzOf_(shop)), diff = dayNum_(date) - dayNum_(now.date);
  if (diff < 0 || (diff === 0 && startMin <= now.min)) throw err_('PAST_TIME', 'این ساعت گذشته است');
  if (diff > bookRange_(shop, now.date).last) throw err_('TOO_FAR', 'رزرو برای این تاریخ هنوز باز نیست');
  const svcs = resolveServices_(shop.shop_id, b.service_ids), choice = choiceMap_(b.staff_choice), groups = {}, minDate = addDaysStr_(now.date, -1);
  readTable_('Bookings').rows.forEach((r) => {
    if (str_(r.customer_id) !== dev) return;
    const st = String(r.status);
    if ((st === 'booked' || st === 'checked_in') && dStr_(r.date) >= minDate) groups[str_(r.group_id) || str_(r.booking_id)] = true;
  });
  if (Object.keys(groups).length >= cfgNum_('max_active_bookings', 5)) throw err_('ACTIVE_LIMIT', 'تعداد رزروهای فعال شما به سقف رسیده است');
  const assign = tryAssign_(buildCtx_(shop, date), svcs, startMin, choice);
  if (!assign) throw err_('SLOT_TAKEN', 'این ساعت دیگر خالی نیست');
  return createBookings_(shop.shop_id, assign, date, { customer_id: dev, customer_name: name, customer_phone: phone, source: 'app' });
}

// ======================= رزروهای مشتری =======================
export function lookups_() {
  const L = { staff: {}, svc: {}, shops: {} };
  readTable_('Staff').rows.forEach((r) => { L.staff[str_(r.staff_id)] = r; });
  readTable_('Services').rows.forEach((r) => { L.svc[str_(r.service_id)] = r; });
  readTable_('Shops').rows.forEach((r) => { L.shops[str_(r.shop_id)] = r; });
  return L;
}
export function ratingOf_(r) { return str_(r.rating) === '' ? null : Number(r.rating); }
export function bookingView_(r, L) {
  const st = L.staff[str_(r.staff_id)] || {}, sv = L.svc[str_(r.service_id)] || {}, sh = L.shops[str_(r.shop_id)] || {};
  const startT = tStr_(r.start_time), endT = tStr_(r.end_time);
  return {
    booking_id: str_(r.booking_id), group_id: str_(r.group_id) || str_(r.booking_id), shop_id: str_(r.shop_id), staff_id: str_(r.staff_id), staff_name: str_(st.name),
    service_id: str_(r.service_id), service_name: str_(sv.name), duration_min: Math.max(0, timeToMin_(endT) - timeToMin_(startT)), price: Number(sv.price) || 0,
    currency: currencyOut_(sh), date: dStr_(r.date), start_time: startT, end_time: endT, status: str_(r.status), source: str_(r.source), rating: ratingOf_(r),
    customer_name: str_(r.customer_name), customer_phone: str_(r.customer_phone)
  };
}
export function myBookings_(b) {
  const dev = cleanDevice_(b.device_id);
  let rows = readTable_('Bookings').rows.filter((r) => str_(r.customer_id) === dev);
  rows.sort((x, y) => { const a = dStr_(x.date) + ' ' + tStr_(x.start_time), c = dStr_(y.date) + ' ' + tStr_(y.start_time); return a < c ? 1 : (a > c ? -1 : 0); });
  rows = rows.slice(0, 60);
  const L = lookups_(), nowC = {}, checkinBefore = cfgNum_('checkin_before_min', 30);
  return {
    bookings: rows.map((r) => {
      const sh = L.shops[str_(r.shop_id)] || {}, tz = tzOf_(sh), now = nowC[tz] || (nowC[tz] = shopNow_(tz)), v = bookingView_(r, L);
      const sAbs = absMin_(v.date, timeToMin_(v.start_time)), eAbs = absMin_(v.date, timeToMin_(v.end_time)), cb = cancelBeforeOf_(sh), cal = str_(sh.calendar) || 'gregorian';
      v.shop_name = str_(sh.name); v.shop_phone = str_(sh.phone); v.shop_address = str_(sh.address);
      v.timezone = tz; v.calendar = cal; v.shop_timezone = tz; v.shop_calendar = cal; v.cancel_before_min = cb;
      v.can_cancel = v.status === 'booked' && now.abs <= sAbs - cb;
      v.can_checkin = v.status === 'booked' && now.abs >= sAbs - checkinBefore && now.abs < eAbs;
      v.needs_rating = v.status === 'finished' && v.rating === null;
      return v;
    })
  };
}
export function groupRows_(dev, gid) {
  const g = String(gid || '');
  const rows = readTable_('Bookings').rows.filter((r) => str_(r.customer_id) === dev && (str_(r.group_id) === g || str_(r.booking_id) === g));
  if (!rows.length) throw err_('NOT_FOUND', 'رزرو پیدا نشد');
  return rows;
}
export function customerCancel_(b) {
  const dev = cleanDevice_(b.device_id), rows = groupRows_(dev, b.group_id).filter((r) => String(r.status) === 'booked');
  if (!rows.length) throw err_('BAD_STATE', 'این رزرو دیگر قابل لغو نیست');
  const shop = findShop_(rows[0].shop_id), now = shopNow_(tzOf_(shop)), cb = cancelBeforeOf_(shop);
  rows.forEach((r) => { if (now.abs > absMin_(dStr_(r.date), timeToMin_(tStr_(r.start_time))) - cb) throw err_('CANCEL_TOO_LATE', 'زمان لغو گذشته است'); });
  const nowS = nowIso_();
  rows.forEach((r) => updateRow_('Bookings', r._row, { status: 'cancelled', updated_at: nowS }));
  return { cancelled: rows.length };
}
export function customerCheckin_(b) {
  const dev = cleanDevice_(b.device_id), rows = groupRows_(dev, b.group_id).filter((r) => String(r.status) === 'booked');
  if (!rows.length) throw err_('BAD_STATE', 'برای این رزرو نمی‌شود شروع نوبت را ثبت کرد');
  const shop = findShop_(rows[0].shop_id), now = shopNow_(tzOf_(shop)), before = cfgNum_('checkin_before_min', 30);
  rows.forEach((r) => {
    const d = dStr_(r.date), sAbs = absMin_(d, timeToMin_(tStr_(r.start_time))), eAbs = absMin_(d, timeToMin_(tStr_(r.end_time)));
    if (now.abs < sAbs - before || now.abs >= eAbs) throw err_('CHECKIN_NOT_ALLOWED', 'هنوز زمان شروع نوبت نیست');
  });
  const nowS = nowIso_();
  rows.forEach((r) => updateRow_('Bookings', r._row, { status: 'checked_in', checkin_at: nowS, updated_at: nowS }));
  return { checked_in: rows.length };
}
export function addRatingStats_(staffId, shopId, rating) {
  const st = readTable_('Staff').rows.filter((r) => r.staff_id === staffId)[0];
  if (st) updateRow_('Staff', st._row, { rating_sum: (Number(st.rating_sum) || 0) + rating, rating_count: (Number(st.rating_count) || 0) + 1 });
  const sh = findShop_(shopId);
  if (sh) updateRow_('Shops', sh._row, { rating_sum: (Number(sh.rating_sum) || 0) + rating, rating_count: (Number(sh.rating_count) || 0) + 1 });
}
export function customerRate_(b) {
  const dev = cleanDevice_(b.device_id);
  let items = Array.isArray(b.ratings) ? b.ratings : [];
  if (!items.length && b.booking_id) items = [{ booking_id: b.booking_id, rating: b.rating }];
  if (!items.length) throw err_('BAD_REQUEST', 'امتیازی ارسال نشده است');
  const all = readTable_('Bookings').rows, todo = [];
  items.forEach((it) => {
    const r = all.filter((x) => str_(x.booking_id) === String(it.booking_id) && str_(x.customer_id) === dev)[0], n = Number(it.rating);
    if (!r || String(r.status) !== 'finished' || str_(r.rating) !== '' || isNaN(n) || n < 1 || n > 5 || Math.floor(n) !== n) throw err_('RATE_NOT_ALLOWED', 'ثبت امتیاز برای این رزرو ممکن نیست');
    todo.push({ row: r, rating: n });
  });
  const nowS = nowIso_();
  todo.forEach((t) => {
    updateRow_('Bookings', t.row._row, { rating: t.rating, rated_at: nowS, rating_source: 'customer', updated_at: nowS });
    addRatingStats_(str_(t.row.staff_id), str_(t.row.shop_id), t.rating);
  });
  return { rated: todo.length };
}

// ======================= رزروها در پنل مدیر / پرسنل =======================
export function bookingsList_(b, ctx) {
  const shop = ctx.shop, isOwner = ctx.manager.role === 'owner', from = cleanDate_(b.date_from), to = cleanDate_(b.date_to || b.date_from);
  if (to < from || dayNum_(to) - dayNum_(from) > 62) throw err_('BAD_DATE', 'بازه‌ی تاریخ معتبر نیست');
  let onlyStaff = '';
  if (!isOwner) onlyStaff = str_(ctx.manager.staff_id) || '-none-'; else if (b.staff_id) onlyStaff = String(b.staff_id);
  const L = lookups_();
  const rows = readTable_('Bookings').rows.filter((r) => {
    if (r.shop_id !== shop.shop_id) return false;
    const d = dStr_(r.date);
    if (d < from || d > to) return false;
    return !onlyStaff || str_(r.staff_id) === onlyStaff;
  });
  rows.sort((x, y) => { const a = dStr_(x.date) + ' ' + tStr_(x.start_time), c = dStr_(y.date) + ' ' + tStr_(y.start_time); return a < c ? -1 : (a > c ? 1 : 0); });
  return { bookings: rows.map((r) => bookingView_(r, L)), now: shopNow_(tzOf_(shop)), currency: currencyOut_(shop) };
}
export function bookingManual_(b, ctx) {
  const shop = ctx.shop, isOwner = ctx.manager.role === 'owner', items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) throw err_('BAD_REQUEST', 'خدمتی انتخاب نشده است');
  const date = cleanDate_(b.date), startMin = timeToMin_(cleanTime_(b.start_time, 'ساعت')), now = shopNow_(tzOf_(shop));
  if (absMin_(date, startMin) < now.abs - 15) throw err_('PAST_TIME', 'این ساعت گذشته است');
  if (dayNum_(date) - dayNum_(now.date) > cfgNum_('max_advance_days', 30)) throw err_('TOO_FAR', 'رزرو برای این تاریخ هنوز باز نیست');
  const ids = items.map((i) => String(i.service_id || ''));
  if (idList_(ids).length !== ids.length) throw err_('BAD_REQUEST', 'خدمت تکراری است');
  if (!isOwner && items.length > 1) throw err_('BAD_REQUEST', 'فقط صاحب کسب‌وکار می‌تواند چند خدمت را با هم ثبت کند');
  const svcs = resolveServices_(shop.shop_id, ids), choice = {};
  items.forEach((i) => {
    const sid = isOwner ? String(i.staff_id || '') : str_(ctx.manager.staff_id);
    if (!sid) throw err_('BAD_REQUEST', 'نفر پرسنل مشخص نشده است');
    choice[String(i.service_id)] = sid;
  });
  const ctx2 = buildCtx_(shop, date);
  Object.keys(choice).forEach((k) => { if (!ctx2.staff.some((sc) => sc.id === choice[k])) throw err_('NOT_FOUND', 'پیدا نشد'); });
  const assign = tryAssign_(ctx2, svcs, startMin, choice);
  if (!assign) throw err_('SLOT_TAKEN', 'این ساعت دیگر خالی نیست');
  const phone = b.customer_phone ? cleanPhone_(b.customer_phone) : '';
  return createBookings_(shop.shop_id, assign, date, { customer_id: '', customer_name: cleanText_(b.customer_name, 60) || 'مشتری تلفنی', customer_phone: phone, source: 'manual' });
}
export function targetRows_(b, ctx) {
  const bid = str_(b.booking_id), gid = str_(b.group_id);
  if (!bid && !gid) throw err_('BAD_REQUEST', 'رزرو مشخص نشده است');
  const own = str_(ctx.manager.staff_id), isOwner = ctx.manager.role === 'owner';
  const rows = readTable_('Bookings').rows.filter((r) => {
    if (r.shop_id !== ctx.shop.shop_id) return false;
    if (!((bid && str_(r.booking_id) === bid) || (gid && str_(r.group_id) === gid))) return false;
    return isOwner || (own && str_(r.staff_id) === own);
  });
  if (!rows.length) throw err_('NOT_FOUND', 'رزرو پیدا نشد');
  return rows;
}
export function bookingCancel_(b, ctx) {
  const rows = targetRows_(b, ctx).filter((r) => { const s = String(r.status); return s === 'booked' || s === 'checked_in'; });
  if (!rows.length) throw err_('BAD_STATE', 'این رزرو قابل لغو نیست');
  const nowS = nowIso_();
  rows.forEach((r) => updateRow_('Bookings', r._row, { status: 'cancelled', updated_at: nowS }));
  return { cancelled: rows.length };
}
export function bookingFinish_(b, ctx) {
  const rows = targetRows_(b, ctx).filter((r) => { const s = String(r.status); return s === 'booked' || s === 'checked_in'; });
  if (!rows.length) throw err_('BAD_STATE', 'این رزرو قابل ثبت «انجام شد» نیست');
  const now = shopNow_(tzOf_(ctx.shop));
  rows.forEach((r) => { if (now.abs < absMin_(dStr_(r.date), timeToMin_(tStr_(r.start_time)))) throw err_('TOO_EARLY', 'هنوز زمان این رزرو نرسیده است'); });
  const manualNow = rows.filter((r) => str_(r.source) === 'manual').length;
  if (manualNow) {
    const today = nowIso_().slice(0, 10);
    const done = readTable_('Bookings').rows.filter((r) => r.shop_id === ctx.shop.shop_id && str_(r.source) === 'manual' && String(r.status) === 'finished' && str_(r.finished_at).slice(0, 10) === today).length;
    if (done + manualNow > cfgNum_('manual_finish_daily_cap', 30)) throw err_('DAILY_CAP', 'سقف روزانه‌ی ثبت «انجام شد» برای رزروهای دستی پر شده است');
  }
  const nowS = nowIso_();
  rows.forEach((r) => updateRow_('Bookings', r._row, { status: 'finished', finished_at: nowS, updated_at: nowS }));
  return { finished: rows.length };
}
export function bookingNoShow_(b, ctx) {
  const rows = targetRows_(b, ctx).filter((r) => String(r.status) === 'booked');
  if (!rows.length) throw err_('BAD_STATE', 'این رزرو قابل ثبت «نیامد» نیست');
  const now = shopNow_(tzOf_(ctx.shop));
  rows.forEach((r) => { if (now.abs < absMin_(dStr_(r.date), timeToMin_(tStr_(r.start_time)))) throw err_('TOO_EARLY', 'هنوز زمان این رزرو نرسیده است'); });
  const nowS = nowIso_();
  rows.forEach((r) => updateRow_('Bookings', r._row, { status: 'no_show', updated_at: nowS }));
  return { no_show: rows.length };
}
