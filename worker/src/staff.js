// ESMAIRO Time - staff.js (پرسنل، کد دعوت، خدمات)
import {
  err_, str_, isTrue_, uid_, nowIso_, addDaysIso_, hashPassword_, newSalt_, latinDigits_, cleanText_,
  cleanDevice_, cleanUsername_, checkPassword_, cleanTime_, numField_, idList_, normDaysOff_, ratingAvg_,
  cleanCat_, tStr_, minToTime_, rateCheck_, rateFail_, rateReset_
} from './util.js';
import { readTable_, appendRow_, updateRow_, deleteRow_, findShop_, cfgNum_ } from './d1.js';
import {
  staffLimit_, shiftCap_, hasShifts_, cleanShifts_, API_SHIFTS_HARD_, shiftsToStr_, staffShifts_, assertSubscription_
} from './plan.js';
import { session_, issueToken_ } from './auth.js';

// ======================= پرسنل =======================
export function activeStaffCount_(shopId) { return readTable_('Staff').rows.filter((r) => r.shop_id === shopId && isTrue_(r.active)).length; }
export function activeServiceIds_(shopId) { return readTable_('Services').rows.filter((r) => r.shop_id === shopId && isTrue_(r.active)).map((r) => str_(r.service_id)); }
export function cleanServiceIds_(shopId, v) {
  const ids = idList_(v), valid = activeServiceIds_(shopId);
  ids.forEach((id) => { if (valid.indexOf(id) === -1) throw err_('NOT_FOUND', 'خدمت پیدا نشد'); });
  return ids.join(',');
}
export function staffAdd_(b, ctx) {
  const shopId = ctx.shop.shop_id, limit = staffLimit_(ctx.shop.plan);
  if (activeStaffCount_(shopId) >= limit) throw err_('STAFF_LIMIT', 'سقف تعداد پرسنل در این پلن ' + limit + ' نفر است');
  const name = cleanText_(b.name, 60);
  if (name.length < 2) throw err_('BAD_NAME', 'نام معتبر نیست');
  const cap = shiftCap_(ctx.shop.plan);
  let ws = '09:00', we = '18:00', shiftsStr = '';
  if (hasShifts_(b.shifts)) { const sh = cleanShifts_(b.shifts, cap); ws = sh.ws; we = sh.we; shiftsStr = sh.str; }
  else if (b.work_start || b.work_end) {
    ws = b.work_start ? cleanTime_(b.work_start, 'ساعت شروع') : '09:00';
    we = b.work_end ? cleanTime_(b.work_end, 'ساعت پایان') : '18:00';
    if (ws >= we) throw err_('BAD_TIME', 'ساعت شروع باید قبل از پایان باشد');
    shiftsStr = ws + '-' + we;
  }
  const staffId = 'T' + uid_();
  appendRow_('Staff', {
    staff_id: staffId, shop_id: shopId, name: name, specialty: cleanText_(b.specialty, 60), service_ids: cleanServiceIds_(shopId, b.service_ids),
    work_start: ws, work_end: we, shifts: shiftsStr, schedule_set: false, days_off: normDaysOff_(b.days_off), active: true, created_at: nowIso_(), rating_sum: 0, rating_count: 0
  });
  return { staff_id: staffId, schedule_set: false };
}
export function staffUpdate_(b, ctx) {
  const shopId = ctx.shop.shop_id, isOwner = ctx.manager.role === 'owner';
  let sid = String(b.staff_id || '');
  if (!isOwner) {
    const own = str_(ctx.manager.staff_id);
    if (!own || (sid && sid !== own)) throw err_('FORBIDDEN', 'این کار برای شما مجاز نیست');
    sid = own;
  }
  const st = readTable_('Staff').rows.filter((r) => r.staff_id === sid && r.shop_id === shopId && isTrue_(r.active))[0];
  if (!st) throw err_('NOT_FOUND', 'پیدا نشد');
  const patch = {};
  if (isOwner) {
    if (b.name !== undefined) { const n = cleanText_(b.name, 60); if (n.length < 2) throw err_('BAD_NAME', 'نام معتبر نیست'); patch.name = n; }
    if (b.specialty !== undefined) patch.specialty = cleanText_(b.specialty, 60);
    if (b.service_ids !== undefined) patch.service_ids = cleanServiceIds_(shopId, b.service_ids);
  }
  let sched = null;
  if (b.shifts !== undefined && hasShifts_(b.shifts)) sched = cleanShifts_(b.shifts, API_SHIFTS_HARD_);
  else if (b.work_start !== undefined || b.work_end !== undefined) {
    const ws = b.work_start !== undefined ? cleanTime_(b.work_start, 'ساعت شروع') : (tStr_(st.work_start) || '09:00');
    const we = b.work_end !== undefined ? cleanTime_(b.work_end, 'ساعت پایان') : (tStr_(st.work_end) || '18:00');
    if (ws >= we) throw err_('BAD_TIME', 'ساعت شروع باید قبل از پایان باشد');
    sched = cleanShifts_([{ start: ws, end: we }], API_SHIFTS_HARD_);
  }
  if (sched) {
    const cap = shiftCap_(ctx.shop.plan), unchanged = sched.str === shiftsToStr_(staffShifts_(st));
    if (sched.list.length > cap && !unchanged) throw err_('SHIFT_LIMIT', 'تعداد شیفت‌ها از سقف این پلن بیشتر است (حداکثر ' + cap + ')');
    patch.shifts = sched.str; patch.work_start = sched.ws; patch.work_end = sched.we; patch.schedule_set = true;
  }
  if (b.days_off !== undefined) patch.days_off = normDaysOff_(b.days_off);
  if (isOwner) {
    if (b.clear_overtime === true || b.overtime_min === null || b.overtime_min === '') patch.overtime_min = '';
    else if (b.overtime_min !== undefined) patch.overtime_min = numField_(b.overtime_min, 0, 240, true);
  }
  updateRow_('Staff', st._row, patch);
  return { staff_id: sid, schedule_set: sched ? true : isTrue_(st.schedule_set) };
}
export function staffList_(b, ctx) {
  const shopId = ctx.shop.shop_id, isOwner = ctx.manager.role === 'owner';
  const invites = readTable_('Invites').rows.filter((r) => r.shop_id === shopId && r.status === 'active' && new Date(str_(r.expires_at)) > new Date());
  const list = readTable_('Staff').rows.filter((r) => {
    if (r.shop_id !== shopId || !isTrue_(r.active)) return false;
    return isOwner || r.staff_id === ctx.manager.staff_id;
  }).map((r) => {
    const inv = invites.filter((i) => i.staff_id === r.staff_id)[0], shifts = staffShifts_(r);
    return {
      staff_id: r.staff_id, name: r.name, specialty: str_(r.specialty), service_ids: str_(r.service_ids), service_id_list: idList_(r.service_ids),
      work_start: tStr_(r.work_start), work_end: tStr_(r.work_end), shifts: shiftsToStr_(shifts),
      shift_list: shifts.map((x) => ({ start: minToTime_(x.s), end: minToTime_(x.e) })), schedule_set: isTrue_(r.schedule_set),
      days_off: str_(r.days_off), days_off_list: idList_(r.days_off).map(Number),
      overtime_min: (r.overtime_min === '' || r.overtime_min == null) ? null : Number(r.overtime_min),
      rating_avg: ratingAvg_(r.rating_sum, r.rating_count), rating_count: Number(r.rating_count) || 0,
      has_login: !!str_(r.manager_id), invite: isOwner && inv ? { code: str_(inv.invite_code), expires_at: str_(inv.expires_at) } : null
    };
  });
  return { staff: list, max_staff: staffLimit_(ctx.shop.plan), max_shifts: shiftCap_(ctx.shop.plan) };
}
export function revokeInvitesOfStaff_(staffId) {
  readTable_('Invites').rows.forEach((r) => { if (r.staff_id === staffId && r.status === 'active') updateRow_('Invites', r._row, { status: 'revoked' }); });
}
export function staffRemove_(b, ctx) {
  const st = readTable_('Staff').rows.filter((r) => r.staff_id === String(b.staff_id) && r.shop_id === ctx.shop.shop_id)[0];
  if (!st) throw err_('NOT_FOUND', 'پیدا نشد');
  const mgrId = str_(st.manager_id);
  const mgr = mgrId ? readTable_('Managers').rows.filter((r) => r.manager_id === mgrId)[0] : null;
  if (mgr && mgr.role === 'owner') throw err_('CANT_REMOVE_OWNER', 'برای کنار گذاشتن خودت از لیست پرسنل، گزینه‌ی مربوط به خودت را خاموش کن');
  updateRow_('Staff', st._row, { active: false, manager_id: '' });
  revokeInvitesOfStaff_(st.staff_id);
  if (mgr) deleteRow_('Managers', mgr._row);
  return { removed: true };
}
export function ownerBarber_(b, ctx) {
  const m = ctx.manager, shopId = ctx.shop.shop_id, sid = str_(m.staff_id);
  const cur = sid ? readTable_('Staff').rows.filter((r) => r.staff_id === sid)[0] : null;
  const isBarber = !!(cur && isTrue_(cur.active));
  if (b.enabled === true) {
    if (isBarber) return { is_barber: true, staff_id: sid };
    const limit = staffLimit_(ctx.shop.plan);
    if (activeStaffCount_(shopId) >= limit) throw err_('STAFF_LIMIT', 'سقف تعداد پرسنل در این پلن ' + limit + ' نفر است');
    const staffId = 'T' + uid_();
    appendRow_('Staff', {
      staff_id: staffId, shop_id: shopId, name: cleanText_(b.name, 60) || m.username, specialty: cleanText_(b.specialty, 60), service_ids: '',
      work_start: '09:00', work_end: '18:00', shifts: '', schedule_set: false, days_off: '', active: true, created_at: nowIso_(), rating_sum: 0, rating_count: 0, manager_id: m.manager_id
    });
    updateRow_('Managers', m._row, { staff_id: staffId });
    return { is_barber: true, staff_id: staffId };
  }
  if (isBarber) { updateRow_('Staff', cur._row, { active: false, manager_id: '' }); revokeInvitesOfStaff_(sid); }
  updateRow_('Managers', m._row, { staff_id: '' });
  return { is_barber: false, staff_id: '' };
}

// ======================= کد دعوت =======================
const API_INVITE_ALPHABET_ = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newInviteCode_() {
  const hex = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
  let c = '';
  for (let i = 0; i < 8; i++) c += API_INVITE_ALPHABET_.charAt(parseInt(hex.substr(i * 2, 2), 16) % API_INVITE_ALPHABET_.length);
  return c.slice(0, 4) + '-' + c.slice(4);
}
export function normInvite_(v) { const raw = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return raw.length === 8 ? raw.slice(0, 4) + '-' + raw.slice(4) : raw; }
export function inviteCreate_(b, ctx) {
  const shopId = ctx.shop.shop_id;
  const st = readTable_('Staff').rows.filter((r) => r.staff_id === String(b.staff_id) && r.shop_id === shopId && isTrue_(r.active))[0];
  if (!st) throw err_('NOT_FOUND', 'پیدا نشد');
  const mgrId = str_(st.manager_id);
  if (mgrId) {
    const mg = readTable_('Managers').rows.filter((r) => r.manager_id === mgrId)[0];
    if (mg && mg.role === 'owner') throw err_('FORBIDDEN', 'برای صاحب کسب‌وکار کد دعوت لازم نیست');
  }
  const today = nowIso_().slice(0, 10);
  const todayCount = readTable_('Invites').rows.filter((r) => r.shop_id === shopId && str_(r.created_at).slice(0, 10) === today).length;
  if (todayCount >= cfgNum_('max_invites_per_day', 5)) throw err_('INVITE_LIMIT', 'سقف ساخت کد دعوت در روز پر شده است');
  revokeInvitesOfStaff_(st.staff_id);
  const code = newInviteCode_(), now = new Date(), expires = addDaysIso_(now, cfgNum_('invite_valid_days', 7));
  appendRow_('Invites', { invite_code: code, shop_id: shopId, staff_id: st.staff_id, status: 'active', created_at: now.toISOString(), expires_at: expires });
  return { invite_code: code, expires_at: expires, staff_id: st.staff_id };
}
export function inviteRevoke_(b, ctx) {
  const code = normInvite_(b.invite_code);
  const inv = readTable_('Invites').rows.filter((r) => str_(r.invite_code) === code && r.shop_id === ctx.shop.shop_id)[0];
  if (!inv) throw err_('NOT_FOUND', 'کد پیدا نشد');
  if (inv.status === 'active') updateRow_('Invites', inv._row, { status: 'revoked' });
  return { revoked: true };
}
export function joinWithInvite_(b, _c, rt) {
  const deviceId = cleanDevice_(b.device_id), rk = 'join:' + deviceId;
  rateCheck_(rk, 8);
  const code = normInvite_(b.invite_code), username = cleanUsername_(b.username);
  checkPassword_(b.password);
  const inv = readTable_('Invites').rows.filter((r) => str_(r.invite_code) === code)[0];
  const valid = inv && inv.status === 'active' && new Date(str_(inv.expires_at)) > new Date();
  if (!valid) { rateFail_(rk, 3600); throw err_('INVITE_INVALID', 'کد دعوت معتبر نیست، منقضی شده یا قبلاً استفاده شده است'); }
  const shop = findShop_(inv.shop_id);
  if (!shop) throw err_('INVITE_INVALID', 'کد دعوت معتبر نیست');
  assertSubscription_(shop);
  const st = readTable_('Staff').rows.filter((r) => r.staff_id === inv.staff_id)[0];
  if (!st || !isTrue_(st.active)) throw err_('INVITE_INVALID', 'کد دعوت معتبر نیست');
  if (rt.taken) throw err_('USERNAME_TAKEN', 'این نام کاربری قبلاً گرفته شده است');
  const oldId = str_(st.manager_id);
  const oldMgr = oldId ? readTable_('Managers').rows.filter((r) => r.manager_id === oldId)[0] : null;
  if (oldMgr && oldMgr.role === 'owner') throw err_('INVITE_INVALID', 'کد دعوت معتبر نیست');
  const nowS = nowIso_(), managerId = 'M' + uid_(), salt = newSalt_();
  const mgr = { manager_id: managerId, shop_id: shop.shop_id, username: username, password_hash: hashPassword_(String(b.password), salt), salt: salt, token: '', role: 'staff', created_at: nowS, staff_id: st.staff_id, device_id: deviceId };
  mgr._row = appendRow_('Managers', mgr);
  updateRow_('Staff', st._row, { manager_id: managerId });
  updateRow_('Invites', inv._row, { status: 'used', used_at: nowS, used_by_manager: managerId, used_device: deviceId });
  const session = session_(mgr, shop, issueToken_(mgr));
  if (oldMgr) deleteRow_('Managers', oldMgr._row);
  rateReset_(rk);
  return session;
}

// ======================= خدمات =======================
export function svcOut_(r) {
  return { service_id: str_(r.service_id), name: str_(r.name), duration_min: Number(r.duration_min) || 0, price: Number(r.price) || 0, combinable_with: idList_(r.combinable_with), active: isTrue_(r.active), cat: str_(r.cat) };
}
export function serviceList_(b, ctx) {
  const shopId = ctx.shop.shop_id;
  const rows = readTable_('Services').rows.filter((r) => r.shop_id === shopId && isTrue_(r.active));
  const ids = rows.map((r) => str_(r.service_id));
  return { services: rows.map((r) => { const o = svcOut_(r); o.combinable_with = o.combinable_with.filter((x) => ids.indexOf(x) !== -1); return o; }) };
}
export function serviceSave_(b, ctx) {
  const shopId = ctx.shop.shop_id, name = cleanText_(b.name, 60);
  if (name.length < 2) throw err_('BAD_NAME', 'نام خدمت معتبر نیست');
  const dur = numField_(b.duration_min, 5, 480, true);
  const price = numField_(b.price === undefined || b.price === null || b.price === '' ? 0 : b.price, 0, 1000000000, false);
  const all = readTable_('Services').rows.filter((r) => r.shop_id === shopId);
  let id = str_(b.service_id);
  const row = id ? all.filter((r) => r.service_id === id)[0] : null;
  if (id && !row) throw err_('NOT_FOUND', 'خدمت پیدا نشد');
  if (!row) {
    const activeCount = all.filter((r) => isTrue_(r.active)).length;
    if (activeCount >= cfgNum_('max_services_per_shop', 60)) throw err_('SERVICE_LIMIT', 'سقف تعداد خدمات پر شده است');
    id = 'V' + uid_();
  }
  const activeIds = all.filter((r) => isTrue_(r.active)).map((r) => str_(r.service_id));
  const comb = idList_(b.combinable_with).filter((x) => x !== id && activeIds.indexOf(x) !== -1);
  const catIn = b.cat !== undefined ? cleanCat_(b.cat) : null;
  if (row) {
    const patch = { name: name, duration_min: dur, price: price, combinable_with: comb.join(',') };
    if (catIn !== null) patch.cat = catIn;
    updateRow_('Services', row._row, patch);
  } else appendRow_('Services', { service_id: id, shop_id: shopId, name: name, duration_min: dur, price: price, active: true, combinable_with: comb.join(','), cat: catIn || '' });
  all.forEach((o) => {
    if (o.service_id === id) return;
    const cur = idList_(o.combinable_with), has = cur.indexOf(id) !== -1, want = comb.indexOf(str_(o.service_id)) !== -1;
    if (has !== want) updateRow_('Services', o._row, { combinable_with: (want ? cur.concat([id]) : cur.filter((x) => x !== id)).join(',') });
  });
  return { service_id: id };
}
export function serviceAddMany_(b, ctx) {
  const shopId = ctx.shop.shop_id;
  let items = b.items;
  if (typeof items === 'string') { try { items = JSON.parse(items); } catch (e) { throw err_('BAD_REQUEST', 'فرمت خدمت‌ها نامعتبر است'); } }
  if (!Array.isArray(items) || !items.length) throw err_('BAD_REQUEST', 'خدمتی ارسال نشده است');
  if (items.length > 30) throw err_('BAD_REQUEST', 'تعداد خدمت‌ها بیشتر از حد مجاز است');
  const active = readTable_('Services').rows.filter((r) => r.shop_id === shopId && isTrue_(r.active));
  const names = {};
  active.forEach((r) => { names[latinDigits_(str_(r.name)).toLowerCase().trim()] = true; });
  const clean = [];
  let skipped = 0;
  items.forEach((it) => {
    it = it || {};
    const name = cleanText_(it.name, 60);
    if (name.length < 2) throw err_('BAD_NAME', 'نام خدمت معتبر نیست');
    const dur = numField_(it.duration_min, 5, 480, true);
    const price = numField_(it.price === undefined || it.price === null || it.price === '' ? 0 : it.price, 0, 1000000000, false);
    const key = latinDigits_(name).toLowerCase().trim();
    if (names[key]) { skipped++; return; }
    names[key] = true;
    clean.push({ name: name, dur: dur, price: price, cat: cleanCat_(it.cat) });
  });
  if (active.length + clean.length > cfgNum_('max_services_per_shop', 60)) throw err_('SERVICE_LIMIT', 'سقف تعداد خدمات پر شده است');
  const ids = [];
  clean.forEach((c) => {
    const id = 'V' + uid_();
    appendRow_('Services', { service_id: id, shop_id: shopId, name: c.name, duration_min: c.dur, price: c.price, active: true, combinable_with: '', cat: c.cat });
    ids.push(id);
  });
  return { added: ids.length, skipped: skipped, service_ids: ids };
}
export function serviceRemove_(b, ctx) {
  const shopId = ctx.shop.shop_id, id = String(b.service_id || '');
  const all = readTable_('Services').rows.filter((r) => r.shop_id === shopId);
  const row = all.filter((r) => r.service_id === id)[0];
  if (!row) throw err_('NOT_FOUND', 'خدمت پیدا نشد');
  updateRow_('Services', row._row, { active: false });
  all.forEach((o) => {
    const cur = idList_(o.combinable_with);
    if (o.service_id !== id && cur.indexOf(id) !== -1) updateRow_('Services', o._row, { combinable_with: cur.filter((x) => x !== id).join(',') });
  });
  return { removed: true };
}
