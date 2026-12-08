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
import 'pay_api.dart';
import 'shop_api.dart';

/// پرداخت تتر. بعد از تأیید، کد فعال‌سازی با ایمیل ارسال می‌شود
/// و صفحه فقط پیام «در حال آماده‌سازی» را نشان می‌دهد.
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
  }) : assert(ctx != null || settings != null);
  final ShopCtx? ctx;
  final AppSettings? settings;
  final PlanDef plan;
  final int months;
  final String method;
  final String shopName;
  final String phone;
  final String email;

  @override
  State<PayPage> createState() => _PayPageState();
}

class _PayPageState extends State<PayPage> {
  final _tx = TextEditingController();
  final _emailC = TextEditingController();
  late final PayApi _api = PayApi(_st);
  PayOrder? _order;
  PayResult? _paid;
  String? _fatal;
  bool _loading = true;
  bool _busy = false;
  bool _polling = false;
  bool _rejected = false;
  bool _needEmail = false;
  String _email = '';
  String _reviewId = '';
  Timer? _timer;
  Timer? _poll;
  DateTime _deadline = DateTime.now();
  int _left = 0;

  AppSettings get _st => widget.ctx?.api.settings ?? widget.settings!;
  String get _lang => _st.lang;
  String get _shopName => widget.ctx?.session.shop.name ?? widget.shopName;
  String get _phoneVal => widget.ctx?.session.shop.phone ?? widget.phone;

  @override
  void initState() {
    super.initState();
    _email = widget.email.trim();
    if (_email.isEmpty) {
      _needEmail = true;
      _loading = false;
    } else {
      _create();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _poll?.cancel();
    _tx.dispose();
    _emailC.dispose();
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

  /// بررسی خودکار وضعیت هر ۴۵ ثانیه (بعد از ثبت مبلغ ناهمخوان)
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

  bool _emailOk(String v) =>
      RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v.trim());

  void _emailNext() {
    final b = BuyT(_lang);
    if (!_emailOk(_emailC.text)) {
      toast(context, b.t('need_email'));
      return;
    }
    setState(() {
      _email = _emailC.text.trim();
      _needEmail = false;
      _loading = true;
      _fatal = null;
    });
    _create();
  }

  Future<void> _create() async {
    try {
      final o = await _api.create(
        widget.plan.key,
        widget.months,
        lang: _lang,
        email: _email,
        phone: _phoneVal,
        shopName: _shopName,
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
    final backToEmail = _fatal == 'BAD_EMAIL';
    setState(() {
      _fatal = null;
      _order = null;
      _reviewId = '';
      _rejected = false;
      _tx.clear();
      if (backToEmail) {
        _needEmail = true;
        _loading = false;
      } else {
        _loading = true;
      }
    });
    if (!backToEmail) _create();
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
    if (res != null && mounted) _handle(res, t);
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

  Widget _copyRow(String label, String value, {bool big = false}) {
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
              onPressed: () => _copy(value),
            ),
          ],
        ),
      ],
    );
  }

  String _fatalText(PayT t, BuyT b) {
    final c = _fatal ?? '';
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
          else if (_needEmail)
            _card([
              GlassField(
                controller: _emailC,
                label: b.t('f_email'),
                icon: Icons.mail_outline_rounded,
                keyboard: TextInputType.emailAddress,
                ltr: true,
                onSubmitted: (_) => _emailNext(),
              ),
              const SizedBox(height: 8),
              Text(b.t('email_hint'),
                  style: TextStyle(
                      color: muted(context), fontSize: 12.5, height: 1.5)),
              const SizedBox(height: 14),
              GradientButton(
                label: b.t('cont'),
                icon: Icons.arrow_forward_rounded,
                onPressed: _emailNext,
              ),
            ])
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
            _card([
              const Center(
                  child: GradientIcon(Icons.check_circle_rounded, size: 56)),
              const SizedBox(height: 12),
              Center(
                child: Text(t.t('paid_ok'),
                    style: const TextStyle(
                        fontSize: 18, fontWeight: FontWeight.w800)),
              ),
              const SizedBox(height: 12),
              Text(
                b.t('paid_wait', {
                  'e': _email,
                  'h': kBuyWaitHours,
                  'id': _paid!.payId,
                }),
                style: TextStyle(color: muted(context), height: 1.7),
              ),
              const SizedBox(height: 14),
              GradientButton(
                label: b.t('done'),
                icon: Icons.check_rounded,
                onPressed: () => Navigator.of(context).pop(),
              ),
            ])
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
        _copyRow(t.t('amount'), o.amountText, big: true),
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
