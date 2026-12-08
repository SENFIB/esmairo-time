import 'package:barber_core/barber_core.dart';
import '../../app/config.dart';
import '../../app/settings.dart';
import 'gate.dart';

num? _num(dynamic v) {
  if (v is num) return v;
  if (v == null) return null;
  return num.tryParse('$v'.trim());
}

String _pStr(dynamic v) => v == null ? '' : '$v'.trim();

int? _pInt(dynamic v) {
  final n = _num(v);
  return n?.toInt();
}

/// ثانیه‌ی باقی‌مانده تا پایان مهلت سفارش
int _secondsLeft(Map<String, dynamic> j) {
  final s = _pInt(j['seconds_left']);
  if (s != null) return s < 0 ? 0 : s;
  final e = j['expires_at'];
  DateTime? d;
  final n = _num(e);
  if (n != null) {
    final v = n.toInt();
    d = DateTime.fromMillisecondsSinceEpoch(v > 100000000000 ? v : v * 1000);
  } else if (e != null) {
    d = DateTime.tryParse('$e');
  }
  if (d != null) {
    final l = d.difference(DateTime.now()).inSeconds;
    return l < 0 ? 0 : l;
  }
  return 10800;
}

class PayOrder {
  const PayOrder({
    required this.payId,
    required this.plan,
    required this.months,
    required this.amountValue,
    required this.amountText,
    required this.address,
    required this.network,
    required this.secondsLeft,
  });

  final String payId;
  final String plan;
  final int months;
  final num amountValue;
  final String amountText;
  final String address;
  final String network;
  final int secondsLeft;

  factory PayOrder.fromJson(Map<String, dynamic> j) {
    final amount = _num(j['amount']) ?? 0;
    var text = _pStr(j['amount_text']);
    if (text.isEmpty && amount > 0) text = amount.toStringAsFixed(3);
    return PayOrder(
      payId: _pStr(j['pay_id']),
      plan: _pStr(j['plan']),
      months: _pInt(j['months']) ?? 1,
      amountValue: amount,
      amountText: text,
      address: _pStr(j['address']),
      network: _pStr(j['network']),
      secondsLeft: _secondsLeft(j),
    );
  }
}

class PayResult {
  const PayResult({
    required this.payId,
    required this.status,
    required this.licenseKey,
  });

  final String payId;
  final String status; // pending | review | paid | rejected
  final String licenseKey;

  /// پرداخت تأیید شده؛ کد فعال‌سازی همان لحظه در licenseKey است
  bool get isPaid => status == 'paid';

  factory PayResult.fromJson(Map<String, dynamic> j) => PayResult(
        payId: _pStr(j['pay_id']),
        status: _pStr(j['status']),
        licenseKey: _pStr(j['license_key']),
      );
}

/// پرداخت تتر (روی Worker) و درخواست خرید با ایمیل (روی سرور اصلی).
class PayApi {
  PayApi(this.st);
  final AppSettings st;

  String urlForPlan(String plan) => kDefaultApiUrl;

  String get _payUrl => '${Uri.parse(kGateUrl).origin}/pay';

  Future<Map<String, dynamic>> _call(
    String action,
    Map<String, dynamic> p, {
    bool renew = false,
  }) async {
    final h = <String, String>{};
    if (renew) {
      if (!st.gateIsOwner) {
        throw ApiException('NOT_OWNER', 'owner code required');
      }
      h['x-c'] = st.gateLicense;
      h['x-d'] = st.deviceId;
    }
    final dynamic d = await ApiClient(_payUrl, headers: h)
        .call(action, {...p, 'device_id': st.deviceId});
    return d is Map ? Map<String, dynamic>.from(d) : <String, dynamic>{};
  }

  Future<PayOrder> create(
    String plan,
    int months, {
    String? lang,
    String email = '',
    String phone = '',
    String shopName = '',
    bool renew = false,
  }) async {
    final j = await _call(
      'pay_create',
      {
        'plan': plan,
        'months': months,
        'method': 'usdt',
        'lang': lang ?? st.lang,
        'email': email,
        'contact': email,
        'phone': phone,
        'shop_name': shopName,
      },
      renew: renew,
    );
    return PayOrder.fromJson(j);
  }

  /// ثبت TXID
  Future<PayResult> submit(String plan, String payId, String txid) async =>
      PayResult.fromJson(await _call(
          'pay_submit', {'pay_id': payId, 'txid': txid.trim()}));

  Future<PayResult> status(String plan, String payId) async =>
      PayResult.fromJson(await _call('pay_status', {'pay_id': payId}));

  /// درخواست خرید با ایمیل (فارسی) — روی سرور اصلی
  Future<void> mail({
    required String plan,
    required int months,
    required String email,
    required String phone,
    required String shopName,
    required String lang,
  }) async {
    await ApiClient(kDefaultApiUrl).call('pay_mail', {
      'plan': plan,
      'months': months,
      'email': email,
      'phone': phone,
      'shop_name': shopName,
      'lang': lang,
      'device_id': st.deviceId,
    });
  }
}
