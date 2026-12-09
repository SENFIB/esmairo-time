// ESMAIRO Time - auth.js : ثبت‌نام، ورود، توکن
import { str_, isTrue_, err_, sha256_, hashPassword_, newSalt_, nowIso_, uid_, cleanDevice_, cleanText_, cleanPhone_, cleanUsername_, checkPassword_, cleanGenderIn_, cleanTime_, normDaysOff_, rateCheck_, rateFail_, rateReset_ } from './util.js';
import { readTable_, appendRow_, updateRow_, findShop_, cleanTimezone_ } from './d1.js';
import { staffLimit_, shiftCap_, subscription_, hasShifts_, cleanShifts_, cleanCurrencyLoose_, cleanBizLoose_ } from './plan.js';
import { shopPublic_ } from './shop.js';
export function limitsOf_(shop) { return { max_staff: staffLimit_(shop.plan), max_shifts: shiftCap_(shop.plan) }; }
export function session_(m, shop, token) {
  return { token: token, manager_id: m.manager_id, role: m.role, staff_id: str_(m.staff_id), username: m.username, shop: shopPublic_(shop), subscription: subscription_(shop), limits: limitsOf_(shop) };
}
export function issueToken_(m) {
  const secret = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
  const list = str_(m.token).split(',').filter(String);
  list.push(sha256_(secret));
  while (list.length > 3) list.shift();
  const tokenStr = list.join(',');
  updateRow_('Managers', m._row, { token: tokenStr, last_login: nowIso_() });
  m.token = tokenStr;
  return m.manager_id + '.' + secret;
}
export function authenticate_(b) {
  const tok = String(b.token || ''), i = tok.indexOf('.');
  if (i < 1) throw err_('UNAUTHORIZED', 'لطفاً دوباره وارد شوید');
  const mid = tok.slice(0, i), hash = sha256_(tok.slice(i + 1));
  const m = readTable_('Managers').rows.filter((r) => r.manager_id === mid)[0];
  if (!m || str_(m.token).split(',').indexOf(hash) === -1) throw err_('UNAUTHORIZED', 'لطفاً دوباره وارد شوید');
  const shop = findShop_(m.shop_id);
  if (!shop) throw err_('UNAUTHORIZED', 'لطفاً دوباره وارد شوید');
  if (m.role === 'staff') {
    if (str_(m.device_id) !== String(b.device_id || '')) throw err_('DEVICE_MISMATCH', 'این حساب به دستگاه دیگری وصل است');
    const st = readTable_('Staff').rows.filter((r) => r.staff_id === m.staff_id)[0];
    if (!st || !isTrue_(st.active)) throw err_('UNAUTHORIZED', 'دسترسی شما غیرفعال شده است');
  }
  return { manager: m, shop: shop };
}
export function registerShop_(b, _c, rt) {
  if (rt.kind !== 'owner') throw err_('FORBIDDEN', 'دسترسی مجاز نیست');
  const shop = findShop_(rt.shopId);
  if (!shop) throw err_('NOT_FOUND', 'کسب‌وکار پیدا نشد');
  if (readTable_('Managers').rows.some((r) => r.role === 'owner')) throw err_('ALREADY_REGISTERED', 'این کسب‌وکار قبلاً ثبت شده است، وارد شوید');
  const deviceId = cleanDevice_(b.device_id);
  const shopName = cleanText_(b.shop_name, 60) || str_(shop.name);
  if (shopName.length < 2) throw err_('BAD_NAME', 'نام کسب‌وکار معتبر نیست');
  const phone = cleanPhone_(b.phone || shop.phone);
  const username = cleanUsername_(b.username);
  checkPassword_(b.password);
  const gender = cleanGenderIn_(b.gender);
  if (rt.taken) throw err_('USERNAME_TAKEN', 'این نام کاربری قبلاً گرفته شده است');
  const planKey = String(shop.plan);
  let ownerShifts = null;
  if (b.owner_is_barber !== false) {
    const cap = shiftCap_(planKey);
    if (hasShifts_(b.shifts)) ownerShifts = cleanShifts_(b.shifts, cap);
    else if (b.work_start && b.work_end) ownerShifts = cleanShifts_([{ start: cleanTime_(b.work_start, 'ساعت شروع'), end: cleanTime_(b.work_end, 'ساعت پایان') }], cap);
  }
  const nowS = nowIso_();
  const lang = ['fa', 'en', 'ar'].indexOf(b.language) !== -1 ? b.language : 'fa';
  const calMap = { fa: 'jalali', en: 'gregorian', ar: 'hijri' };
  const cal = ['jalali', 'gregorian', 'hijri'].indexOf(b.calendar) !== -1 ? b.calendar : calMap[lang];
  updateRow_('Shops', shop._row, {
    name: shopName, phone: phone, address: cleanText_(b.address, 200), city: cleanText_(b.city, 60),
    language: lang, calendar: cal, timezone: cleanTimezone_(b.timezone), currency: cleanCurrencyLoose_(b.currency),
    gender: gender, biz_type: cleanBizLoose_(b.biz_type)
  });
  const shopId = shop.shop_id, managerId = 'M' + uid_();
  let staffId = '';
  if (b.owner_is_barber !== false) {
    staffId = 'T' + uid_();
    appendRow_('Staff', {
      staff_id: staffId, shop_id: shopId, name: cleanText_(b.owner_name, 60) || username, specialty: '', service_ids: '',
      work_start: ownerShifts ? ownerShifts.ws : '09:00', work_end: ownerShifts ? ownerShifts.we : '18:00',
      shifts: ownerShifts ? ownerShifts.str : '', schedule_set: ownerShifts ? true : false,
      days_off: normDaysOff_(b.days_off), active: true, created_at: nowS, rating_sum: 0, rating_count: 0, manager_id: managerId
    });
  }
  const salt = newSalt_();
  const mgr = { manager_id: managerId, shop_id: shopId, username: username, password_hash: hashPassword_(String(b.password), salt), salt: salt, token: '', role: 'owner', created_at: nowS, staff_id: staffId, device_id: deviceId };
  mgr._row = appendRow_('Managers', mgr);
  return session_(mgr, findShop_(shopId), issueToken_(mgr));
}
export function login_(b) {
  const deviceId = cleanDevice_(b.device_id), username = String(b.username || '').trim().toLowerCase(), rk = 'login:' + username;
  rateCheck_(rk, 5);
  const m = readTable_('Managers').rows.filter((r) => r.username === username)[0];
  const okPass = m && hashPassword_(String(b.password || ''), str_(m.salt)) === str_(m.password_hash);
  if (!okPass) { rateFail_(rk, 900); throw err_('BAD_CREDENTIALS', 'نام کاربری یا رمز اشتباه است'); }
  if (m.role === 'staff' && str_(m.device_id) !== deviceId) throw err_('DEVICE_MISMATCH', 'این حساب به دستگاه دیگری وصل است. از صاحب کسب‌وکار کد دعوت جدید بخواهید');
  const shop = findShop_(m.shop_id);
  if (!shop) throw err_('BAD_CREDENTIALS', 'نام کاربری یا رمز اشتباه است');
  if (m.role === 'staff') {
    const st = readTable_('Staff').rows.filter((r) => r.staff_id === m.staff_id)[0];
    if (!st || !isTrue_(st.active)) throw err_('FORBIDDEN', 'دسترسی شما غیرفعال شده است');
  }
  rateReset_(rk);
  return session_(m, shop, issueToken_(m));
}
export function me_(b, ctx) {
  return { manager_id: ctx.manager.manager_id, role: ctx.manager.role, staff_id: str_(ctx.manager.staff_id), username: ctx.manager.username, shop: shopPublic_(ctx.shop), subscription: subscription_(ctx.shop), limits: limitsOf_(ctx.shop) };
}
export function logout_(b, ctx) {
  const hash = sha256_(String(b.token).slice(String(b.token).indexOf('.') + 1));
  const list = str_(ctx.manager.token).split(',').filter((h) => h && h !== hash);
  updateRow_('Managers', ctx.manager._row, { token: list.join(',') });
  return { logged_out: true };
}
export function renew_() { throw err_('RENEW_VIA_PAY', 'تمدید از بخش پرداخت انجام می‌شود'); }
