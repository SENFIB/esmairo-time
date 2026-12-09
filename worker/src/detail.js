import { err_, str_, isTrue_, idList_, cleanText_, boolIn_, ratingAvg_, shopGender_, normDaysOff_, tzOf_, shopNow_, addDaysIso_, rateCheck_, rateFail_, rateReset_ } from './util.js';
import { cfgNum_, findShop_, readTable_, updateRow_, curStore } from './d1.js';
import { photoOf_, currencyOut_, slotStepOf_, cancelBeforeOf_, bizKey_, winbackAllowed_, bookRange_, weeklyOffList_, themeOut_, cleanAdCats_ } from './plan.js';
import { svcOut_ } from './staff.js';
import { storeOut_ } from './shop.js';
import { liveShopOrThrow_ } from './book.js';

export function shopCard_(s, withRules) {
  const o = {
    shop_id: s.shop_id, name: str_(s.name), phone: str_(s.phone), address: str_(s.address), city: str_(s.city), description: str_(s.description), photo_url: photoOf_(s),
    calendar: str_(s.calendar) || 'gregorian', timezone: tzOf_(s), language: str_(s.language) || 'fa', currency: currencyOut_(s), slot_step_min: slotStepOf_(s),
    cancel_before_min: cancelBeforeOf_(s), rating_avg: ratingAvg_(s.rating_sum, s.rating_count), rating_count: Number(s.rating_count) || 0,
    gender: shopGender_(s), plan: str_(s.plan), biz_type: bizKey_(s)
  };
  if (withRules) o.rules = str_(s.rules);
  return o;
}

export function shopDetail_(b) {
  const shop = liveShopOrThrow_(b.shop_id), shopId = shop.shop_id;
  const svcRows = readTable_('Services').rows.filter((r) => r.shop_id === shopId && isTrue_(r.active));
  const svcIds = svcRows.map((r) => str_(r.service_id));
  const staff = readTable_('Staff').rows.filter((r) => r.shop_id === shopId && isTrue_(r.active)).map((r) => {
    const orig = idList_(r.service_ids);
    let ids = orig.filter((x) => svcIds.indexOf(x) !== -1);
    if (orig.length && !ids.length) ids = ['_'];
    return { staff_id: str_(r.staff_id), name: str_(r.name), specialty: str_(r.specialty), service_ids: ids, rating_avg: ratingAvg_(r.rating_sum, r.rating_count), rating_count: Number(r.rating_count) || 0 };
  });
  const services = svcRows.map((r) => {
    const o = svcOut_(r);
    return { service_id: o.service_id, name: o.name, duration_min: o.duration_min, price: o.price, cat: o.cat, combinable_with: o.combinable_with.filter((x) => svcIds.indexOf(x) !== -1) };
  });
  let winback = [];
  if (winbackAllowed_(String(shop.plan))) {
    winback = readTable_('Winback').rows.filter((r) => r.shop_id === shopId && isTrue_(r.active))
      .map((r) => ({ rule_id: str_(r.rule_id), days_after: Number(r.days_after) || 0, message: str_(r.message), staff_ids: '' }))
      .filter((r) => r.days_after >= 1 && r.message !== '');
  }
  const now = shopNow_(tzOf_(shop)), rg = bookRange_(shop, now.date), card = shopCard_(shop, true);
  card.no_ads = noAdsActive_(shop);
  card.weekly_off = normDaysOff_(shop.weekly_off);
  card.weekly_off_list = weeklyOffList_(shop);
  const th = themeOut_(shop);
  if (th) card.theme = th;
  const stObj = storeOut_(shop);
  if (stObj) card.store = stObj;
  return { shop: card, staff: staff, services: services, winback: winback, max_services: cfgNum_('max_services_per_booking', 3), max_advance_days: rg.last, booking: { mode: rg.mode, days: rg.last + 1, from: rg.from, to: rg.to, weekly_off: weeklyOffList_(shop) } };
}

export function adFree_(plan) { return plan === 'special' || plan === 'personal'; }
export function untilActive_(v) { const raw = str_(v); if (!raw) return false; const d = new Date(raw); return !isNaN(d.getTime()) && d > new Date(); }
export function adActive_(s) {
  if (!isTrue_(s.ad_on) || !idList_(s.ad_cats).length) return false;
  return adFree_(String(s.plan)) || untilActive_(s.ad_until);
}
export function noAdsActive_(s) { if (!isTrue_(s.no_ads_on)) return false; return adFree_(String(s.plan)) || untilActive_(s.no_ads_until); }
export function adGetOut_(s) {
  const plan = String(s.plan);
  return {
    plan: plan, free: adFree_(plan), ad_on: isTrue_(s.ad_on), no_ads_on: isTrue_(s.no_ads_on), ad_active: adActive_(s), no_ads_active: noAdsActive_(s),
    ad_until: str_(s.ad_until), no_ads_until: str_(s.no_ads_until), biz_type: bizKey_(s), ad_text: str_(s.ad_text), ad_cats: idList_(s.ad_cats)
  };
}
export function adGet_(b, ctx) { return adGetOut_(findShop_(ctx.shop.shop_id) || ctx.shop); }
export function adSave_(b, ctx) {
  const s = ctx.shop, free = adFree_(String(s.plan)), patch = {};
  if (b.ad_text !== undefined) patch.ad_text = cleanText_(b.ad_text, 60);
  if (b.ad_cats !== undefined) patch.ad_cats = cleanAdCats_(b.ad_cats).join('|');
  if (b.ad_on !== undefined) {
    const on = boolIn_(b.ad_on);
    if (on && !free && !untilActive_(s.ad_until)) throw err_('AD_CODE_REQUIRED', 'برای فعال‌کردن تبلیغ، «کد تبلیغ» لازم است');
    patch.ad_on = on;
  }
  if (b.no_ads_on !== undefined) {
    const on = boolIn_(b.no_ads_on);
    if (on && !free && !untilActive_(s.no_ads_until)) throw err_('AD_CODE_REQUIRED', 'برای حذف تبلیغ از صفحه‌ی خودت، «کد بدون تبلیغ» لازم است');
    patch.no_ads_on = on;
  }
  if (Object.keys(patch).length) updateRow_('Shops', s._row, patch);
  return adGetOut_(findShop_(s.shop_id));
}
export function normAdCode_(v) { const raw = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return raw.length === 12 ? raw.match(/.{4}/g).join('-') : raw; }
export function adRedeem_(b, ctx, rt) {
  const plan = String(ctx.shop.plan);
  if (adFree_(plan)) throw err_('AD_FREE', 'در پلن شما این امکان رایگان است و کد لازم نیست');
  const rk = 'adcode:' + ctx.shop.shop_id;
  rateCheck_(rk, 10);
  const row = rt.adRow;
  if (!row) { rateFail_(rk, 3600); throw err_('AD_CODE_INVALID', 'کد معتبر نیست'); }
  const status = String(row.status);
  if (status === 'used') { rateFail_(rk, 3600); throw err_('AD_CODE_USED', 'این کد قبلاً استفاده شده است'); }
  if (status !== 'active') { rateFail_(rk, 3600); throw err_('AD_CODE_INVALID', 'کد معتبر نیست'); }
  const type = str_(row.type) === 'no_ads' ? 'no_ads' : 'ad', days = Number(row.duration_days) || 30;
  const untilKey = type === 'ad' ? 'ad_until' : 'no_ads_until', onKey = type === 'ad' ? 'ad_on' : 'no_ads_on';
  const now = new Date(), curRaw = str_(ctx.shop[untilKey]), cur = curRaw ? new Date(curRaw) : null;
  const base = cur && !isNaN(cur.getTime()) && cur > now ? cur : now, patch = {};
  patch[untilKey] = addDaysIso_(base, days); patch[onKey] = true;
  updateRow_('Shops', ctx.shop._row, patch);
  curStore().extra.push(['UPDATE AdCodes SET status=?, used_by_shop=?, used_at=? WHERE code=?', 'used', ctx.shop.shop_id, now.toISOString(), str_(row.code)]);
  rateReset_(rk);
  const out = adGetOut_(findShop_(ctx.shop.shop_id));
  out.type = type;
  return out;
}
