// ESMAIRO Time - shop.js : مشخصات کسب‌وکار، فروشگاه، مرخصی، پیام بازگشت
import { str_, isTrue_, err_, cleanText_, cleanLong_, cleanPhone_, numField_, normDaysOff_, boolIn_, cleanDate_, cleanTime_, dayNum_, uid_, nowIso_, dStr_, tStr_, shopGender_ } from './util.js';
import { readTable_, appendRow_, updateRow_, deleteRow_, deleteRows_, findShop_, cleanTimezone_ } from './d1.js';
import { bookSetting_, slotStepOf_, currencyOut_, cancelBeforeOf_, photoOf_, weeklyOffList_, bizKey_, themeOut_, cleanCurrencyIn_, photoAllowed_, API_CANCEL_MAX_, API_BOOK_MODES_, cleanBizIn_, themeAllowed_, winbackAllowed_ } from './plan.js';
function storeAllowed_(plan) { return plan === 'pro' || plan === 'special' || plan === 'personal'; }
function storeMax_(plan) { return plan === 'pro' ? 3 : 5; }
function storeImages_(plan) { return plan === 'special' || plan === 'personal'; }
const API_STORE_URL_RE_ = /^https:\/\/[^\s]{3,300}$/;
const API_IMG_URL_RE_ = /^https:\/\/[^\s]{3,500}$/;
function storeRead_(s) {
  let o = null;
  try { o = JSON.parse(str_(s && s.store) || '{}'); } catch (e) { o = null; }
  if (!o || typeof o !== 'object') o = {};
  const items = Array.isArray(o.items) ? o.items : [];
  return {
    on: o.on === true, url: str_(o.url), label: str_(o.label),
    items: items.map((it) => { it = it || {}; return { name: str_(it.name), img: str_(it.img) }; }).filter((it) => it.name !== '')
  };
}
export function storeOut_(s) {
  const plan = String(s.plan);
  if (!storeAllowed_(plan)) return null;
  const d = storeRead_(s);
  if (!d.on) return { on: false, url: '', label: '', items: [] };
  const imgs = storeImages_(plan);
  return { on: true, url: d.url, label: d.label, items: d.items.slice(0, storeMax_(plan)).map((it) => ({ name: it.name, img: imgs ? it.img : '' })) };
}
export function storeGet_(b, ctx) {
  const plan = String(ctx.shop.plan);
  if (!storeAllowed_(plan)) throw err_('PLAN_REQUIRED', 'این امکان فقط در پلن پرو و ویژه فعال است');
  const d = storeRead_(ctx.shop), max = storeMax_(plan), imgs = storeImages_(plan);
  return { on: d.on, url: d.url, label: d.label, max_items: max, images: imgs, items: d.items.slice(0, max).map((it) => ({ name: it.name, img: imgs ? it.img : '' })) };
}
export function storeSave_(b, ctx) {
  const plan = String(ctx.shop.plan);
  if (!storeAllowed_(plan)) throw err_('PLAN_REQUIRED', 'این امکان فقط در پلن پرو و ویژه فعال است');
  const max = storeMax_(plan), imgs = storeImages_(plan), on = boolIn_(b.on), url = String(b.url == null ? '' : b.url).trim();
  if (url !== '' && !API_STORE_URL_RE_.test(url)) throw err_('BAD_URL', 'آدرس سایت معتبر نیست (باید با https شروع شود)');
  if (on && url === '') throw err_('BAD_URL', 'آدرس سایت را وارد کن');
  const label = cleanText_(b.label, 24);
  if (on && label.length < 1) throw err_('BAD_NAME', 'نام دکمه را بنویس');
  let arr = b.items;
  if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch (e) { throw err_('BAD_REQUEST', 'فرمت محصولات نامعتبر است'); } }
  if (!Array.isArray(arr)) arr = [];
  if (arr.length > max) throw err_('BAD_REQUEST', 'حداکثر ' + max + ' محصول');
  const items = [];
  arr.forEach((it) => {
    it = it || {};
    const name = cleanText_(it.name, 40);
    if (!name) return;
    let img = '';
    if (imgs) {
      if (it.img_b64) throw err_('IMAGE_UNSUPPORTED', 'فعلاً عکس فقط با آدرس https ثبت می‌شود');
      const u = String(it.img_url || it.img || '').trim();
      if (u !== '') { if (!API_IMG_URL_RE_.test(u)) throw err_('BAD_URL', 'آدرس عکس معتبر نیست'); img = u; }
    }
    items.push({ name: name, img: img });
  });
  updateRow_('Shops', ctx.shop._row, { store: JSON.stringify({ on: on, url: url, label: label, items: items }) });
  return storeGet_(b, { shop: findShop_(ctx.shop.shop_id) });
}
export function shopPublic_(s) {
  const bs = bookSetting_(s);
  return {
    shop_id: s.shop_id, name: s.name, phone: str_(s.phone), address: s.address, city: s.city,
    plan: s.plan, language: s.language, calendar: s.calendar, timezone: s.timezone,
    buffer_min: Number(s.buffer_min) || 0, slot_step_min: slotStepOf_(s),
    overtime_min: Number(s.overtime_min) || 0, currency: currencyOut_(s), cancel_before_min: cancelBeforeOf_(s),
    description: s.description, photo_url: photoOf_(s), rules: str_(s.rules),
    gender: shopGender_(s), book_mode: bs.mode, book_days: bs.days,
    weekly_off: normDaysOff_(s.weekly_off), weekly_off_list: weeklyOffList_(s), biz_type: bizKey_(s), theme: themeOut_(s)
  };
}
export function shopUpdate_(b, ctx) {
  const patch = {}, has = (k) => b[k] !== undefined;
  if (has('name')) { const n = cleanText_(b.name, 60); if (n.length < 2) throw err_('BAD_NAME', 'نام کسب‌وکار معتبر نیست'); patch.name = n; }
  if (has('phone')) patch.phone = cleanPhone_(b.phone);
  if (has('address')) patch.address = cleanText_(b.address, 200);
  if (has('city')) patch.city = cleanText_(b.city, 60);
  if (has('description')) patch.description = cleanText_(b.description, 400);
  if (has('rules')) patch.rules = cleanLong_(b.rules, 1500);
  if (has('currency')) patch.currency = cleanCurrencyIn_(b.currency);
  if (has('photo_url')) {
    const u = String(b.photo_url || '').trim();
    if (u !== '') {
      if (!photoAllowed_(String(ctx.shop.plan))) throw err_('PLAN_REQUIRED', 'عکس کسب‌وکار فقط در پلن ویژه فعال است');
      if (!/^https:\/\/[^\s]{3,500}$/.test(u)) throw err_('BAD_URL', 'آدرس عکس معتبر نیست (باید https باشد)');
    }
    patch.photo_url = u;
  }
  if (has('buffer_min')) patch.buffer_min = numField_(b.buffer_min, 0, 120, true);
  if (has('overtime_min')) patch.overtime_min = numField_(b.overtime_min, 0, 240, true);
  if (has('cancel_before_min')) patch.cancel_before_min = numField_(b.cancel_before_min, 0, API_CANCEL_MAX_, true);
  if (has('slot_step_min')) {
    const s = numField_(b.slot_step_min, 5, 120, true);
    if (s % 5 !== 0) throw err_('BAD_NUMBER', 'گام اسلات باید مضرب ۵ باشد');
    patch.slot_step_min = s;
  }
  if (has('calendar') && ['jalali', 'gregorian', 'hijri'].indexOf(b.calendar) !== -1) patch.calendar = b.calendar;
  if (has('timezone')) patch.timezone = cleanTimezone_(b.timezone);
  if (has('gender')) {
    const g = String(b.gender == null ? '' : b.gender).trim().toLowerCase();
    if (['men', 'women', 'both'].indexOf(g) === -1) throw err_('BAD_REQUEST', 'مقدار جنسیت معتبر نیست');
    patch.gender = g;
  }
  if (has('book_mode')) {
    const m = String(b.book_mode == null ? '' : b.book_mode).trim().toLowerCase();
    if (API_BOOK_MODES_.indexOf(m) === -1) throw err_('BAD_REQUEST', 'بازه‌ی رزرو معتبر نیست');
    patch.book_mode = m;
    if (m === 'days' && !has('book_days') && !(Number(ctx.shop.book_days) >= 1)) patch.book_days = 7;
  }
  if (has('book_days')) patch.book_days = numField_(b.book_days, 1, 30, true);
  if (has('weekly_off')) {
    const w = normDaysOff_(b.weekly_off);
    if (w !== '' && w.split('|').length >= 7) throw err_('BAD_REQUEST', 'نمی‌شود همه‌ی روزهای هفته تعطیل باشد');
    patch.weekly_off = w;
  }
  if (has('biz_type')) patch.biz_type = cleanBizIn_(b.biz_type);
  if (has('theme')) {
    let raw = b.theme;
    if (raw && typeof raw === 'object') raw = JSON.stringify(raw);
    raw = String(raw == null ? '' : raw).trim();
    if (raw === '') patch.theme = '';
    else {
      if (!themeAllowed_(String(ctx.shop.plan))) throw err_('PLAN_REQUIRED', 'ظاهر اختصاصی فقط در پلن ویژه فعال است');
      if (raw.length > 12000) throw err_('BAD_REQUEST', 'تنظیمات ظاهر بیش از حد بزرگ است');
      let o = null;
      try { o = JSON.parse(raw); } catch (e) { o = null; }
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw err_('BAD_REQUEST', 'تنظیمات ظاهر معتبر نیست');
      patch.theme = JSON.stringify(o);
    }
  }
  updateRow_('Shops', ctx.shop._row, patch);
  return { shop: shopPublic_(findShop_(ctx.shop.shop_id)) };
}
export function timeoffList_(b, ctx) {
  const isOwner = ctx.manager.role === 'owner', own = str_(ctx.manager.staff_id);
  return {
    blocks: readTable_('TimeOff').rows.filter((r) => {
      if (r.shop_id !== ctx.shop.shop_id) return false;
      const who = str_(r.staff_id);
      return isOwner || who === '' || who === own;
    }).map((r) => ({ block_id: str_(r.block_id), staff_id: str_(r.staff_id), date_from: dStr_(r.date_from), date_to: dStr_(r.date_to), start_time: tStr_(r.start_time), end_time: tStr_(r.end_time), reason: str_(r.reason) }))
  };
}
export function timeoffAdd_(b, ctx) {
  const shopId = ctx.shop.shop_id, isOwner = ctx.manager.role === 'owner';
  const staffId = isOwner ? str_(b.staff_id) : str_(ctx.manager.staff_id);
  if (!isOwner && !staffId) throw err_('FORBIDDEN', 'این کار برای شما مجاز نیست');
  if (staffId && !readTable_('Staff').rows.some((r) => r.staff_id === staffId && r.shop_id === shopId && isTrue_(r.active))) throw err_('NOT_FOUND', 'پیدا نشد');
  const from = cleanDate_(b.date_from), to = cleanDate_(b.date_to || b.date_from);
  if (to < from || dayNum_(to) - dayNum_(from) > 366) throw err_('BAD_DATE', 'بازه‌ی تاریخ معتبر نیست');
  let st = '', en = '';
  if (b.start_time || b.end_time) {
    st = cleanTime_(b.start_time, 'ساعت شروع'); en = cleanTime_(b.end_time, 'ساعت پایان');
    if (st >= en) throw err_('BAD_TIME', 'ساعت شروع باید قبل از پایان باشد');
  }
  const id = 'K' + uid_();
  appendRow_('TimeOff', { block_id: id, shop_id: shopId, staff_id: staffId, date_from: from, date_to: to, start_time: st, end_time: en, reason: cleanText_(b.reason, 100), created_at: nowIso_() });
  const conflicts = readTable_('Bookings').rows.filter((r) => {
    if (r.shop_id !== shopId) return false;
    const s = String(r.status);
    if (s !== 'booked' && s !== 'checked_in') return false;
    const d = dStr_(r.date);
    if (d < from || d > to) return false;
    if (staffId && str_(r.staff_id) !== staffId) return false;
    if (!st) return true;
    return tStr_(r.start_time) < en && tStr_(r.end_time) > st;
  }).length;
  return { block_id: id, conflicts: conflicts };
}
export function timeoffRemove_(b, ctx) {
  const isOwner = ctx.manager.role === 'owner', own = str_(ctx.manager.staff_id);
  const r = readTable_('TimeOff').rows.filter((x) => x.shop_id === ctx.shop.shop_id && str_(x.block_id) === String(b.block_id))[0];
  if (!r) throw err_('NOT_FOUND', 'مورد پیدا نشد');
  if (!isOwner && (!own || str_(r.staff_id) !== own)) throw err_('FORBIDDEN', 'این کار برای شما مجاز نیست');
  deleteRow_('TimeOff', r._row);
  return { removed: true };
}
const API_WINBACK_MAX_ = 5;
export function winbackList_(b, ctx) {
  return {
    rules: readTable_('Winback').rows.filter((r) => r.shop_id === ctx.shop.shop_id).map((r) => ({ rule_id: str_(r.rule_id), days_after: Number(r.days_after) || 0, message: str_(r.message), staff_ids: '', active: isTrue_(r.active) })),
    allowed: winbackAllowed_(String(ctx.shop.plan)), max_messages: API_WINBACK_MAX_
  };
}
export function winbackSet_(b, ctx) {
  if (!winbackAllowed_(String(ctx.shop.plan))) throw err_('PLAN_REQUIRED', 'این امکان فقط در پلن ویژه فعال است');
  let arr = b.messages;
  if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch (e) { throw err_('BAD_REQUEST', 'فرمت پیام‌ها نامعتبر است'); } }
  if (!Array.isArray(arr)) arr = [];
  const msgs = [];
  arr.forEach((m) => { const t = cleanText_(m, 200); if (t.length >= 2) msgs.push(t); });
  if (msgs.length > API_WINBACK_MAX_) throw err_('BAD_REQUEST', 'حداکثر ' + API_WINBACK_MAX_ + ' پیام');
  let days = 0;
  if (msgs.length) days = numField_(b.days_after, 1, 365, true);
  const old = readTable_('Winback').rows.filter((r) => r.shop_id === ctx.shop.shop_id).map((r) => r._row);
  if (old.length) deleteRows_('Winback', old);
  msgs.forEach((m) => appendRow_('Winback', { rule_id: 'W' + uid_(), shop_id: ctx.shop.shop_id, days_after: days, message: m, active: true }));
  return { saved: msgs.length, days_after: days };
}
