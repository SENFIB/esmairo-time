import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';
import '../../app/brand_config.dart';
import '../../app/config.dart';
import '../../app/widgets.dart';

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
  final String license; // فقط برای مدیر
  const GateInfo({
    required this.code,
    required this.kind,
    required this.name,
    required this.plan,
    this.license = '',
  });
  bool get isOwner => kind == 'owner';
}

class Gate {
  /// آدرسی که برنامه به‌جای آدرس Exec صدا می‌زند
  static String get execUrl => '$kGateUrl/x';

  static String norm(String s) =>
      s.toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');

  /// فعال‌سازی با کد. ذخیره‌سازی با AppSettings.setGate انجام می‌شود.
  /// اگر روی دستگاه دیگری فعال باشد OTHER_DEVICE می‌دهد؛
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
    return GateInfo(
      code: code,
      kind: '${j['kind'] ?? 'owner'}',
      name: '${j['name'] ?? ''}',
      plan: '${j['plan'] ?? ''}',
      license: '${j['license'] ?? ''}',
    );
  }

  /// کد پرسنل (فقط مدیر)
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

/// خطاهایی که یعنی این کد دیگر روی این دستگاه معتبر نیست
const Set<String> _kGateLost = {'KICKED', 'BAD_CODE', 'DISABLED'};
bool gateLost(String code) => _kGateLost.contains(code);

const _gt = <String, Map<String, String>>{
  'title': {
    'fa': 'کد فعال‌سازی',
    'en': 'Activation code',
    'ar': 'رمز التفعيل',
  },
  'hint': {
    'fa': 'کدی که از ما گرفته‌ای را بچسبان. کد روی صفحه نمایش داده نمی‌شود.',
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
  'KICKED': {
    'fa':
        'این کد روی دستگاه دیگری فعال شد و از این دستگاه خارج شدی. برای ادامه دوباره کد را وارد کن.',
    'en':
        'This code was activated on another device and you were signed out. Enter the code again to continue.',
    'ar':
        'تم تفعيل الرمز على جهاز آخر وتم إخراجك. أدخل الرمز مرة أخرى للمتابعة.',
  },
  'NOT_ACTIVE': {
    'fa':
        'این کسب‌وکار هنوز روی هیچ دستگاهی فعال نشده. از صاحب کسب‌وکار بخواه برنامه را باز کند.',
    'en':
        'This business is not active on any device yet. Ask the owner to open the app.',
    'ar':
        'هذا النشاط غير مفعل على أي جهاز بعد. اطلب من المالك فتح التطبيق.',
  },
  'SWITCH_LIMIT': {
    'fa':
        'در ۲۴ ساعت گذشته بیش از حد مجاز دستگاه عوض شده. بعداً دوباره امتحان کن.',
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

/// متن خطای مربوط به کد؛ اگر خطا از این دسته نبود null
String? gateErrText(String lang, String code) {
  if (code != 'KICKED' &&
      code != 'NOT_ACTIVE' &&
      code != 'DISABLED' &&
      code != 'BAD_CODE') {
    return null;
  }
  final m = _gt[code];
  if (m == null) return null;
  return m[lang] ?? m['en'];
}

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
          builder: (ctx) => AlertDialog(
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
        );
        if (yes == true && mounted) await _go(force: true);
        return;
      }
      setState(() {
        _busy = false;
        _err = _gt.containsKey(e.code) ? _t(e.code) : _t('ERROR');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final n = Gate.norm(_c.text).length;
    return GlassScaffold(
      title: _t('title'),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          Glass(
            padding: const EdgeInsets.all(18),
            child: Column(
              children: [
                const Icon(Icons.vpn_key_rounded, size: 52),
                const SizedBox(height: 14),
                Text(_t('hint'), textAlign: TextAlign.center),
                const SizedBox(height: 18),
                TextField(
                  controller: _c,
                  obscureText: true,
                  enableSuggestions: false,
                  autocorrect: false,
                  textCapitalization: TextCapitalization.characters,
                  textDirection: TextDirection.ltr,
                  inputFormatters: [
                    FilteringTextInputFormatter.allow(
                        RegExp(r'[A-Za-z0-9\-\s]')),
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
                GradientButton(
                  label: _t('go'),
                  icon: Icons.check_circle_outline_rounded,
                  loading: _busy,
                  onPressed: () {
                    if (_busy || n != 20) return;
                    _go();
                  },
                ),
                if (BrandConfig.instance.contact.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Text(BrandConfig.instance.contact,
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 12.5)),
                ],
                if (Uri.tryParse(BrandConfig.instance.site)?.scheme == 'https')
                  TextButton.icon(
                    onPressed: () => launchUrl(
                      Uri.parse(BrandConfig.instance.site),
                      mode: LaunchMode.externalApplication,
                    ),
                    icon: const Icon(Icons.language_rounded),
                    label: Text(BrandConfig.instance.site,
                        textDirection: TextDirection.ltr),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
