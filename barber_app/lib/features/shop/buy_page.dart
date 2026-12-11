import 'package:barber_core/barber_core.dart';
import 'package:flutter/material.dart';

import '../../app/fmt.dart';
import '../../app/plans_config.dart';
import '../../app/settings.dart';
import '../../app/strings_buy.dart';
import '../../app/strings_pay.dart';
import '../../app/strings_s6.dart';
import '../../app/util.dart';
import '../../app/widgets.dart';
import 'pay_api.dart';
import 'pay_page.dart';

/// صفحه‌ی خرید پلن.
/// فارسی (یا پلنی که تتر ندارد): ارسال درخواست خرید با ایمیل.
/// بقیه‌ی زبان‌ها: تتر (کد فعال‌سازی همان لحظه).
/// اگر کد فعال‌سازی گرفته شود، با pop برمی‌گردد.
class BuyPage extends StatefulWidget {
  const BuyPage({
    super.key,
    required this.settings,
    required this.plan,
    this.shopName = '',
    this.phone = '',
    this.months = 1,
  });

  final AppSettings settings;
  final PlanDef plan;
  final String shopName;
  final String phone;
  final int months;

  @override
  State<BuyPage> createState() => _BuyPageState();
}

class _BuyPageState extends State<BuyPage> {
  late final TextEditingController _email = TextEditingController();
  late final TextEditingController _phone =
      TextEditingController(text: widget.phone);
  late final TextEditingController _shop =
      TextEditingController(text: widget.shopName);
  late int _months = widget.months;
  bool _busy = false;
  bool _sent = false;

  String get _lang => widget.settings.lang;
  bool get _mailMode => _lang == 'fa' || !widget.plan.autoPay;

  @override
  void initState() {
    super.initState();
    loadPlanInfo(widget.settings).then((_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _email.dispose();
    _phone.dispose();
    _shop.dispose();
    super.dispose();
  }

  String _price() {
    final p = widget.plan;
    if (!_mailMode) {
      return '${fmtUsdt(planTotalUsdt(p, _months), _lang)} USDT';
    }
    if (_lang == 'fa' && p.monthly > 0) {
      return '${fmtNum(planTotal(p, _months).round(), _lang)} تومان';
    }
    return '';
  }

  /// قیمت برای متن ایمیل (فقط فارسی)
  String _priceFa() {
    final p = widget.plan;
    if (_lang != 'fa' || p.monthly <= 0) return '';
    return '${fmtNum(planTotal(p, _months).round(), 'fa')} تومان';
  }

  bool _emailOk(String v) =>
      RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v.trim());

  String? _check(BuyT b) {
    if (!_emailOk(_email.text)) return b.t('need_email');
    if (_shop.text.trim().isEmpty) return b.t('need_shop');
    final d = normalizeDigits(_phone.text).replaceAll(RegExp(r'[^0-9]'), '');
    if (d.length < 8) return b.t('need_phone');
    return null;
  }

  Future<void> _send() async {
    if (_busy) return;
    final b = BuyT(_lang);
    final err = _check(b);
    if (err != null) {
      toast(context, err);
      return;
    }
    setState(() => _busy = true);
    try {
      await PayApi(widget.settings).mail(
        plan: widget.plan.key,
        months: _months,
        email: _email.text.trim(),
        phone: _phone.text.trim(),
        shopName: _shop.text.trim(),
        lang: _lang,
      );
      if (mounted) setState(() => _sent = true);
    } on ApiException catch (e) {
      final m = b.error(e);
      if (mounted) toast(context, m.isNotEmpty ? m : PayT(_lang).error(e));
    } catch (_) {
      if (mounted) toast(context, PayT(_lang).t('err_NETWORK'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pay() async {
    final b = BuyT(_lang);
    final err = _check(b);
    if (err != null) {
      toast(context, err);
      return;
    }
    final code = await Navigator.of(context).push<String>(MaterialPageRoute(
      builder: (_) => PayPage(
        settings: widget.settings,
        plan: widget.plan,
        months: _months,
        method: 'usdt',
        shopName: _shop.text.trim(),
        phone: _phone.text.trim(),
        email: _email.text.trim(),
      ),
    ));
    if (!mounted) return;
    if (code != null && code.isNotEmpty) {
      Navigator.of(context).pop(code);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = SettingsScope.of(context).lang;
    final b = BuyT(lang);
    final t6 = T6(lang);
    final price = _price();

    if (_sent) {
      return GlassScaffold(
        title: b.t('title'),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 40),
          children: [
            Glass(
              padding: const EdgeInsets.all(20),
              child: Column(
                children: [
                  const GradientIcon(Icons.mark_email_read_rounded, size: 60),
                  const SizedBox(height: 14),
                  Text(b.t('mail_sent', {'e': _email.text.trim()}),
                      style: const TextStyle(height: 1.7)),
                  const SizedBox(height: 16),
                  GradientButton(
                    label: b.t('done'),
                    icon: Icons.check_rounded,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
            ),
          ],
        ),
      );
    }

    return GlassScaffold(
      title: b.t('title'),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 40),
        children: [
          Glass(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                    planNameOverride(widget.plan.key, lang) ??
                        t6.t('pl_name_${widget.plan.key}'),
                    style: const TextStyle(
                        fontSize: 18, fontWeight: FontWeight.w800)),
                const SizedBox(height: 12),
                Text(b.t('period'),
                    style: TextStyle(color: muted(context), fontSize: 12.5)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final m in kMonthOptions)
                      ChoiceChip(
                        label: Text(
                          (kDiscountPercent[m] ?? 0) > 0 && price.isNotEmpty
                              ? '${t6.t('pl_months', {'n': m})} · ${t6.t('pl_off', {'n': kDiscountPercent[m]})}'
                              : t6.t('pl_months', {'n': m}),
                        ),
                        selected: _months == m,
                        onSelected: (_) => setState(() => _months = m),
                      ),
                  ],
                ),
                if (price.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  Text('${b.t('total')}: $price',
                      style: const TextStyle(
                          fontSize: 17, fontWeight: FontWeight.w800)),
                ],
              ],
            ),
          ),
          const SizedBox(height: 14),
          Glass(
            padding: const EdgeInsets.all(18),
            child: Column(
              children: [
                GlassField(
                  controller: _shop,
                  label: b.t('f_shop'),
                  icon: Icons.storefront_rounded,
                ),
                const SizedBox(height: 12),
                GlassField(
                  controller: _phone,
                  label: b.t('f_phone'),
                  icon: Icons.phone_rounded,
                  keyboard: TextInputType.phone,
                  ltr: true,
                ),
                const SizedBox(height: 12),
                GlassField(
                  controller: _email,
                  label: b.t('f_email'),
                  icon: Icons.mail_outline_rounded,
                  keyboard: TextInputType.emailAddress,
                  ltr: true,
                ),
                const SizedBox(height: 8),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(b.t('email_hint'),
                      style: TextStyle(
                          color: muted(context), fontSize: 12.5, height: 1.5)),
                ),
              ],
            ),
          ),
          if (_mailMode) ...[
            const SizedBox(height: 14),
            Glass(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(b.t('ready_title'),
                      style: const TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  SelectableText(
                    BuyT.mailText(
                      planKey: widget.plan.key,
                      months: _months,
                      shopName: _shop.text.trim(),
                      phone: _phone.text.trim(),
                      email: _email.text.trim(),
                      price: _priceFa(),
                    ),
                    style: TextStyle(color: muted(context), height: 1.7),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 18),
          GradientButton(
            label: _mailMode ? b.t('send_btn') : b.t('go_pay'),
            icon: _mailMode
                ? Icons.send_rounded
                : Icons.currency_bitcoin_rounded,
            loading: _busy,
            onPressed: _mailMode ? _send : _pay,
          ),
        ],
      ),
    );
  }
}
