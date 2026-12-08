import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// آدرس Worker (بعداً با دامنه خودت عوض می‌شود)
const String kGateUrl = 'https://esmairo-time.senfib-1373.workers.dev';

class GateException implements Exception {
  final String code;
  GateException(this.code);
  @override
  String toString() => code;
}

class GateInfo {
  final String code; // کد خام ۲۰ حرفی
  final String kind; // owner | pub
  final String name;
  final String plan;
  const GateInfo({
    required this.code,
    required this.kind,
    required this.name,
    required this.plan,
  });
  bool get isOwner => kind == 'owner';
}

class Gate {
  static const _kCode = 'gate_code';
  static const _kKind = 'gate_kind';
  static const _kName = 'gate_name';
  static const _kPlan = 'gate_plan';

  /// آدرسی که برنامه به‌جای آدرس Exec صدا می‌زند
  static String get execUrl => '$kGateUrl/x';

  static String norm(String s) =>
      s.toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');

  static Map<String, String> headers(String code, String device) =>
      {'x-c': code, 'x-d': device};

  static Future<GateInfo?> saved() async {
    final sp = await SharedPreferences.getInstance();
    final c = sp.getString(_kCode);
    if (c == null || c.isEmpty) return null;
    return GateInfo(
      code: c,
      kind: sp.getString(_kKind) ?? 'owner',
      name: sp.getString(_kName) ?? '',
      plan: sp.getString(_kPlan) ?? '',
    );
  }

  static Future<void> clear() async {
    final sp = await SharedPreferences.getInstance();
    for (final k in [_kCode, _kKind, _kName, _kPlan]) {
      await sp.remove(k);
    }
  }

  /// فعال‌سازی با کد. اگر روی دستگاه دیگری فعال باشد OTHER_DEVICE می‌دهد؛
  /// با force=true قفل به این دستگاه منتقل می‌شود.
  static Future<GateInfo> activate(String raw, String device,
      {bool force = false}) async {
    final code = norm(raw);
    if (code.length != 20) throw GateException('BAD_CODE');
    final j = await _post('/a', {
      'code': code,
      'device': device,
      if (force) 'force': true,
    });
    final info = GateInfo(
      code: code,
      kind: '${j['kind'] ?? 'owner'}',
      name: '${j['name'] ?? ''}',
      plan: '${j['plan'] ?? ''}',
    );
    final sp = await SharedPreferences.getInstance();
    await sp.setString(_kCode, info.code);
    await sp.setString(_kKind, info.kind);
    await sp.setString(_kName, info.name);
    await sp.setString(_kPlan, info.plan);
    return info;
  }

  /// کد پرسنل (فقط مدیر): از Worker گرفته می‌شود
  static Future<String> pubCode(String code, String device) async {
    final j = await _post('/p', {'code': code, 'device': device});
    return '${j['code'] ?? ''}';
  }

  static Future<Map<String, dynamic>> _post(
      String path, Map<String, dynamic> body) async {
    http.Response r;
    try {
      r = await http
          .post(Uri.parse('$kGateUrl$path'),
              headers: {'Content-Type': 'application/json'},
              body: jsonEncode(body))
          .timeout(const Duration(seconds: 20));
    } catch (_) {
      throw GateException('NETWORK');
    }
    Map<String, dynamic> j;
    try {
      j = jsonDecode(utf8.decode(r.bodyBytes)) as Map<String, dynamic>;
    } catch (_) {
      throw GateException('BAD_RESPONSE');
    }
    if (j['ok'] != true) {
      throw GateException(
          '${j['error'] ?? j['code'] ?? j['message'] ?? 'ERROR'}');
    }
    return j;
  }
}

const _gt = <String, Map<String, String>>{
  'title': {
    'fa': 'کد فعال‌سازی',
    'en': 'Activation code',
    'ar': 'رمز التفعيل',
  },
  'hint': {
    'fa': 'کدی که از ما گرفته‌ای را بچسبان. کد نمایش داده نمی‌شود.',
    'en': 'Paste the code we gave you. It is never shown on screen.',
    'ar': 'الصق الرمز الذي حصلت عليه. لا يظهر الرمز على الشاشة.',
  },
  'box': {'fa': 'کد', 'en': 'Code', 'ar': 'الرمز'},
  'paste': {'fa': 'چسباندن کد', 'en': 'Paste code', 'ar': 'لصق الرمز'},
  'go': {'fa': 'فعال‌سازی', 'en': 'Activate', 'ar': 'تفعيل'},
  'BAD_CODE': {
    'fa': 'کد درست نیست.',
    'en': 'Invalid code.',
    'ar': 'الرمز غير صحيح.',
  },
  'DISABLED': {
    'fa': 'این کد غیرفعال شده است. با پشتیبانی تماس بگیر.',
    'en': 'This code is disabled. Contact support.',
    'ar': 'هذا الرمز معطل. تواصل مع الدعم.',
  },
  'SWITCH_LIMIT': {
    'fa': 'در ۲۴ ساعت گذشته بیش از حد مجاز دستگاه عوض شده. بعداً دوباره امتحان کن.',
    'en': 'Too many device switches in 24 hours. Try again later.',
    'ar': 'تم تغيير الجهاز أكثر من المسموح خلال 24 ساعة. حاول لاحقاً.',
  },
  'NETWORK': {
    'fa': 'اتصال به سرور برقرار نشد. اینترنت را بررسی کن.',
    'en': 'Could not reach the server. Check your internet.',
    'ar': 'تعذر الاتصال بالخادم. تحقق من الإنترنت.',
  },
  'ERROR': {
    'fa': 'خطا رخ داد. دوباره امتحان کن.',
    'en': 'Something went wrong. Try again.',
    'ar': 'حدث خطأ. حاول مرة أخرى.',
  },
  'warn_t': {
    'fa': 'فعال روی دستگاه دیگر',
    'en': 'Active on another device',
    'ar': 'مفعل على جهاز آخر',
  },
  'warn_b': {
    'fa':
        'این کد الان روی یک دستگاه دیگر فعال است. اگر ادامه بدهی، آن دستگاه از برنامه خارج می‌شود و فقط این دستگاه کار می‌کند. (حداکثر ۳ بار در ۲۴ ساعت)',
    'en':
        'This code is active on another device. If you continue, that device will be signed out and only this one will work. (Max 3 times per 24 hours)',
    'ar':
        'هذا الرمز مفعل على جهاز آخر. إذا تابعت سيتم إخراج ذلك الجهاز ويعمل هذا الجهاز فقط. (3 مرات كحد أقصى خلال 24 ساعة)',
  },
  'warn_go': {
    'fa': 'انتقال به این دستگاه',
    'en': 'Move to this device',
    'ar': 'النقل إلى هذا الجهاز',
  },
  'cancel': {'fa': 'انصراف', 'en': 'Cancel', 'ar': 'إلغاء'},
};

class GateCodePage extends StatefulWidget {
  final String deviceId;
  final String lang; // fa | en | ar
  const GateCodePage({super.key, required this.deviceId, required this.lang});

  @override
  State<GateCodePage> createState() => _GateCodePageState();
}

class _GateCodePageState extends State<GateCodePage> {
  final _c = TextEditingController();
  bool _busy = false;
  String? _err;
  int _lastLen = 0;

  String _t(String k) {
    final m = _gt[k];
    if (m == null) return k;
    return m[widget.lang] ?? m['en'] ?? k;
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  Future<void> _clearClip() async {
    try {
      await Clipboard.setData(const ClipboardData(text: ''));
    } catch (_) {}
  }

  Future<void> _paste() async {
    final d = await Clipboard.getData(Clipboard.kTextPlain);
    final v = Gate.norm(d?.text ?? '');
    if (v.isEmpty) return;
    setState(() {
      _c.text = v.length > 20 ? v.substring(0, 20) : v;
      _lastLen = _c.text.length;
      _err = null;
    });
    await _clearClip();
  }

  void _changed(String v) {
    // اگر یکدفعه چند حرف اضافه شد یعنی چسبانده شده؛ حافظه کلیپ‌بورد را پاک کن
    if (v.length - _lastLen > 2) _clearClip();
    _lastLen = v.length;
    setState(() => _err = null);
  }

  Future<void> _go({bool force = false}) async {
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      final info =
          await Gate.activate(_c.text, widget.deviceId, force: force);
      if (!mounted) return;
      Navigator.pop(context, info);
    } on GateException catch (e) {
      if (!mounted) return;
      if (e.code == 'OTHER_DEVICE') {
        setState(() => _busy = false);
        final yes = await showDialog<bool>(
          context: context,
          builder: (ctx) => Directionality(
            textDirection: _rtl ? TextDirection.rtl : TextDirection.ltr,
            child: AlertDialog(
              title: Text(_t('warn_t')),
              content: Text(_t('warn_b')),
              actions: [
                TextButton(
                    onPressed: () => Navigator.pop(ctx, false),
                    child: Text(_t('cancel'))),
                FilledButton(
                    onPressed: () => Navigator.pop(ctx, true),
                    child: Text(_t('warn_go'))),
              ],
            ),
          ),
        );
        if (yes == true) await _go(force: true);
        return;
      }
      setState(() {
        _busy = false;
        _err = _gt.containsKey(e.code) ? _t(e.code) : _t('ERROR');
      });
    }
  }

  bool get _rtl => widget.lang == 'fa' || widget.lang == 'ar';

  @override
  Widget build(BuildContext context) {
    final n = Gate.norm(_c.text).length;
    return Directionality(
      textDirection: _rtl ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        appBar: AppBar(title: Text(_t('title'))),
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              const SizedBox(height: 12),
              const Icon(Icons.vpn_key_rounded, size: 56),
              const SizedBox(height: 16),
              Text(_t('hint'), textAlign: TextAlign.center),
              const SizedBox(height: 20),
              TextField(
                controller: _c,
                obscureText: true,
                enableSuggestions: false,
                autocorrect: false,
                textCapitalization: TextCapitalization.characters,
                textDirection: TextDirection.ltr,
                inputFormatters: [
                  FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9\-\s]')),
                  LengthLimitingTextInputFormatter(30),
                ],
                onChanged: _changed,
                decoration: InputDecoration(
                  labelText: _t('box'),
                  border: const OutlineInputBorder(),
                  counterText: '$n / 20',
                  errorText: _err,
                  errorMaxLines: 3,
                ),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: _busy ? null : _paste,
                icon: const Icon(Icons.paste_rounded),
                label: Text(_t('paste')),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: (_busy || n != 20) ? null : () => _go(),
                child: _busy
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2))
                    : Text(_t('go')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
