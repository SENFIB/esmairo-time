import 'dart:async';
import 'package:barber_core/barber_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../app/currency.dart';
import '../../app/plans_config.dart';
import '../../app/settings.dart';
import '../../app/strings_buy.dart';
import '../../app/strings_pay.dart';
import '../../app/strings_s6.dart';
import '../../app/theme.dart';
import '../../app/widgets.dart';
import 'gate.dart';
import 'pay_api.dart';
import 'shop_api.dart';

String _x(String lang, String fa, String en, String ar) =>
    lang == 'fa' ? fa : (lang == 'ar' ? ar : en);

/// پرداخت تتر. بعد از تأیید، کد فعال‌سازی همان لحظه نمایش داده می‌شود.
/// نتیجه: با pop یک String برمی‌گرداند (کد فعال‌سازی، یا 'renewed' برای تمدید).
class PayPage extends StatefulWidget {
  const PayPage({
    super.key,
    this.ctx,
    this.settings,
    required this.plan,
    required this.months,
    this.method = 'usdt',
    this.shopName = '',
    this.phone = '',
    this.email = '',
    this.renew = false,
  }) : assert(ctx != null || settings != null);

  final ShopCtx? ctx;
  final AppSettings? settings;
  final PlanDef plan;
  final int months;
  final String method;
  final String shopName;
  final String phone;
  final String email;

  /// true = تمدید کسب‌وکار فعلی (کد صاحب کسب‌وکار باید روی دستگاه فعال باشد)
  final bool renew;

  @override
  State<PayPage> createState() => _PayPageState();
}

class _PayPageState extends State<PayPage> {
  final _tx = TextEditingController();
  late final PayApi _api = PayApi(_st);

  PayOrder? _order;
  PayResult? _paid;
  String? _fatal;
  bool _loading = true;
  bool _busy = false;
  bool _polling = false;
  bool _rejected = false;
  String _reviewId = '';
  Timer? _timer;
  Timer? _poll;
  DateTime _deadline = DateTime.now();
  int _left = 0;

  AppSettings get _st => widget.ctx?.api.settings ?? widget.settings!;
  String get _lang => _st.lang;
  bool get _isRenew => widget.renew || widget.ctx != null;
  String get _shopName => widget.ctx?.session.shop.name ?? widget.shopName;
  String get _phoneVal => widget.ctx?.session.shop.phone ?? widget.phone;

  @override
  void initState() {
    super.initState();
    _create();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _poll?.cancel();
    _tx.dispose();
    super.dispose();
  }

  void _startTimer(int secs) {
    _timer?.cancel();
    _deadline = DateTime.now().add(Duration(seconds: secs));
    _left = secs;
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final l = _deadline.difference(DateTime.now()).inSeconds;
      setState(() => _left = l < 0 ? 0 : l);
    });
  }

  /// بررسی خودکار وضعیت هر ۴۵ ثانیه
  void _startPoll() {
    _poll?.cancel();
    _poll = Timer.periodic(const Duration(seconds: 45), (_) {
      if (mounted) _status(silent: true);
    });
  }

  String _clock(int s) {
    final h = s ~/ 3600;
    final m = ((s % 3600) ~/ 60).toString().padLeft(2, '0');
    final sec = (s % 60).toString().padLeft(2, '0');
    return h > 0 ? '$h:$m:$sec' : '$m:$sec';
  }

  void _copy(String v) {
    Clipboard.setData(ClipboardData(text: v));
    toast(context, PayT(_lang).t('copied'));
  }

  Future<void> _create() async {
    try {
      final o = await _api.create(
        widget.plan.key,
        widget.months,
        lang: _lang,
        email: widget.email.trim(),
        phone: _phoneVal,
        shopName: _shopName,
        renew: _isRenew,
      );
      if (!mounted) return;
      _order = o;
      _fatal = null;
      _startTimer(o.secondsLeft);
    } on ApiException catch (e) {
      _fatal = e.code;
    } catch (_) {
      _fatal = 'NETWORK';
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _newOrder() {
    _poll?.cancel();
    setState(() {
      _fatal = null;
      _order = null;
      _reviewId = '';
      _rejected = false;
      _tx.clear();
      _loading = true;
    });
    _create();
  }

  Future<void> _submit() async {
    final o = _order;
    if (_busy || o == null) return;
    final t = PayT(_lang);
    final txid = _tx.text.trim();
    if (txid.isEmpty) {
      toast(context, t.t('need_txid'));
      return;
    }
    setState(() => _busy = true);
    PayResult? res;
    try {
      res = await _api.submit(widget.plan.key, o.payId, txid);
    } on ApiException catch (e) {
      if (e.code == 'PAY_AMOUNT_MISMATCH' && mounted) {
        setState(() => _reviewId = o.payId);
        _startPoll();
      }
      if (mounted) toast(context, t.error(e));
    } catch (_) {
      if (mounted) toast(context, t.t('err_NETWORK'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (res != null && mounted) {
      _handle(res, t);
      if (!res.isPaid && res.status == 'pending') _startPoll();
    }
  }

  Future<void> _status({bool silent = false}) async {
    final o = _order;
    if (o == null || _paid != null) return;
    if (silent) {
      if (_busy || _polling) return;
      _polling = true;
    } else {
      if (_busy) return;
      setState(() => _busy = true);
    }
    final t = PayT(_lang);
    PayResult? res;
    try {
      res = await _api.status(widget.plan.key, o.payId);
    } on ApiException catch (e) {
      if (!silent && mounted) toast(context, t.error(e));
    } catch (_) {
      if (!silent && mounted) toast(context, t.t('err_NETWORK'));
    } finally {
      _polling = false;
      if (!silent && mounted) setState(() => _busy = false);
    }
    if (res != null && mounted) _handle(res, t, silent: silent);
  }

  void _handle(PayResult r, PayT t, {bool silent = false}) {
    if (r.isPaid) {
      _poll?.cancel();
      _timer?.cancel();
      if (!_isRenew && r.licenseKey.isNotEmpty) {
        Clipboard.setData(ClipboardData(text: r.licenseKey));
      }
      setState(() => _paid = r);
    } else if (r.status == 'rejected') {
      _poll?.cancel();
      setState(() => _rejected = true);
    } else if (r.status == 'review') {
      setState(() => _reviewId = r.payId);
    } else if (!silent) {
      toast(context, t.t('still_pending'));
    }
  }

  /// فعال‌سازی دستگاه با کدی که تازه گرفته شده
  Future<void> _activate() async {
    final st = _st;
    final lang = _lang;
    final info = await Navigator.of(context).push<GateInfo>(MaterialPageRoute(
      builder: (_) => GateCodePage(deviceId: st.deviceId, lang: lang),
    ));
    if (info == null || !mounted) return;
    await st.setGate(info);
    if (!mounted) return;
    toast(
        context,
        _x(lang, 'کد فعال شد.', 'Code activated.', 'تم تفعيل الرمز.'));
    Navigator.of(context).pop(_paid?.licenseKey ?? '');
  }

  Widget _card(List<Widget> children) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Glass(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: children,
          ),
        ),
      );

  Widget _copyRow(String label, String value,
      {bool big = false, String? copyValue}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: TextStyle(color: muted(context), fontSize: 12.5)),
        const SizedBox(height: 4),
        Row(
          children: [
            Expanded(
              child: Directionality(
                textDirection: TextDirection.ltr,
                child: SelectableText(
                  value,
                  style: TextStyle(
                      fontSize: big ? 26 : 14, fontWeight: FontWeight.w800),
                ),
              ),
            ),
            IconButton(
              icon: const Icon(Icons.copy_rounded),
              onPressed: () => _copy(copyValue ?? value),
            ),
          ],
        ),
      ],
    );
  }

  String _fatalText(PayT t, BuyT b) {
    final c = _fatal ?? '';
    if (c == 'NOT_OWNER') {
      return _x(
          _lang,
          'برای تمدید باید با کد صاحب کسب‌وکار وارد شده باشید.',
          'To renew, you must be signed in with the owner code.',
          'للتجديد يجب تسجيل الدخول برمز المالك.');
    }
    return b.has('err_$c') ? b.t('err_$c') : t.errorCode(c);
  }

  @override
  Widget build(BuildContext context) {
    final lang = SettingsScope.of(context).lang;
    final t = PayT(lang);
    final b = BuyT(lang);
    final t6 = T6(lang);
    final o = _order;
    return GlassScaffold(
      title: t.t('title_usdt'),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 40),
        children: [
          if (_loading)
            const Padding(
              padding: EdgeInsets.all(48),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_fatal != null)
            _card([
              Text(_fatalText(t, b), style: const TextStyle(height: 1.6)),
              const SizedBox(height: 14),
              GradientButton(
                label: t.t('retry'),
                icon: Icons.refresh_rounded,
                onPressed: _newOrder,
              ),
            ])
          else if (_paid != null)
            ..._paidWidgets(t, lang)
          else if (_rejected)
            _card([
              Text(t.t('card_rejected', {'id': o?.payId ?? ''}),
                  style: const TextStyle(height: 1.6)),
              const SizedBox(height: 14),
              GradientButton(
                label: t.t('new_order'),
                icon: Icons.refresh_rounded,
                onPressed: _newOrder,
              ),
            ])
          else if (o != null)
            ..._usdtWidgets(t, t6, o, lang),
        ],
      ),
    );
  }

  List<Widget> _paidWidgets(PayT t, String lang) {
    final r = _paid!;
    final key = r.licenseKey;
    return [
      _card([
        const Center(child: GradientIcon(Icons.check_circle_rounded, size: 56)),
        const SizedBox(height: 12),
        Center(
          child: Text(t.t('paid_ok'),
              style:
                  const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        ),
        const SizedBox(height: 12),
        if (_isRenew) ...[
          Text(
              _x(lang, 'اشتراک شما تمدید شد.', 'Your subscription is renewed.',
                  'تم تجديد اشتراكك.'),
              style: TextStyle(color: muted(context), height: 1.7)),
          const SizedBox(height: 14),
          GradientButton(
            label: _x(lang, 'تمام', 'Done', 'تم'),
            icon: Icons.check_rounded,
            onPressed: () => Navigator.of(context).pop('renewed'),
          ),
        ] else if (key.isNotEmpty) ...[
          _copyRow(
              _x(lang, 'کد فعال‌سازی شما', 'Your activation code',
                  'رمز التفعيل الخاص بك'),
              key),
          const SizedBox(height: 8),
          Text(
              _x(
                  lang,
                  'کد کپی شد. آن را جایی نگه دارید و با دکمهٔ زیر فعال کنید.',
                  'The code was copied. Keep it safe and activate it with the button below.',
                  'تم نسخ الرمز. احتفظ به وفعّله بالزر أدناه.'),
              style: TextStyle(
                  color: muted(context), fontSize: 12.5, height: 1.6)),
          const SizedBox(height: 14),
          GradientButton(
            label: _x(lang, 'فعال‌سازی با همین کد', 'Activate with this code',
                'التفعيل بهذا الرمز'),
            icon: Icons.vpn_key_rounded,
            onPressed: _activate,
          ),
          const SizedBox(height: 8),
          GradientButton(
            outlined: true,
            label: _x(lang, 'بعداً', 'Later', 'لاحقاً'),
            icon: Icons.check_rounded,
            onPressed: () => Navigator.of(context).pop(key),
          ),
        ] else ...[
          Text(
              _x(
                  lang,
                  'پرداخت تأیید شد. اگر کد نمایش داده نشد با پشتیبانی تماس بگیرید.',
                  'Payment confirmed. If no code is shown, contact support.',
                  'تم تأكيد الدفع. إذا لم يظهر الرمز تواصل مع الدعم.'),
              style: TextStyle(color: muted(context), height: 1.7)),
          const SizedBox(height: 8),
          Text('${t.t('order_id')}: ${r.payId}',
              style: TextStyle(color: muted(context), fontSize: 12)),
          const SizedBox(height: 14),
          GradientButton(
            label: _x(lang, 'تمام', 'Done', 'تم'),
            icon: Icons.check_rounded,
            onPressed: () => Navigator.of(context).pop(),
          ),
        ],
      ]),
    ];
  }

  Widget _timeLine(PayT t, String lang) {
    final expired = _left <= 0;
    return Text(
      expired
          ? t.t('expired_note')
          : t.t('time_left', {'m': lDigits(_clock(_left), lang)}),
      style: TextStyle(
          color: expired ? Colors.orangeAccent : muted(context), height: 1.5),
    );
  }

  List<Widget> _usdtWidgets(PayT t, T6 t6, PayOrder o, String lang) {
    final expired = _left <= 0;
    return [
      if (_reviewId.isNotEmpty)
        _card([
          Text(t.t('review', {'id': _reviewId}),
              style: const TextStyle(height: 1.6)),
        ]),
      _card([
        Text(
          '${t6.t('pl_name_${widget.plan.key}')} · ${t6.t('pl_months', {'n': widget.months})}',
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 4),
        Text(t.t('send_exact'), style: TextStyle(color: muted(context))),
        const SizedBox(height: 14),
        _copyRow(t.t('amount'), lDigits(o.amountText, _lang),
            big: true, copyValue: o.amountText),
        const Divider(height: 24),
        _copyRow(t.t('address'), o.address),
        const SizedBox(height: 12),
        Row(
          children: [
            Text('${t.t('network')}: ',
                style: TextStyle(color: muted(context))),
            Pill(t.t('net_name'), color: AppColors.green),
          ],
        ),
        const SizedBox(height: 12),
        _timeLine(t, lang),
        const SizedBox(height: 10),
        Text('• ${t.t('warn_net')}',
            style: const TextStyle(
                color: Colors.orangeAccent, fontSize: 13, height: 1.6)),
        const SizedBox(height: 4),
        Text('• ${t.t('warn_amount')}',
            style: TextStyle(color: muted(context), fontSize: 13, height: 1.6)),
        const SizedBox(height: 10),
        Text('${t.t('order_id')}: ${o.payId}',
            style: TextStyle(color: muted(context), fontSize: 12)),
      ]),
      _card([
        GlassField(
          controller: _tx,
          label: t.t('txid_label'),
          icon: Icons.tag_rounded,
          ltr: true,
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: 6),
        Text(t.t('txid_hint'),
            style:
                TextStyle(color: muted(context), fontSize: 12.5, height: 1.5)),
        const SizedBox(height: 14),
        GradientButton(
          label: t.t('check_btn'),
          icon: Icons.verified_rounded,
          loading: _busy,
          onPressed: _submit,
        ),
        const SizedBox(height: 6),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            TextButton(
              onPressed: _busy ? null : _status,
              child: Text(t.t('status_btn')),
            ),
            if (expired)
              TextButton(
                onPressed: _busy ? null : _newOrder,
                child: Text(t.t('new_order')),
              ),
          ],
        ),
      ]),
    ];
  }
}
