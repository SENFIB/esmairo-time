// ESMAIRO Time - plan.js : تنظیمات، شیفت، اشتراک، نوع کسب‌وکار
import { str_, numOr_, latinDigits_, idList_, minToTime_, timeToMin_, tStr_, weekday_, addDaysStr_, shopGender_, err_ } from './util.js';
import { cfgNum_, config_ } from './d1.js';
import { calOf_, calPartsOf_, calMonthLen_ } from './cal.js';
const API_CURRENCIES_ = ['toman', 'rial', 'dollar', 'euro', 'pound', 'dirham', 'sar', 'lira'];
const API_CUR_LEGACY_ = { 'تومان': 'toman', 'ریال': 'rial', 'دلار': 'dollar', 'یورو': 'euro', 'پوند': 'pound', 'درهم': 'dirham', 'لیر': 'lira' };
export const API_CANCEL_MAX_ = 525600;
export function currencyOut_(s) {
  const raw = str_(s && s.currency).trim(), k = raw.toLowerCase();
  if (API_CURRENCIES_.indexOf(k) !== -1) return k;
  if (API_CUR_LEGACY_[raw]) return API_CUR_LEGACY_[raw];
  return 'toman';
}
export function cleanCurrencyIn_(v) {
  const raw = String(v == null ? '' : v).trim(), k = raw.toLowerCase();
  if (k === '') return 'toman';
  if (API_CURRENCIES_.indexOf(k) !== -1) return k;
  if (API_CUR_LEGACY_[raw]) return API_CUR_LEGACY_[raw];
  throw err_('BAD_REQUEST', 'واحد پول معتبر نیست');
}
export function cleanCurrencyLoose_(v) { try { return cleanCurrencyIn_(v); } catch (e) { return 'toman'; } }
export function cancelBeforeOf_(s) {
  const def = cfgNum_('default_cancel_before_min', 120), n = numOr_(s && s.cancel_before_min, def);
  return n >= 0 ? n : def;
}
export function slotStepOf_(s) {
  const n = Number(s && s.slot_step_min);
  if (n >= 5) return n;
  const d = cfgNum_('default_slot_step_min', 5);
  return d >= 5 ? d : 5;
}
export const API_BOOK_MODES_ = ['week', 'month', 'days'];
export function bookSetting_(s) {
  const raw = str_(s && s.book_mode);
  if (API_BOOK_MODES_.indexOf(raw) === -1) {
    const d = Math.max(1, Math.min(30, Math.floor(cfgNum_('max_advance_days', 30))));
    return { mode: 'days', days: d, legacy: true };
  }
  let n = Math.floor(Number(s.book_days)) || 7;
  n = Math.max(1, Math.min(30, n));
  return { mode: raw, days: n, legacy: false };
}
function weekEndOffset_(cal, wd) { const endDay = cal === 'gregorian' ? 0 : 5; return (endDay - wd + 7) % 7; }
export function bookRange_(shop, today) {
  const cal = calOf_(str_(shop.calendar) || 'gregorian'), st = bookSetting_(shop);
  let last;
  if (st.legacy) last = Math.max(0, Math.floor(cfgNum_('max_advance_days', 30)));
  else if (st.mode === 'week') last = weekEndOffset_(cal, weekday_(today));
  else if (st.mode === 'month') {
    last = 29;
    if (cal !== 'hijri') {
      try {
        const p = calPartsOf_(cal, today);
        last = calMonthLen_(cal, p.y, p.m) - p.d;
        if (!(last >= 0 && last <= 30)) last = 29;
      } catch (e) { last = 29; }
    }
  } else last = st.days - 1;
  return { mode: st.mode, from: today, to: addDaysStr_(today, last), last: last };
}
export function weeklyOffList_(s) { return idList_(s && s.weekly_off).map(Number).filter((n) => !isNaN(n) && n >= 0 && n <= 6); }
export const API_SHIFTS_HARD_ = 20;
const API_SHIFT_DEFAULTS_ = { basic: 2, pro: 3, special: 5, personal: 5 };
export function shiftCap_(plan) {
  const p = String(plan || ''), def = API_SHIFT_DEFAULTS_[p] || 3;
  let n = Math.floor(cfgNum_('max_shifts_' + p, def));
  if (!(n >= 1)) n = def;
  return Math.min(n, API_SHIFTS_HARD_);
}
export function parseShiftStr_(v) {
  const out = [];
  String(v == null ? '' : v).split('|').forEach((p) => {
    const m = latinDigits_(p).trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
    if (!m) return;
    const s = Number(m[1]) * 60 + Number(m[2]), e = Number(m[3]) * 60 + Number(m[4]);
    if (e > s) out.push({ s: s, e: e });
  });
  out.sort((a, b) => a.s - b.s);
  return out;
}
export function shiftsToStr_(list) { return list.map((x) => minToTime_(x.s) + '-' + minToTime_(x.e)).join('|'); }
export function staffShifts_(r) {
  let list = parseShiftStr_(r.shifts);
  if (!list.length) {
    const ws = timeToMin_(tStr_(r.work_start) || '09:00'), we = timeToMin_(tStr_(r.work_end) || '18:00');
    if (we > ws) list = [{ s: ws, e: we }];
  }
  return list;
}
function shiftPart_(x) {
  const m = latinDigits_(x).trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) throw err_('BAD_SHIFTS', 'ساعت‌های کاری معتبر نیست');
  return Number(m[1]) * 60 + Number(m[2]);
}
export function hasShifts_(v) { if (Array.isArray(v)) return v.length > 0; return String(v == null ? '' : v).trim() !== ''; }
export function cleanShifts_(v, cap) {
  const max = cap > 0 ? cap : API_SHIFTS_HARD_;
  let raw = [];
  if (Array.isArray(v)) {
    raw = v.map((x) => {
      if (x && typeof x === 'object') return [x.start !== undefined ? x.start : x.from, x.end !== undefined ? x.end : x.to];
      return String(x).split('-');
    });
  } else raw = String(v == null ? '' : v).split('|').filter((p) => p.trim() !== '').map((p) => p.split('-'));
  if (!raw.length) throw err_('BAD_SHIFTS', 'ساعت‌های کاری معتبر نیست');
  if (raw.length > max) throw err_('SHIFT_LIMIT', 'تعداد شیفت‌ها از سقف این پلن بیشتر است (حداکثر ' + max + ')');
  const list = raw.map((p) => {
    if (!p || p.length !== 2) throw err_('BAD_SHIFTS', 'ساعت‌های کاری معتبر نیست');
    const s = shiftPart_(p[0]), e = shiftPart_(p[1]);
    if (e <= s) throw err_('BAD_SHIFTS', 'شروع هر شیفت باید قبل از پایانش باشد');
    return { s: s, e: e };
  });
  list.sort((a, b) => a.s - b.s);
  for (let i = 1; i < list.length; i++) if (list[i].s < list[i - 1].e) throw err_('BAD_SHIFTS', 'شیفت‌ها نباید هم‌پوشانی داشته باشند');
  return { list: list, str: shiftsToStr_(list), ws: minToTime_(list[0].s), we: minToTime_(list[list.length - 1].e) };
}
export function photoAllowed_(plan) { return plan === 'special' || plan === 'personal'; }
export function winbackAllowed_(plan) { return plan === 'special' || plan === 'personal'; }
export function photoOf_(s) { return photoAllowed_(String(s.plan)) ? str_(s.photo_url) : ''; }
export function staffLimit_(plan) {
  const raw = config_()['max_staff_' + plan];
  let n = Number(raw);
  if (String(plan) === 'basic' && (raw === undefined || raw === '' || isNaN(n))) n = 1;
  if (!(n > 0)) n = Number(config_().max_staff_hard_cap) || 30;
  return n;
}
export function subscription_(shop) {
  const cfg = config_(), warn = cfgNum_('expiry_warn_days', 3);
  const free = shop.plan === 'basic' && String(cfg.basic_is_free).toUpperCase() === 'TRUE';
  const exp = shop.expires_at ? new Date(str_(shop.expires_at)) : null;
  const base = { expires_at: str_(shop.expires_at), warn_days: warn };
  if (String(shop.status) !== 'active') return Object.assign({ state: 'deactive', free: false, days_left: 0, expiring_soon: false }, base);
  if (free) return Object.assign({ state: 'active', free: true, days_left: null, expiring_soon: false }, base);
  const now = new Date();
  if (!exp || isNaN(exp.getTime()) || exp <= now) return Object.assign({ state: 'expired', free: false, days_left: 0, expiring_soon: false }, base);
  const daysLeft = Math.ceil((exp - now) / 86400000);
  return Object.assign({ state: 'active', free: false, days_left: daysLeft, expiring_soon: daysLeft <= warn }, base);
}
export function assertSubscription_(shop) {
  const s = subscription_(shop);
  if (s.state === 'expired') throw err_('SUBSCRIPTION_EXPIRED', 'اشتراک تمام شده است. لایسنس جدید وارد کنید');
  if (s.state === 'deactive') throw err_('SHOP_DEACTIVATED', 'این اشتراک غیرفعال شده است');
}
export function shopLive_(s) { return String(s.status) === 'active' && subscription_(s).state === 'active'; }
const API_BIZ_TYPES_ = {
  barber: 'beauty', salon: 'beauty', hair_color: 'beauty', nails: 'beauty', lash_brow: 'beauty', makeup: 'beauty', skin: 'beauty',
  massage: 'wellness', spa: 'wellness', relax: 'wellness', yoga: 'wellness', meditation: 'wellness', fitness_pt: 'wellness',
  carwash: 'auto', detailing: 'auto', oil_change: 'auto', garage: 'auto', body_paint: 'auto', car_inspect: 'auto',
  photo_studio: 'pro', wedding_photo: 'pro', biz_consult: 'pro', lawyer: 'pro', fin_consult: 'pro', translation: 'pro',
  gym: 'edu', private_coach: 'edu', music_school: 'edu', language_class: 'edu', driving_class: 'edu', private_class: 'edu',
  pet_grooming: 'pets', vet: 'pets', pet_care: 'pets', pet_training: 'pets'
};
export const API_BIZ_WORDS_ = {
  beauty: 'beauty hair salon barber آرایش آرایشگاه آرایشگر زیبایی سالن مو ناخن اصلاح تجميل حلاق صالون حلاقة',
  wellness: 'wellness spa massage yoga fitness relax سلامت ماساژ مساج اسپا یوگا تناسب استجمام عافیت',
  auto: 'auto car garage carwash خودرو ماشین کارواش تعمیرگاه سيارات سيارة غسيل صيانة',
  pro: 'professional photo lawyer consulting translation عکاسی عکاس وکیل مشاوره ترجمه تصوير محامي استشارات',
  edu: 'education class lesson coach school gym آموزش کلاس مربی مدرسه آموزشگاه دروس تعليم مدرب',
  pets: 'pet vet animal حیوان خانگی دامپزشک حیوانات پت حيوانات بيطري'
};
function bizValid_(k) { return Object.prototype.hasOwnProperty.call(API_BIZ_TYPES_, k); }
export function bizKey_(s) {
  const k = str_(s && s.biz_type).trim().toLowerCase();
  if (bizValid_(k)) return k;
  return shopGender_(s) === 'women' ? 'salon' : 'barber';
}
export function bizGroupOf_(key) { return API_BIZ_TYPES_[key] || 'beauty'; }
export function cleanBizIn_(v) {
  const k = String(v == null ? '' : v).trim().toLowerCase();
  if (k === '') return '';
  if (!bizValid_(k)) throw err_('BAD_REQUEST', 'نوع کسب‌وکار معتبر نیست');
  return k;
}
export function cleanBizLoose_(v) { const k = String(v == null ? '' : v).trim().toLowerCase(); return bizValid_(k) ? k : ''; }
export function cleanAdCats_(v) {
  let list = v;
  if (typeof list === 'string') {
    const t = list.trim();
    if (t.charAt(0) === '[') { try { list = JSON.parse(t); } catch (e) { list = t; } }
  }
  return idList_(list).filter(bizValid_);
}
export function themeAllowed_(plan) { return plan === 'special' || plan === 'personal'; }
export function themeOut_(s) { return themeAllowed_(String(s.plan)) ? str_(s.theme) : ''; }
