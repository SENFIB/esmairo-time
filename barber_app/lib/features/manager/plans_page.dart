import 'package:barber_core/barber_core.dart';
import 'package:flutter/material.dart';

import '../../app/fmt.dart';
import '../../app/free_plan.dart';
import '../../app/plans_config.dart';
import '../../app/settings.dart';
import '../../app/strings_pay.dart';
import '../../app/strings_s6.dart';
import '../../app/theme.dart';
import '../../app/widgets.dart';
import 'buy_page.dart';
import 'pay_api.dart';
import '../shop/pay_api.dart' show loadPlanInfo;
import 'pay_page.dart';
import 'renew_page.dart';
import 'shop_api.dart';

class PlansPage extends StatefulWidget {
  const PlansPage(this.ctx, {super.key});
  final ShopCtx ctx;

  @override
  State<PlansPage> createState() => _PlansPageState();
}

class _PlansPageState extends State<PlansPage> {
  String _sel = '';
  int _months = 1;
  bool _loaded = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_loaded) return;
    _loaded = true;
    loadPlanInfo(SettingsScope.of(context)).then((_) {
      if (mounted) setState(() {});
    });
  }

  IconData _icon(String key) {
    switch (key) {
      case 'free':
        return Icons.card_giftcard_rounded;
      case 'pro':
        return Icons.workspace_premium_rounded;
      case 'special':
        return Icons.diamond_rounded;
    }
    return Icons.content_cut_rounded;
  }

  /// فارسی: فقط تومان. زبان‌های دیگر: فقط تتر.
  bool _usdtMode(PlanDef p, String lang) => p.autoPay && lang != 'fa';

  String _amount(num v, bool usdt, String lang) =>
      usdt ? fmtUsdt(v, lang) : fmtNum(v.round(), lang);

  String _priceLine(PlanDef p, T6 t, String lang) {
    if (p.isFree) return freeTx(lang, 'price');
    if (p.monthly == 0 && !p.autoPay) return t.t('pl_free_now');
    final usdt = _usdtMode(p, lang);
    final base = usdt ? p.usdtMonthly : p.monthly;
    final c = usdt ? 'USDT' : t.t('pl_toman');
    return t.t('pl_per_month', {'p': _amount(base, usdt, lang), 'c': c});
  }

  String _planTitle(PlanDef p, T6 t, String lang) => p.isFree
      ? freeTx(lang, 'name')
      : (planNameOverride(p.key, lang) ?? t.t('pl_name_${p.key}'));

  String _featureText(PlanDef p, String f, T6 t, String lang,
      Map<String, Object?> nArgs) {
    if (p.isFree) return freeTx(lang, f);
    final k = (f == 'pl_f_barbers' && p.maxBarbers == 1) ? 'pl_f_barber_one' : f;
    return t.t(k, nArgs);
  }

  /// جمع کل: تتر (غیرفارسی) یا تومان (فارسی)
  num _total(PlanDef p, bool usdt) {
    if (usdt) return planTotalUsdt(p, _months);
    return planTotal(p, _months);
  }

  /// خرید با تتر. صفحهٔ پرداخت کد فعال‌سازی یا 'renewed' برمی‌گرداند.
  Future<void> _buy(PlanDef p) async {
    final res = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => PayPage(
          ctx: widget.ctx,
          plan: p,
          months: _months,
          method: 'usdt',
        ),
      ),
    );
    if (res != null && res.isNotEmpty) {
      await widget.ctx.reload();
      if (mounted) Navigator.of(context).pop();
    }
  }

  /// فارسی: ارسال درخواست خرید با ایمیل
  Future<void> _mailBuy(PlanDef p) async {
    final shop = widget.ctx.session.shop;
    await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => BuyPage(
          settings: SettingsScope.of(context),
          plan: p,
          months: _months,
          shopName: shop.name,
          phone: shop.phone,
        ),
      ),
    );
  }

  Future<void> _haveCode(String planKey) async {
    final ok = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => RenewPage(
          api: widget.ctx.api,
          plan: planKey,
          currentPlan: widget.ctx.session.shop.plan,
        ),
      ),
    );
    if (ok == true) {
      await widget.ctx.reload();
      if (mounted) Navigator.of(context).pop();
    }
  }

  Widget _freeHeader(T6 t, String lang) {
    final dl = widget.ctx.session.subscription.daysLeft;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          FreeWarning(lang: lang),
          if (dl != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                freeTx(lang, 'days_left', {'n': fmtNum(dl, lang)}),
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(freeTx(lang, 'upgrade'),
                style: TextStyle(color: muted(context))),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = SettingsScope.of(context).lang;
    final t = T6(lang);
    final cur = widget.ctx.session.shop.plan;
    final isFreeShop = cur == 'free';
    final List<PlanDef> list =
        isFreeShop ? <PlanDef>[kFreePlan, ...kPlans] : kPlans;
    return GlassScaffold(
      title: t.t('pl_title'),
      maxWidth: 640,
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 40),
        children: [
          if (isFreeShop)
            _freeHeader(t, lang)
          else
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(t.t('pl_desc'),
                  style: TextStyle(color: muted(context))),
            ),
          for (final p in list) _card(p, t, lang, p.key == cur),
        ],
      ),
    );
  }

  Widget _card(PlanDef p, T6 t, String lang, bool current) {
    final sel = _sel == p.key && !p.isFree;
    final nArgs = <String, Object?>{'n': p.maxBarbers, 's': p.maxShifts};
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Glass(
        onTap: () {
          if (!p.isFree) setState(() => _sel = p.key);
        },
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                GradientIcon(_icon(p.key), size: 44),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_planTitle(p, t, lang),
                          style: const TextStyle(
                              fontSize: 17, fontWeight: FontWeight.w800)),
                      const SizedBox(height: 2),
                      Text(_priceLine(p, t, lang),
                          style: TextStyle(
                              color: muted(context), fontSize: 13)),
                    ],
                  ),
                ),
                if (current) Pill(t.t('pl_current'), color: AppColors.green),
                if (sel && !current)
                  Icon(Icons.check_circle_rounded,
                      color: lk(context).primary),
              ],
            ),
            const SizedBox(height: 12),
            for (final f in p.features)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(Icons.check_rounded,
                        size: 18, color: AppColors.green),
                    const SizedBox(width: 8),
                    Expanded(child: Text(_featureText(p, f, t, lang, nArgs))),
                  ],
                ),
              ),
            if (p.isFree) ...[
              const SizedBox(height: 6),
              FreeWarning(lang: lang),
            ],
            if (sel) ...[
              const Divider(height: 24),
              _panel(p, t, lang),
            ],
          ],
        ),
      ),
    );
  }

  Widget _panel(PlanDef p, T6 t, String lang) {
    final pt = PayT(lang);
    final usdt = _usdtMode(p, lang);
    final paid = p.autoPay || p.monthly > 0;
    final unit = usdt ? 'USDT' : t.t('pl_toman');
    final total = _total(p, usdt);
    final base = usdt ? p.usdtMonthly : p.monthly;
    final full = base * _months;
    final saved = full - total;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (paid)
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final m in kMonthOptions)
                ChoiceChip(
                  label: Text(
                    (kDiscountPercent[m] ?? 0) > 0
                        ? '${t.t('pl_months', {'n': m})} · ${t.t('pl_off', {'n': kDiscountPercent[m]})}'
                        : t.t('pl_months', {'n': m}),
                  ),
                  selected: _months == m,
                  onSelected: (_) => setState(() => _months = m),
                ),
            ],
          ),
        if (paid) ...[
          const SizedBox(height: 14),
          Row(
            children: [
              Text('${t.t('pl_total')}: ',
                  style: TextStyle(color: muted(context))),
              Text('${_amount(total, usdt, lang)} $unit',
                  style: const TextStyle(
                      fontSize: 17, fontWeight: FontWeight.w800)),
            ],
          ),
          if (saved > 0.001)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                t.t('pl_save',
                    {'p': _amount(saved, usdt, lang), 'c': unit}),
                style: const TextStyle(color: AppColors.green),
              ),
            ),
          const SizedBox(height: 14),
          if (usdt)
            GradientButton(
              icon: Icons.currency_bitcoin_rounded,
              label: pt.t('buy_usdt'),
              onPressed: () {
                _buy(p);
              },
            )
          else
            GradientButton(
              icon: Icons.mail_rounded,
              label: pt.t('mail_btn'),
              onPressed: () {
                _mailBuy(p);
              },
            ),
          const SizedBox(height: 10),
        ],
        GradientButton(
          outlined: true,
          icon: Icons.vpn_key_rounded,
          label: t.t('pl_have_code'),
          onPressed: () {
            _haveCode(p.key);
          },
        ),
      ],
    );
  }
}
