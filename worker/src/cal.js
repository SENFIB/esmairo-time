// ESMAIRO Time - cal.js (تقویم شمسی، میلادی، قمری)
import { err_, shopNow_, dayNum_, addDaysStr_, weekday_, idList_, cleanDate_ } from './util.js';
import { cleanTimezone_ } from './d1.js';

export function calOf_(v) { const c = String(v || '').toLowerCase(); return ['jalali', 'gregorian', 'hijri'].indexOf(c) !== -1 ? c : 'gregorian'; }
function calPad_(n) { return (n < 10 ? '0' : '') + n; }
function calIso_(y, m, d) { let ys = String(y); while (ys.length < 4) ys = '0' + ys; return ys + '-' + calPad_(m) + '-' + calPad_(d); }
function calJdn_(iso) { return dayNum_(iso) + 2440588; }
function calIsoOfJdn_(j) { return new Date((j - 2440588) * 86400000).toISOString().slice(0, 10); }
function calG2J_(gy, gm, gd) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334], gy2 = gm > 2 ? gy + 1 : gy;
  let days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + gdm[gm - 1];
  let jy = -1595 + (33 * Math.floor(days / 12053));
  days %= 12053; jy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? (days % 31) : ((days - 186) % 30));
  return [jy, jm, jd];
}
function calJ2G_(jy, jm, jd) {
  jy += 1595;
  let days = -355668 + (365 * jy) + (Math.floor(jy / 33) * 8) + Math.floor(((jy % 33) + 3) / 4) + jd + (jm < 7 ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) { days--; gy += 100 * Math.floor(days / 36524); days %= 36524; if (days >= 365) days++; }
  gy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { gy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || (gy % 400 === 0);
  const sal = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm;
  for (gm = 0; gm < 13 && gd > sal[gm]; gm++) gd -= sal[gm];
  return [gy, gm, gd];
}
function calH2Jdn_(y, m, d) { return Math.floor((11 * y + 3) / 30) + 354 * y + 30 * m - Math.floor((m - 1) / 2) + d + 1948440 - 385; }
function calJdn2H_(jd) {
  let l = jd - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  l = l - 10631 * n + 354;
  const j = Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) + Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l = l - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
  const m = Math.floor((24 * l) / 709), d = l - Math.floor((709 * m) / 24), y = 30 * n + j - 30;
  return { y: y, m: m, d: d };
}
export function calPartsOf_(cal, iso) {
  const p = String(iso).split('-').map(Number);
  if (cal === 'jalali') { const j = calG2J_(p[0], p[1], p[2]); return { y: j[0], m: j[1], d: j[2] }; }
  if (cal === 'hijri') return calJdn2H_(calJdn_(iso));
  return { y: p[0], m: p[1], d: p[2] };
}
function calStart_(cal, y, m) {
  if (cal === 'jalali') { const g = calJ2G_(y, m, 1); return calIso_(g[0], g[1], g[2]); }
  if (cal === 'hijri') return calIsoOfJdn_(calH2Jdn_(y, m, 1));
  return calIso_(y, m, 1);
}
export function calMonthLen_(cal, y, m) {
  const ny = m >= 12 ? y + 1 : y, nm = m >= 12 ? 1 : m + 1;
  return dayNum_(calStart_(cal, ny, nm)) - dayNum_(calStart_(cal, y, m));
}
export function calMonthRoute_(b) {
  const cal = calOf_(b.calendar), off = Math.floor(Number(b.offset) || 0);
  if (off < -12 || off > 36) throw err_('BAD_REQUEST', 'ماه نامعتبر است');
  try {
    const today = shopNow_(cleanTimezone_('')).date, p = calPartsOf_(cal, today), idx = p.y * 12 + (p.m - 1) + off;
    const y = Math.floor(idx / 12), m = (idx % 12) + 1, start = calStart_(cal, y, m), len = calMonthLen_(cal, y, m);
    if (!(len >= 28 && len <= 31)) throw new Error('bad month length ' + len);
    const days = [];
    for (let i = 0; i < len; i++) days.push(addDaysStr_(start, i));
    return { calendar: cal, offset: off, year: y, month: m, today: today, days: days, first_weekday: weekday_(start) };
  } catch (e) { throw err_('CAL_UNAVAILABLE', 'تقویم در دسترس نیست'); }
}
export function calPartsRoute_(b) {
  const cal = calOf_(b.calendar);
  let dates = b.dates;
  if (typeof dates === 'string') dates = idList_(dates);
  if (!Array.isArray(dates)) dates = [];
  if (dates.length > 400) throw err_('BAD_REQUEST', 'تعداد تاریخ‌ها زیاد است');
  return { calendar: cal, parts: dates.map((d) => { try { return calPartsOf_(cal, cleanDate_(d)); } catch (e) { return { y: 0, m: 0, d: 0 }; } }) };
}
