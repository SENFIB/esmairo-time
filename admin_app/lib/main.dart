import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

// ───────────────────────── تنظیمات و ظاهر ─────────────────────────

class Srv {
  Srv(this.name, this.url, this.key);
  String name;
  String url;
  String key;
  Map<String, dynamic> toJson() => {'n': name, 'u': url, 'k': key};
  static Srv fromJson(Map<String, dynamic> m) =>
      Srv('${m['n'] ?? ''}', '${m['u'] ?? ''}', '${m['k'] ?? ''}');
}

class _Preset {
  const _Preset(this.name, this.c);
  final String name;
  final List<int> c; // اصلی، دوم، پس‌زمینه، کارت، نوار بالا، متن
}

const List<_Preset> kPresets = [
  _Preset('بنفش', [0xFF6C4DFF, 0xFF00BFA5, 0xFFF5F3FF, 0xFFFFFFFF, 0xFF6C4DFF, 0xFF1E1B2E]),
  _Preset('آبی', [0xFF1976D2, 0xFFFF9800, 0xFFEFF6FF, 0xFFFFFFFF, 0xFF1976D2, 0xFF0F172A]),
  _Preset('سبز', [0xFF2E7D32, 0xFFFFB300, 0xFFF1F8E9, 0xFFFFFFFF, 0xFF2E7D32, 0xFF1B2A1B]),
  _Preset('طلایی', [0xFFB8860B, 0xFF6C4DFF, 0xFFFFF8E1, 0xFFFFFFFF, 0xFFB8860B, 0xFF2B2111]),
  _Preset('تیره', [0xFF8B7BFF, 0xFF00D1B2, 0xFF14121F, 0xFF1F1B2E, 0xFF1F1B2E, 0xFFEDEBFA]),
  _Preset('سرمه‌ای تیره', [0xFF4FC3F7, 0xFFFFCA28, 0xFF0F172A, 0xFF1E293B, 0xFF1E293B, 0xFFE2E8F0]),
];

const List<String> kSlots = [
  'رنگ اصلی (دکمه‌ها و تأکید)',
  'رنگ دوم',
  'پس‌زمینه برنامه',
  'رنگ کارت‌ها',
  'رنگ نوار بالا',
  'رنگ متن',
];

// فونت‌های داخل برنامه. بقیه از Google Fonts دانلود و روی دستگاه ذخیره می‌شوند.
const String kDefaultFont = 'Sahel';
const List<String> kBundled = ['Sahel', 'Vazirmatn'];
const List<String> kGoogleFonts = [
  'Noto Sans Arabic',
  'Noto Naskh Arabic',
  'Cairo',
  'Tajawal',
  'Almarai',
  'IBM Plex Sans Arabic',
  'Readex Pro',
  'El Messiri',
  'Changa',
  'Amiri',
  'Markazi Text',
  'Lalezar',
  'Harmattan',
  'Mirza',
  'Reem Kufi',
  'Lemonada',
];

List<int>? _parseColors(String? cs) {
  if (cs == null) return null;
  final parts = cs.split(',').map((e) => int.tryParse(e)).toList();
  if (parts.length == 6 && !parts.contains(null)) {
    return parts.map((e) => e!).toList();
  }
  return null;
}

class Prefs extends ChangeNotifier {
  SharedPreferences? _sp;
  String appTitle = 'ESMAIRO Time Admin';
  String footer = 'Powered by ESMAIRO';
  String email = '';
  String site = '';
  String font = kDefaultFont;
  Set<String> fontsOk = {};
  List<Srv> servers = [];
  int idx = 0;
  List<int> colorsL = List<int>.from(kPresets[0].c);
  List<int> colorsD = List<int>.from(kPresets[4].c);
  bool dark = false;
  double radius = 18;
  double fontScale = 1.0;

  List<int> get colors => dark ? colorsD : colorsL;
  set colors(List<int> v) {
    if (dark) {
      colorsD = v;
    } else {
      colorsL = v;
    }
  }

  Srv? get cur => (idx >= 0 && idx < servers.length) ? servers[idx] : null;

  Future<void> load() async {
    final sp = await SharedPreferences.getInstance();
    _sp = sp;
    appTitle = sp.getString('title') ?? appTitle;
    footer = sp.getString('footer') ?? footer;
    email = sp.getString('email') ?? '';
    site = sp.getString('site') ?? '';
    font = sp.getString('font') ?? kDefaultFont;
    fontsOk = (sp.getStringList('fontsok') ?? <String>[]).toSet();
    idx = sp.getInt('idx') ?? 0;
    radius = sp.getDouble('radius') ?? 18;
    fontScale = sp.getDouble('fscale') ?? 1.0;
    dark = sp.getBool('dark') ?? false;
    colorsL = _parseColors(sp.getString('colors')) ?? colorsL;
    colorsD = _parseColors(sp.getString('colorsd')) ?? colorsD;
    final raw = sp.getString('servers');
    if (raw != null) {
      try {
        final l = jsonDecode(raw) as List;
        servers = l
            .map((e) => Srv.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList();
      } catch (_) {}
    }
    if (servers.isEmpty) {
      servers = [
        Srv('حساب ادمین', 'https://esmairo-time.senfib-1373.workers.dev', '')
      ];
    }
    for (final s in servers) {
      if (s.name == 'حساب ۱') s.name = 'حساب ادمین';
    }
    if (idx >= servers.length || idx < 0) idx = 0;
  }

  void save() {
    final sp = _sp;
    if (sp != null) {
      sp.setString('title', appTitle);
      sp.setString('footer', footer);
      sp.setString('email', email);
      sp.setString('site', site);
      sp.setString('font', font);
      sp.setStringList('fontsok', fontsOk.toList());
      sp.setInt('idx', idx);
      sp.setDouble('radius', radius);
      sp.setDouble('fscale', fontScale);
      sp.setBool('dark', dark);
      sp.setString('colors', colorsL.join(','));
      sp.setString('colorsd', colorsD.join(','));
      sp.setString('servers', jsonEncode(servers.map((e) => e.toJson()).toList()));
    }
    notifyListeners();
  }
}

final Prefs P = Prefs();

Color col(int i) => Color(P.colors[i]);
Color onColor(Color c) =>
    ThemeData.estimateBrightnessForColor(c) == Brightness.dark
        ? Colors.white
        : Colors.black87;
Color mutedColor() => col(5).withOpacity(0.6);

TextTheme _fontTheme(TextTheme t) {
  if (kBundled.contains(P.font)) return t;
  try {
    return GoogleFonts.getTextTheme(P.font, t);
  } catch (_) {
    return t;
  }
}

ThemeData buildTheme() {
  final bg = col(2);
  final dark = ThemeData.estimateBrightnessForColor(bg) == Brightness.dark;
  final r = BorderRadius.circular(P.radius);
  final scheme = ColorScheme.fromSeed(
    seedColor: col(0),
    brightness: dark ? Brightness.dark : Brightness.light,
  ).copyWith(
    primary: col(0),
    onPrimary: onColor(col(0)),
    secondary: col(1),
    surface: col(3),
    onSurface: col(5),
  );
  final base = ThemeData(
    useMaterial3: true,
    fontFamily: kBundled.contains(P.font) ? P.font : kDefaultFont,
    colorScheme: scheme,
    scaffoldBackgroundColor: bg,
    inputDecorationTheme:
        InputDecorationTheme(border: OutlineInputBorder(borderRadius: r)),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, 48),
        shape: RoundedRectangleBorder(borderRadius: r),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: col(3),
      indicatorColor: col(0).withOpacity(0.2),
    ),
  );
  return base.copyWith(
    textTheme: _fontTheme(
        base.textTheme.apply(bodyColor: col(5), displayColor: col(5))),
  );
}

// ───────────────────────── ارتباط با سرور ─────────────────────────

class AdminErr implements Exception {
  AdminErr(this.msg);
  final String msg;
  @override
  String toString() => msg;
}

String errText(Object e) {
  if (e is AdminErr) {
    switch (e.msg) {
      case 'NO_KEY':
        return 'کلید ادمین هنوز وارد نشده. از تب تنظیمات وارد کن.';
      case 'FORBIDDEN':
      case 'UNAUTHORIZED':
      case 'BAD_ADMIN':
        return 'کلید ادمین درست نیست.';
      case 'NOT_FOUND':
      case 'HTTP_404':
        return 'این دستور هنوز در سرور وجود ندارد.';
    }
    return 'خطای سرور: ${e.msg}';
  }
  if (e is TimeoutException) {
    return 'پاسخی از سرور نیامد. اینترنت را بررسی کن.';
  }
  return 'اتصال به سرور برقرار نشد.';
}

Future<dynamic> adminCall(String action, Map<String, dynamic> body,
    {Srv? srv}) async {
  final s = srv ?? P.cur;
  if (s == null || s.key.trim().isEmpty) throw AdminErr('NO_KEY');
  final base = s.url.trim().replaceAll(RegExp(r'/+$'), '');
  final r = await http
      .post(
        Uri.parse('$base/admin/$action'),
        headers: {
          'content-type': 'application/json',
          'x-admin': s.key.trim(),
        },
        body: jsonEncode(body),
      )
      .timeout(const Duration(seconds: 30));
  dynamic d;
  try {
    d = jsonDecode(utf8.decode(r.bodyBytes));
  } catch (_) {
    throw AdminErr('HTTP_${r.statusCode}');
  }
  if (d is Map &&
      (d['ok'] == false || (r.statusCode >= 400 && d['error'] != null))) {
    throw AdminErr('${d['error'] ?? d['err'] ?? d['message'] ?? 'ERROR'}');
  }
  if (r.statusCode >= 400) throw AdminErr('HTTP_${r.statusCode}');
  return d;
}

List<Map<String, dynamic>> extractRows(dynamic d) {
  List? l;
  if (d is List) {
    l = d;
  } else if (d is Map) {
    for (final k in ['list', 'shops', 'items', 'rows', 'data', 'licenses']) {
      if (d[k] is List) {
        l = d[k] as List;
        break;
      }
    }
    if (l == null) {
      for (final v in d.values) {
        if (v is List) {
          l = v;
          break;
        }
      }
    }
  }
  final out = <Map<String, dynamic>>[];
  if (l != null) {
    for (final e in l) {
      if (e is Map) out.add(Map<String, dynamic>.from(e));
    }
  }
  return out;
}

String _s(Map m, List<String> keys) {
  for (final k in keys) {
    final v = m[k];
    if (v != null && '$v'.isNotEmpty) return '$v';
  }
  return '';
}

DateTime? _expOf(Map m) {
  for (final k in [
    'expires_at',
    'expires',
    'expire',
    'exp',
    'until',
    'end_at',
    'valid_until',
    'expiry'
  ]) {
    final v = m[k];
    if (v == null || '$v'.isEmpty) continue;
    if (v is num) {
      var n = v.toInt();
      if (n < 100000000000) n *= 1000;
      return DateTime.fromMillisecondsSinceEpoch(n);
    }
    final d = DateTime.tryParse('$v');
    if (d != null) return d;
    final n = int.tryParse('$v');
    if (n != null) {
      return DateTime.fromMillisecondsSinceEpoch(n < 100000000000 ? n * 1000 : n);
    }
  }
  return null;
}

String leftText(Map m) {
  final e = _expOf(m);
  if (e == null) return 'مدت نامشخص';
  final days = (e.difference(DateTime.now()).inHours / 24).ceil();
  if (days > 3000) return 'نامحدود';
  if (days < 0) return 'منقضی شده';
  return '$days روز مانده';
}

bool _isOff(Map m) {
  for (final k in ['off', 'disabled', 'blocked']) {
    final v = m[k];
    if (v == true || v == 1 || '$v' == '1' || '$v' == 'true') return true;
  }
  return false;
}

String enDigits(String s) {
  const fa = '۰۱۲۳۴۵۶۷۸۹';
  const ar = '٠١٢٣٤٥٦٧٨٩';
  final b = StringBuffer();
  for (final ch in s.split('')) {
    var i = fa.indexOf(ch);
    if (i < 0) i = ar.indexOf(ch);
    b.write(i >= 0 ? '$i' : ch);
  }
  return b.toString();
}

String dateText(dynamic v) {
  if (v == null || '$v'.isEmpty) return '';
  DateTime? d;
  int? n = v is num ? v.toInt() : int.tryParse('$v');
  if (n != null) {
    if (n < 100000000000) n *= 1000;
    d = DateTime.fromMillisecondsSinceEpoch(n);
  } else {
    d = DateTime.tryParse('$v');
  }
  if (d == null) return '$v';
  String t(int x) => x.toString().padLeft(2, '0');
  return '${d.year}-${t(d.month)}-${t(d.day)}  ${t(d.hour)}:${t(d.minute)}';
}

// ───────────────────────── ابزارهای رابط ─────────────────────────

void toast(BuildContext context, String msg) {
  ScaffoldMessenger.maybeOf(context)
      ?.showSnackBar(SnackBar(content: Text(msg)));
}

Future<void> copy(BuildContext context, String text) async {
  await Clipboard.setData(ClipboardData(text: text));
  if (context.mounted) toast(context, 'کپی شد');
}

Widget box(Widget child, {VoidCallback? onTap, EdgeInsets? pad}) {
  final r = BorderRadius.circular(P.radius);
  return Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Material(
      color: col(3),
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: r,
        side: BorderSide(color: col(5).withOpacity(0.08)),
      ),
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: pad ?? const EdgeInsets.all(14),
          child: child,
        ),
      ),
    ),
  );
}

Future<bool> confirm(BuildContext context, String msg,
    {String ok = 'بله'}) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (dc) => AlertDialog(
      content: Text(msg),
      actions: [
        TextButton(
            onPressed: () => Navigator.pop(dc, false),
            child: const Text('انصراف')),
        TextButton(onPressed: () => Navigator.pop(dc, true), child: Text(ok)),
      ],
    ),
  );
  return r == true;
}

Future<int?> askInt(
    BuildContext context, String title, String label, String initial) async {
  final c = TextEditingController(text: initial);
  final r = await showDialog<int>(
    context: context,
    builder: (dc) => AlertDialog(
      title: Text(title),
      content: TextField(
        controller: c,
        autofocus: true,
        keyboardType: TextInputType.number,
        textDirection: TextDirection.ltr,
        decoration: InputDecoration(labelText: label),
      ),
      actions: [
        TextButton(
            onPressed: () => Navigator.pop(dc), child: const Text('انصراف')),
        TextButton(
            onPressed: () =>
                Navigator.pop(dc, int.tryParse(enDigits(c.text.trim()))),
            child: const Text('تأیید')),
      ],
    ),
  );
  return r;
}

Future<void> infoDialog(BuildContext context, String msg) {
  return showDialog(
    context: context,
    builder: (dc) => AlertDialog(
      content: Text(msg),
      actions: [
        TextButton(
            onPressed: () => Navigator.pop(dc), child: const Text('بستن')),
      ],
    ),
  );
}

Future<void> showResult(BuildContext context, String title, dynamic d) {
  final codes = <MapEntry<String, String>>[];
  if (d is Map) {
    const names = {
      'code': 'کد فعال‌سازی',
      'license_key': 'کد فعال‌سازی',
      'activation_code': 'کد فعال‌سازی',
      'owner_code': 'کد مدیر',
      'owner': 'کد مدیر',
      'key': 'کد',
      'pub': 'کد پرسنل',
      'pub_code': 'کد پرسنل',
    };
    names.forEach((k, label) {
      final v = d[k];
      if (v is String && v.isNotEmpty && !codes.any((x) => x.value == v)) {
        codes.add(MapEntry(label, v));
      }
    });
  }
  final pretty = const JsonEncoder.withIndent('  ').convert(d);
  return showDialog(
    context: context,
    builder: (dc) => AlertDialog(
      title: Text(title),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final e in codes) ...[
              Text(e.key, style: const TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Row(
                children: [
                  Expanded(
                    child: SelectableText(
                      e.value,
                      textDirection: TextDirection.ltr,
                      style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.5),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.copy_rounded),
                    onPressed: () => copy(dc, e.value),
                  ),
                ],
              ),
              const SizedBox(height: 10),
            ],
            ExpansionTile(
              title: const Text('پاسخ کامل سرور'),
              children: [
                SelectableText(
                  pretty,
                  textDirection: TextDirection.ltr,
                  style: const TextStyle(fontSize: 12),
                ),
              ],
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
            onPressed: () => Navigator.pop(dc), child: const Text('بستن')),
      ],
    ),
  );
}

String _hex(Color c) =>
    c.value.toRadixString(16).padLeft(8, '0').substring(2).toUpperCase();

Color? _parseHex(String s) {
  var v = s.trim().replaceAll('#', '');
  if (v.length == 6) v = 'FF$v';
  if (v.length != 8) return null;
  final n = int.tryParse(v, radix: 16);
  return n == null ? null : Color(n);
}

Future<Color?> pickColor(BuildContext context, Color cur) async {
  final palette = <Color>[
    Colors.deepPurple,
    Colors.indigo,
    Colors.blue,
    Colors.lightBlue,
    Colors.teal,
    Colors.green,
    Colors.lime,
    Colors.amber,
    Colors.orange,
    Colors.deepOrange,
    Colors.red,
    Colors.pink,
    Colors.brown,
    Colors.blueGrey,
    Colors.black,
    Colors.white,
    const Color(0xFFF5F3FF),
    const Color(0xFFEFF6FF),
    const Color(0xFFF1F8E9),
    const Color(0xFFFFF8E1),
    const Color(0xFF14121F),
    const Color(0xFF0F172A),
    const Color(0xFF1F1B2E),
    const Color(0xFF1E293B),
  ];
  final hex = TextEditingController(text: _hex(cur));
  Color sel = cur;
  return showDialog<Color>(
    context: context,
    builder: (dc) => StatefulBuilder(
      builder: (dc2, setD) => AlertDialog(
        title: const Text('انتخاب رنگ'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final c in palette)
                    GestureDetector(
                      onTap: () => setD(() {
                        sel = c;
                        hex.text = _hex(c);
                      }),
                      child: Container(
                        width: 36,
                        height: 36,
                        decoration: BoxDecoration(
                          color: c,
                          shape: BoxShape.circle,
                          border: Border.all(
                            width: sel.value == c.value ? 3 : 1,
                            color: Colors.black45,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 14),
              TextField(
                controller: hex,
                textDirection: TextDirection.ltr,
                decoration:
                    const InputDecoration(labelText: 'کد رنگ (مثل 6C4DFF)'),
                onChanged: (v) {
                  final c = _parseHex(v);
                  if (c != null) setD(() => sel = c);
                },
              ),
              const SizedBox(height: 10),
              Container(
                height: 36,
                decoration: BoxDecoration(
                  color: sel,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.black26),
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(dc2),
              child: const Text('انصراف')),
          TextButton(
              onPressed: () => Navigator.pop(dc2, sel),
              child: const Text('تأیید')),
        ],
      ),
    ),
  );
}

// ───────────────────────── برنامه ─────────────────────────

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await P.load();
  runApp(const AdminApp());
}

class AdminApp extends StatelessWidget {
  const AdminApp({super.key});
  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: P,
      builder: (context, _) => MaterialApp(
        title: P.appTitle,
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        builder: (c, w) => MediaQuery(
          data: MediaQuery.of(c)
              .copyWith(textScaler: TextScaler.linear(P.fontScale)),
          child: Directionality(
            textDirection: TextDirection.rtl,
            child: w ?? const SizedBox(),
          ),
        ),
        home: const HomePage(),
      ),
    );
  }
}

class HomePage extends StatefulWidget {
  const HomePage({super.key});
  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  int _tab = 0;
  int _tok = 0;
  final ValueNotifier<Map<String, String>?> _prefill =
      ValueNotifier<Map<String, String>?>(null);

  void _rebuild() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    P.addListener(_rebuild);
  }

  @override
  void dispose() {
    P.removeListener(_rebuild);
    _prefill.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bar = col(4);
    return Scaffold(
      appBar: AppBar(
        title: Text(P.appTitle),
        centerTitle: true,
        backgroundColor: bar,
        foregroundColor: onColor(bar),
        surfaceTintColor: Colors.transparent,
        actions: [
          IconButton(
            tooltip: P.dark ? 'تم روشن' : 'تم تیره',
            icon: Icon(
                P.dark ? Icons.light_mode_rounded : Icons.dark_mode_rounded),
            onPressed: () {
              P.dark = !P.dark;
              P.save();
            },
          ),
          if (P.servers.length > 1)
            PopupMenuButton<int>(
              icon: const Icon(Icons.cloud_rounded),
              tooltip: 'انتخاب حساب',
              onSelected: (i) {
                P.idx = i;
                P.save();
                setState(() {
                  _tab = 0;
                  _tok++;
                });
              },
              itemBuilder: (c) => [
                for (var i = 0; i < P.servers.length; i++)
                  PopupMenuItem<int>(
                    value: i,
                    child: Text(P.servers[i].name),
                  ),
              ],
            ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: IndexedStack(
              index: _tab,
              children: [
                LicensesPage(
                  active: _tab == 0,
                  token: _tok,
                  onSettings: () => setState(() => _tab = 4),
                ),
                CreatePage(
                  prefill: _prefill,
                  onCreated: () => setState(() {
                    _tab = 0;
                    _tok++;
                  }),
                ),
                PlansPage(
                  active: _tab == 2,
                  token: _tok,
                  onSettings: () => setState(() => _tab = 4),
                ),
                RequestsPage(
                  active: _tab == 3,
                  token: _tok,
                  onSettings: () => setState(() => _tab = 4),
                  onCreate: (m) {
                    _prefill.value = m;
                    setState(() => _tab = 1);
                  },
                  onIssued: () => setState(() => _tok++),
                ),
                SettingsPage(),
              ],
            ),
          ),
          if (P.footer.trim().isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 6),
              child: Text(
                P.footer,
                style: TextStyle(fontSize: 11.5, color: mutedColor()),
              ),
            ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(
              icon: Icon(Icons.vpn_key_rounded), label: 'لایسنس‌ها'),
          NavigationDestination(
              icon: Icon(Icons.add_circle_outline_rounded), label: 'ساخت'),
          NavigationDestination(
              icon: Icon(Icons.workspace_premium_rounded), label: 'پلن‌ها'),
          NavigationDestination(
              icon: Icon(Icons.inbox_rounded), label: 'درخواست‌ها'),
          NavigationDestination(
              icon: Icon(Icons.tune_rounded), label: 'تنظیمات'),
        ],
      ),
    );
  }
}

// ───────────────────────── لیست لایسنس‌ها ─────────────────────────

class LicensesPage extends StatefulWidget {
  const LicensesPage({
    super.key,
    required this.active,
    required this.token,
    required this.onSettings,
  });
  final bool active;
  final int token;
  final VoidCallback onSettings;
  @override
  State<LicensesPage> createState() => _LicensesPageState();
}

class _LicensesPageState extends State<LicensesPage> {
  bool _loading = false;
  bool _noKey = false;
  String? _err;
  List<Map<String, dynamic>> _rows = [];
  String _q = '';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (widget.active) _load();
    });
  }

  @override
  void didUpdateWidget(LicensesPage old) {
    super.didUpdateWidget(old);
    if (widget.active && (!old.active || old.token != widget.token)) _load();
  }

  Future<void> _load() async {
    final s = P.cur;
    if (s == null || s.key.trim().isEmpty) {
      setState(() {
        _noKey = true;
        _rows = [];
        _err = null;
        _loading = false;
      });
      return;
    }
    setState(() {
      _noKey = false;
      _loading = true;
      _err = null;
    });
    try {
      final d = await adminCall('list', {});
      if (!mounted) return;
      setState(() {
        _rows = extractRows(d);
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _err = errText(e);
      });
    }
  }

  Future<void> _run(Future<dynamic> Function() f, String okMsg) async {
    try {
      await f();
      if (!mounted) return;
      toast(context, okMsg);
      _load();
    } catch (e) {
      if (mounted) toast(context, errText(e));
    }
  }

  Future<void> _actions(Map<String, dynamic> m) async {
    final id = _s(m, ['shop', 'shop_id', 'id']);
    final code = _s(m, ['code']);
    if (id.isEmpty && code.isEmpty) {
      await showResult(context, 'اطلاعات', m);
      return;
    }
    final off = _isOff(m);
    final act = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.info_outline_rounded),
                title: const Text('جزئیات'),
                onTap: () => Navigator.pop(c, 'get'),
              ),
              ListTile(
                leading: const Icon(Icons.add_alarm_rounded),
                title: const Text('افزودن روز به مدت'),
                onTap: () => Navigator.pop(c, 'extend'),
              ),
              ListTile(
                leading: const Icon(Icons.all_inclusive_rounded),
                title: const Text('نامحدود کردن'),
                onTap: () => Navigator.pop(c, 'unlimited'),
              ),
              ListTile(
                leading: Icon(off
                    ? Icons.play_circle_outline_rounded
                    : Icons.pause_circle_outline_rounded),
                title: Text(off ? 'فعال‌سازی دوباره' : 'لغو اشتراک (غیرفعال)'),
                onTap: () => Navigator.pop(c, 'toggle'),
              ),
              ListTile(
                leading:
                    const Icon(Icons.delete_forever_rounded, color: Colors.red),
                title: const Text('حذف کامل',
                    style: TextStyle(color: Colors.red)),
                onTap: () => Navigator.pop(c, 'delete'),
              ),
            ],
          ),
        ),
      ),
    );
    if (act == null || !mounted) return;
    final ids = <String, dynamic>{
      if (code.isNotEmpty) 'code': code,
      if (id.isNotEmpty) 'shop_id': id,
    };
    switch (act) {
      case 'get':
        try {
          final d = await adminCall('get', ids);
          if (mounted) await showResult(context, 'جزئیات', d);
        } catch (e) {
          if (mounted) toast(context, errText(e));
        }
        break;
      case 'extend':
        final n = await askInt(context, 'افزودن روز', 'تعداد روز', '30');
        if (n == null || n <= 0 || !mounted) return;
        await _run(
            () => adminCall('extend', {...ids, 'days': n}), 'مدت اضافه شد');
        break;
      case 'unlimited':
        if (!await confirm(context, 'این لایسنس نامحدود (۱۰۰ سال) شود؟')) return;
        await _run(() => adminCall('extend', {...ids, 'days': 36500}),
            'نامحدود شد');
        break;
      case 'toggle':
        await _run(() => adminCall('set', {...ids, 'off': !off}),
            off ? 'فعال شد' : 'اشتراک لغو شد');
        break;
      case 'delete':
        if (!await confirm(
            context, 'این کسب‌وکار و همه‌ی اطلاعاتش برای همیشه حذف شود؟',
            ok: 'حذف')) {
          return;
        }
        await _run(() => adminCall('delete', ids), 'حذف شد');
        break;
    }
  }

  Widget _tile(Map<String, dynamic> m) {
    final name = _s(m, ['name', 'shop_name']);
    final id = _s(m, ['shop', 'shop_id', 'id']);
    final plan = _s(m, ['plan']);
    final off = _isOff(m);
    final left = leftText(m);
    return box(
      onTap: () => _actions(m),
      Row(
        children: [
          Icon(Icons.storefront_rounded, color: col(0), size: 30),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name.isNotEmpty ? name : (id.isNotEmpty ? id : 'بدون نام'),
                  style: const TextStyle(
                      fontSize: 16, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 4),
                Text(
                  '${plan.isEmpty ? '' : 'پلن: $plan  •  '}$left',
                  style: TextStyle(color: mutedColor(), fontSize: 13),
                ),
                if (id.isNotEmpty && id != name)
                  Text(id,
                      textDirection: TextDirection.ltr,
                      style: TextStyle(color: mutedColor(), fontSize: 11.5))
                else if (id.isEmpty)
                  Text('کد قدیمی (بدون کسب‌وکار روی D1)',
                      style: TextStyle(color: mutedColor(), fontSize: 11.5)),
              ],
            ),
          ),
          if (off)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: Colors.red.withOpacity(0.15),
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Text('غیرفعال',
                  style: TextStyle(color: Colors.red, fontSize: 12)),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_noKey) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('اول باید کلید ادمین را وارد کنی.',
                  textAlign: TextAlign.center),
              const SizedBox(height: 14),
              FilledButton(
                  onPressed: widget.onSettings,
                  child: const Text('رفتن به تنظیمات')),
            ],
          ),
        ),
      );
    }
    final q = _q.trim().toLowerCase();
    final rows = q.isEmpty
        ? _rows
        : _rows.where((m) => jsonEncode(m).toLowerCase().contains(q)).toList();
    Widget content;
    if (_loading && _rows.isEmpty) {
      content = const Center(child: CircularProgressIndicator());
    } else if (_err != null) {
      content = Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_err!, textAlign: TextAlign.center),
              const SizedBox(height: 14),
              FilledButton(onPressed: _load, child: const Text('تلاش دوباره')),
            ],
          ),
        ),
      );
    } else if (rows.isEmpty) {
      content = ListView(children: const [
        SizedBox(height: 80),
        Center(child: Text('لایسنسی پیدا نشد')),
      ]);
    } else {
      content = ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
        children: [for (final m in rows) _tile(m)],
      );
    }
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search_rounded),
                    hintText: 'جستجو (نام، شناسه، پلن، ...)',
                    isDense: true,
                  ),
                  onChanged: (v) => setState(() => _q = v),
                ),
              ),
              IconButton(
                  onPressed: _load, icon: const Icon(Icons.refresh_rounded)),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: Text('تعداد: ${rows.length}',
                style: TextStyle(color: mutedColor(), fontSize: 12.5)),
          ),
        ),
        const SizedBox(height: 4),
        Expanded(
          child: RefreshIndicator(onRefresh: _load, child: content),
        ),
      ],
    );
  }
}

// ───────────────────────── ساخت لایسنس ─────────────────────────

class CreatePage extends StatefulWidget {
  const CreatePage({super.key, required this.onCreated, required this.prefill});
  final VoidCallback onCreated;
  final ValueNotifier<Map<String, String>?> prefill;
  @override
  State<CreatePage> createState() => _CreatePageState();
}

class _CreatePageState extends State<CreatePage> {
  String _plan = 'pro';
  final _days = TextEditingController(text: '30');
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _note = TextEditingController();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    widget.prefill.addListener(_applyPrefill);
  }

  void _applyPrefill() {
    final m = widget.prefill.value;
    if (m == null) return;
    setState(() {
      final p = m['plan'] ?? 'pro';
      _plan = (p == 'basic' || p == 'pro') ? p : 'pro';
      _days.text = m['days'] ?? '30';
      _name.text = m['name'] ?? '';
      _phone.text = m['phone'] ?? '';
      _note.text = m['note'] ?? '';
    });
    widget.prefill.value = null;
  }

  @override
  void dispose() {
    widget.prefill.removeListener(_applyPrefill);
    _days.dispose();
    _name.dispose();
    _phone.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    final days = int.tryParse(enDigits(_days.text.trim())) ?? 0;
    if (days <= 0) {
      toast(context, 'تعداد روز را درست وارد کن');
      return;
    }
    setState(() => _busy = true);
    try {
      final d = await adminCall('new', {
        'plan': _plan,
        'days': days,
        'name': _name.text.trim().isEmpty ? 'کسب‌وکار' : _name.text.trim(),
        'phone': enDigits(_phone.text.trim()),
        'note': _note.text.trim().isEmpty ? 'admin' : _note.text.trim(),
      });
      if (!mounted) return;
      await showResult(context, 'لایسنس ساخته شد', d);
      _name.clear();
      _phone.clear();
      _note.clear();
      widget.onCreated();
    } catch (e) {
      if (mounted) toast(context, errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        box(
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('ساخت لایسنس جدید',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
              const SizedBox(height: 14),
              DropdownButtonFormField<String>(
                value: _plan,
                decoration: const InputDecoration(labelText: 'پلن'),
                items: const [
                  DropdownMenuItem(value: 'basic', child: Text('پایه (basic)')),
                  DropdownMenuItem(value: 'pro', child: Text('حرفه‌ای (pro)')),
                ],
                onChanged: (v) => setState(() => _plan = v ?? 'pro'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _days,
                keyboardType: TextInputType.number,
                textDirection: TextDirection.ltr,
                decoration: const InputDecoration(labelText: 'مدت (روز)'),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: [
                  for (final n in [7, 30, 90, 180, 365])
                    ActionChip(
                      label: Text('$n روز'),
                      onPressed: () => setState(() => _days.text = '$n'),
                    ),
                  ActionChip(
                    label: const Text('نامحدود'),
                    onPressed: () => setState(() => _days.text = '36500'),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _name,
                decoration:
                    const InputDecoration(labelText: 'نام کسب‌وکار (اختیاری)'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                textDirection: TextDirection.ltr,
                decoration: const InputDecoration(labelText: 'تلفن (اختیاری)'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _note,
                decoration: const InputDecoration(
                    labelText: 'یادداشت (مثلاً اسم خریدار)'),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: _busy ? null : _create,
                  icon: _busy
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.vpn_key_rounded),
                  label: const Text('ساخت لایسنس'),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

// ───────────────────────── پلن‌ها ─────────────────────────

class PlansPage extends StatefulWidget {
  const PlansPage({
    super.key,
    required this.active,
    required this.token,
    required this.onSettings,
  });
  final bool active;
  final int token;
  final VoidCallback onSettings;
  @override
  State<PlansPage> createState() => _PlansPageState();
}

class _PlansPageState extends State<PlansPage> {
  bool _loading = false;
  bool _noKey = false;
  String? _err;
  int _gen = 0;
  Map<String, dynamic> _basic = {};
  Map<String, dynamic> _pro = {};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (widget.active) _load();
    });
  }

  @override
  void didUpdateWidget(PlansPage old) {
    super.didUpdateWidget(old);
    if (widget.active && (!old.active || old.token != widget.token)) _load();
  }

  Map<String, dynamic> _mapOf(dynamic v) =>
      v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};

  Future<void> _load() async {
    final s = P.cur;
    if (s == null || s.key.trim().isEmpty) {
      setState(() {
        _noKey = true;
        _err = null;
        _loading = false;
      });
      return;
    }
    setState(() {
      _noKey = false;
      _loading = true;
      _err = null;
    });
    try {
      final d = await adminCall('plans_get', {});
      Map plans = {};
      if (d is Map) {
        plans = d['plans'] is Map ? d['plans'] as Map : d;
      }
      if (!mounted) return;
      setState(() {
        _basic = _mapOf(plans['basic']);
        _pro = _mapOf(plans['pro']);
        _gen++;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _err = errText(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_noKey) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('اول باید کلید ادمین را وارد کنی.',
                  textAlign: TextAlign.center),
              const SizedBox(height: 14),
              FilledButton(
                  onPressed: widget.onSettings,
                  child: const Text('رفتن به تنظیمات')),
            ],
          ),
        ),
      );
    }
    if (_loading && _basic.isEmpty && _pro.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_err != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_err!, textAlign: TextAlign.center),
              const SizedBox(height: 14),
              FilledButton(onPressed: _load, child: const Text('تلاش دوباره')),
            ],
          ),
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        children: [
          Text(
            'هر تغییری که اینجا ذخیره کنی، ظرفیت‌ها روی سرور همان لحظه اعمال می‌شود و نام و قیمت در برنامه‌ی اصلی حداکثر تا ۲ دقیقه عوض می‌شود.',
            style: TextStyle(color: mutedColor(), fontSize: 12.5),
          ),
          const SizedBox(height: 12),
          PlanCard(
              key: ValueKey('basic$_gen'),
              plan: 'basic',
              title: 'پلن پایه (basic)',
              data: _basic),
          PlanCard(
              key: ValueKey('pro$_gen'),
              plan: 'pro',
              title: 'پلن حرفه‌ای (pro)',
              data: _pro),
        ],
      ),
    );
  }
}

class PlanCard extends StatefulWidget {
  const PlanCard(
      {super.key, required this.plan, required this.title, required this.data});
  final String plan;
  final String title;
  final Map<String, dynamic> data;
  @override
  State<PlanCard> createState() => _PlanCardState();
}

class _PlanCardState extends State<PlanCard> {
  late final TextEditingController _staff;
  late final TextEditingController _shifts;
  late final TextEditingController _usdt;
  late final TextEditingController _irt;
  late final TextEditingController _nFa;
  late final TextEditingController _nEn;
  late final TextEditingController _nAr;
  bool _busy = false;

  String _v(List<String> keys) => _s(widget.data, keys);

  @override
  void initState() {
    super.initState();
    _staff = TextEditingController(text: _v(['staff', 'max_staff']));
    _shifts = TextEditingController(text: _v(['shifts', 'max_shifts']));
    _usdt = TextEditingController(text: _v(['usdt', 'price_usdt']));
    _irt = TextEditingController(text: _v(['irt', 'price_irt']));
    _nFa = TextEditingController(text: _v(['name_fa']));
    _nEn = TextEditingController(text: _v(['name_en']));
    _nAr = TextEditingController(text: _v(['name_ar']));
  }

  @override
  void dispose() {
    _staff.dispose();
    _shifts.dispose();
    _usdt.dispose();
    _irt.dispose();
    _nFa.dispose();
    _nEn.dispose();
    _nAr.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final staff = int.tryParse(enDigits(_staff.text.trim()));
    final shifts = int.tryParse(enDigits(_shifts.text.trim()));
    final usdt =
        double.tryParse(enDigits(_usdt.text.trim()).replaceAll(',', '.'));
    final irt = int.tryParse(
        enDigits(_irt.text.trim()).replaceAll(',', '').replaceAll('٬', ''));
    if (staff == null || staff < 1 || staff > 30) {
      toast(context, 'ظرفیت پرسنل باید بین ۱ تا ۳۰ باشد');
      return;
    }
    if (shifts == null || shifts < 1 || shifts > 5) {
      toast(context, 'تعداد شیفت باید بین ۱ تا ۵ باشد');
      return;
    }
    if (usdt == null || usdt < 0) {
      toast(context, 'قیمت دلاری را درست وارد کن (مثل 1.49)');
      return;
    }
    if (irt == null || irt < 0) {
      toast(context, 'قیمت تومانی را درست وارد کن');
      return;
    }
    setState(() => _busy = true);
    try {
      await adminCall('plans_set', {
        'plan': widget.plan,
        'staff': staff,
        'shifts': shifts,
        'usdt': usdt,
        'irt': irt,
        'name_fa': _nFa.text.trim(),
        'name_en': _nEn.text.trim(),
        'name_ar': _nAr.text.trim(),
      });
      if (mounted) toast(context, 'ذخیره شد');
    } catch (e) {
      if (mounted) toast(context, errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _num(TextEditingController c, String label, {bool dec = false}) {
    return TextField(
      controller: c,
      keyboardType: TextInputType.numberWithOptions(decimal: dec),
      textDirection: TextDirection.ltr,
      decoration: InputDecoration(labelText: label, isDense: true),
    );
  }

  @override
  Widget build(BuildContext context) {
    return box(
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(widget.title,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: _num(_staff, 'ظرفیت پرسنل')),
              const SizedBox(width: 10),
              Expanded(child: _num(_shifts, 'تعداد شیفت')),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: _num(_irt, 'قیمت ماهانه (تومان)')),
              const SizedBox(width: 10),
              Expanded(child: _num(_usdt, 'قیمت ماهانه (USDT)', dec: true)),
            ],
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _nFa,
            decoration: const InputDecoration(
                labelText: 'نام فارسی', isDense: true),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _nEn,
            textDirection: TextDirection.ltr,
            decoration: const InputDecoration(
                labelText: 'نام انگلیسی', isDense: true),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _nAr,
            decoration: const InputDecoration(
                labelText: 'نام عربی', isDense: true),
          ),
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: _busy ? null : _save,
              icon: _busy
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.save_rounded),
              label: const Text('ذخیره'),
            ),
          ),
        ],
      ),
    );
  }
}

// ───────────────────────── درخواست‌ها ─────────────────────────

class RequestsPage extends StatefulWidget {
  const RequestsPage({
    super.key,
    required this.active,
    required this.token,
    required this.onSettings,
    required this.onCreate,
    required this.onIssued,
  });
  final bool active;
  final int token;
  final VoidCallback onSettings;
  final void Function(Map<String, String>) onCreate;
  final VoidCallback onIssued;
  @override
  State<RequestsPage> createState() => _RequestsPageState();
}

class _RequestsPageState extends State<RequestsPage> {
  bool _loading = false;
  bool _noKey = false;
  String? _errMail;
  String? _errPay;
  List<Map<String, dynamic>> _mail = [];
  List<Map<String, dynamic>> _pay = [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (widget.active) _load();
    });
  }

  @override
  void didUpdateWidget(RequestsPage old) {
    super.didUpdateWidget(old);
    if (widget.active && (!old.active || old.token != widget.token)) _load();
  }

  Future<void> _load() async {
    final s = P.cur;
    if (s == null || s.key.trim().isEmpty) {
      setState(() {
        _noKey = true;
        _loading = false;
      });
      return;
    }
    setState(() {
      _noKey = false;
      _loading = true;
      _errMail = null;
      _errPay = null;
    });
    List<Map<String, dynamic>> mail = [];
    List<Map<String, dynamic>> pay = [];
    String? em;
    String? ep;
    try {
      mail = extractRows(await adminCall('mail_list', {}));
    } catch (e) {
      em = errText(e);
    }
    try {
      pay = extractRows(await adminCall('pay_list', {}));
    } catch (e) {
      ep = errText(e);
    }
    if (!mounted) return;
    setState(() {
      _mail = mail;
      _pay = pay;
      _errMail = em;
      _errPay = ep;
      _loading = false;
    });
  }

  String _planFa(String p) =>
      p == 'basic' ? 'پایه' : (p == 'pro' ? 'حرفه‌ای' : p);

  String _statusFa(String s) {
    switch (s) {
      case 'pending':
        return 'منتظر پرداخت';
      case 'review':
        return 'نیاز به بررسی';
      case 'paid':
        return 'پرداخت‌شده';
    }
    return s;
  }

  Future<void> _mailActions(Map<String, dynamic> m) async {
    final email = _s(m, ['contact']);
    final phone = _s(m, ['phone']);
    final plan = _s(m, ['plan']);
    final months = int.tryParse(_s(m, ['months'])) ?? 1;
    final shop = _s(m, ['shop_name']);
    final act = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.vpn_key_rounded),
                title: const Text('ساخت لایسنس برای این درخواست'),
                onTap: () => Navigator.pop(c, 'create'),
              ),
              ListTile(
                leading: const Icon(Icons.email_outlined),
                title: const Text('کپی ایمیل خریدار'),
                onTap: () => Navigator.pop(c, 'email'),
              ),
              if (phone.isNotEmpty)
                ListTile(
                  leading: const Icon(Icons.phone_rounded),
                  title: const Text('کپی تلفن'),
                  onTap: () => Navigator.pop(c, 'phone'),
                ),
              ListTile(
                leading: const Icon(Icons.info_outline_rounded),
                title: const Text('جزئیات'),
                onTap: () => Navigator.pop(c, 'info'),
              ),
            ],
          ),
        ),
      ),
    );
    if (act == null || !mounted) return;
    switch (act) {
      case 'create':
        widget.onCreate({
          'plan': plan,
          'days': '${months == 12 ? 365 : months * 30}',
          'name': shop,
          'phone': phone,
          'note': email,
        });
        break;
      case 'email':
        await copy(context, email);
        break;
      case 'phone':
        await copy(context, phone);
        break;
      case 'info':
        await showResult(context, 'جزئیات درخواست', m);
        break;
    }
  }

  Future<void> _payActions(Map<String, dynamic> m) async {
    final id = _s(m, ['pay_id']);
    final act = await showModalBottomSheet<String>(
      context: context,
      builder: (c) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.info_outline_rounded),
                title: const Text('جزئیات'),
                onTap: () => Navigator.pop(c, 'info'),
              ),
              ListTile(
                leading: const Icon(Icons.check_circle_outline_rounded),
                title: const Text('تأیید دستی و صدور کد'),
                onTap: () => Navigator.pop(c, 'approve'),
              ),
              ListTile(
                leading: const Icon(Icons.cancel_outlined, color: Colors.red),
                title:
                    const Text('رد سفارش', style: TextStyle(color: Colors.red)),
                onTap: () => Navigator.pop(c, 'reject'),
              ),
            ],
          ),
        ),
      ),
    );
    if (act == null || !mounted) return;
    try {
      if (act == 'info') {
        await showResult(context, 'جزئیات سفارش', m);
      } else if (act == 'approve') {
        if (!await confirm(context,
            'مطمئنی پرداخت این سفارش را تأیید کنی و کد صادر شود؟',
            ok: 'تأیید')) {
          return;
        }
        final d = await adminCall('pay_approve', {'pay_id': id});
        if (!mounted) return;
        await showResult(context, 'کد صادر شد', d);
        widget.onIssued();
        _load();
      } else if (act == 'reject') {
        if (!await confirm(context, 'این سفارش رد شود؟', ok: 'رد کن')) return;
        await adminCall('pay_reject', {'pay_id': id});
        if (!mounted) return;
        toast(context, 'رد شد');
        _load();
      }
    } catch (e) {
      if (mounted) toast(context, errText(e));
    }
  }

  Widget _h(String t, int n) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 10, 4, 8),
        child: Text('$t ($n)',
            style: TextStyle(
                fontSize: 15, fontWeight: FontWeight.w800, color: col(0))),
      );

  Widget _err(String t) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Text(t, style: const TextStyle(color: Colors.red)),
      );

  Widget _mailTile(Map<String, dynamic> m) {
    final shop = _s(m, ['shop_name']);
    final email = _s(m, ['contact']);
    final phone = _s(m, ['phone']);
    final months = _s(m, ['months']);
    return box(
      onTap: () => _mailActions(m),
      Row(
        children: [
          Icon(Icons.mail_outline_rounded, color: col(0), size: 28),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(shop.isEmpty ? 'بدون نام' : shop,
                    style: const TextStyle(
                        fontSize: 15.5, fontWeight: FontWeight.w800)),
                const SizedBox(height: 3),
                Text('${_planFa(_s(m, ['plan']))}  •  $months ماه',
                    style: TextStyle(color: mutedColor(), fontSize: 13)),
                Text(email,
                    textDirection: TextDirection.ltr,
                    style: TextStyle(color: mutedColor(), fontSize: 12.5)),
                if (phone.isNotEmpty)
                  Text(phone,
                      textDirection: TextDirection.ltr,
                      style: TextStyle(color: mutedColor(), fontSize: 12.5)),
                Text(dateText(m['created_at']),
                    textDirection: TextDirection.ltr,
                    style: TextStyle(color: mutedColor(), fontSize: 11.5)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _payTile(Map<String, dynamic> m) {
    final shop = _s(m, ['shop_name']);
    final status = _s(m, ['status']);
    return box(
      onTap: () => _payActions(m),
      Row(
        children: [
          Icon(Icons.currency_exchange_rounded, color: col(0), size: 28),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(shop.isEmpty ? _s(m, ['pay_id']) : shop,
                    style: const TextStyle(
                        fontSize: 15.5, fontWeight: FontWeight.w800)),
                const SizedBox(height: 3),
                Text(
                    '${_planFa(_s(m, ['plan']))}  •  ${_s(m, ['months'])} ماه  •  ${_s(m, ['amount'])} USDT',
                    style: TextStyle(color: mutedColor(), fontSize: 13)),
                Text(_statusFa(status),
                    style: TextStyle(
                        color: status == 'review' ? Colors.orange : mutedColor(),
                        fontSize: 12.5)),
                if (_s(m, ['error']).isNotEmpty)
                  Text(_s(m, ['error']),
                      textDirection: TextDirection.ltr,
                      style: const TextStyle(color: Colors.red, fontSize: 11.5)),
                Text(dateText(m['created_at']),
                    textDirection: TextDirection.ltr,
                    style: TextStyle(color: mutedColor(), fontSize: 11.5)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_noKey) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('اول باید کلید ادمین را وارد کنی.',
                  textAlign: TextAlign.center),
              const SizedBox(height: 14),
              FilledButton(
                  onPressed: widget.onSettings,
                  child: const Text('رفتن به تنظیمات')),
            ],
          ),
        ),
      );
    }
    if (_loading && _mail.isEmpty && _pay.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: IconButton(
                onPressed: _load, icon: const Icon(Icons.refresh_rounded)),
          ),
          _h('درخواست خرید فارسی (ایمیلی)', _mail.length),
          if (_errMail != null) _err(_errMail!),
          if (_errMail == null && _mail.isEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text('درخواستی نیست',
                  style: TextStyle(color: mutedColor())),
            ),
          for (final m in _mail) _mailTile(m),
          _h('سفارش‌های USDT در انتظار', _pay.length),
          if (_errPay != null) _err(_errPay!),
          if (_errPay == null && _pay.isEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text('سفارشی نیست',
                  style: TextStyle(color: mutedColor())),
            ),
          for (final m in _pay) _payTile(m),
        ],
      ),
    );
  }
}

// ───────────────────────── تنظیمات ─────────────────────────

class SettingsPage extends StatefulWidget {
  SettingsPage({super.key});
  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  late final TextEditingController _title;
  late final TextEditingController _footer;
  late final TextEditingController _email;
  late final TextEditingController _site;
  String _fontBusy = '';

  @override
  void initState() {
    super.initState();
    _title = TextEditingController(text: P.appTitle);
    _footer = TextEditingController(text: P.footer);
    _email = TextEditingController(text: P.email);
    _site = TextEditingController(text: P.site);
  }

  @override
  void dispose() {
    _title.dispose();
    _footer.dispose();
    _email.dispose();
    _site.dispose();
    super.dispose();
  }

  Future<void> _pickFont(String f) async {
    if (_fontBusy.isNotEmpty) return;
    if (kBundled.contains(f) || P.fontsOk.contains(f)) {
      P.font = f;
      P.save();
      setState(() {});
      return;
    }
    setState(() => _fontBusy = f);
    try {
      final r = await http
          .get(Uri.parse(
              'https://fonts.googleapis.com/css2?family=${f.replaceAll(' ', '+')}'))
          .timeout(const Duration(seconds: 15));
      if (r.statusCode != 200) throw Exception('http');
      await GoogleFonts.pendingFonts([GoogleFonts.getFont(f)])
          .timeout(const Duration(seconds: 40));
      P.fontsOk.add(f);
      P.font = f;
      P.save();
      if (mounted) toast(context, 'فونت دانلود و ذخیره شد');
    } catch (_) {
      if (mounted) {
        toast(context,
            'دانلود فونت انجام نشد. اینترنت یا فیلتر بودن Google Fonts را بررسی کن (یک بار با VPN).');
      }
    } finally {
      if (mounted) setState(() => _fontBusy = '');
    }
  }

  Future<void> _editServer([int? i]) async {
    final s = i == null ? Srv('', '', '') : P.servers[i];
    final n = TextEditingController(text: s.name);
    final u = TextEditingController(text: s.url.isEmpty ? 'https://' : s.url);
    final k = TextEditingController(text: s.key);
    final ok = await showDialog<bool>(
      context: context,
      builder: (dc) => AlertDialog(
        title: Text(i == null ? 'افزودن حساب' : 'ویرایش حساب'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: n,
                decoration: const InputDecoration(labelText: 'نام (مثلاً حساب ۲)'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: u,
                textDirection: TextDirection.ltr,
                decoration: const InputDecoration(labelText: 'آدرس Worker'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: k,
                textDirection: TextDirection.ltr,
                obscureText: true,
                decoration:
                    const InputDecoration(labelText: 'کلید ادمین (ADMIN_KEY)'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(dc, false),
              child: const Text('انصراف')),
          TextButton(
              onPressed: () => Navigator.pop(dc, true),
              child: const Text('ذخیره')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() {
      s.name = n.text.trim().isEmpty ? 'حساب' : n.text.trim();
      s.url = u.text.trim();
      s.key = k.text.trim();
      if (i == null) P.servers.add(s);
      P.save();
    });
  }

  Future<void> _deleteServer(int i) async {
    if (P.servers.length <= 1) {
      toast(context, 'حداقل یک حساب باید بماند');
      return;
    }
    if (!await confirm(context, 'این حساب از برنامه حذف شود؟', ok: 'حذف')) {
      return;
    }
    setState(() {
      P.servers.removeAt(i);
      if (P.idx >= P.servers.length) P.idx = 0;
      P.save();
    });
  }

  Future<void> _test(Srv s) async {
    final base = s.url.trim().replaceAll(RegExp(r'/+$'), '');
    var res = '';
    try {
      final r = await http
          .get(Uri.parse(base))
          .timeout(const Duration(seconds: 15));
      res = 'سرور: پاسخ داد ✓ (${r.statusCode})\n';
    } catch (_) {
      if (mounted) {
        await infoDialog(context,
            'سرور پاسخ نداد ✗\nآدرس، اینترنت یا فیلتر بودن workers.dev را بررسی کن.');
      }
      return;
    }
    try {
      await adminCall('list', {}, srv: s);
      res += 'کلید ادمین: درست ✓';
    } catch (e) {
      res += 'کلید ادمین: ${errText(e)}';
    }
    if (mounted) await infoDialog(context, res);
  }

  Widget _h(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 12, 4, 8),
        child: Text(t,
            style: TextStyle(
                fontSize: 15, fontWeight: FontWeight.w800, color: col(0))),
      );

  Widget _fontTile(String f) {
    final sel = P.font == f;
    final saved = kBundled.contains(f) || P.fontsOk.contains(f);
    final busy = _fontBusy == f;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      leading: Icon(
        sel ? Icons.check_circle_rounded : Icons.circle_outlined,
        color: col(0),
      ),
      title: Text(f == kDefaultFont ? 'Sahel (پیش‌فرض)' : f,
          textDirection: TextDirection.ltr),
      trailing: busy
          ? const SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2))
          : Icon(
              saved ? Icons.download_done_rounded : Icons.cloud_download_outlined,
              size: 20,
              color: mutedColor(),
            ),
      onTap: () => _pickFont(f),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
      children: [
        _h('حساب‌های Cloudflare (سرورها)'),
        box(
          Column(
            children: [
              for (var i = 0; i < P.servers.length; i++)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(
                    i == P.idx
                        ? Icons.check_circle_rounded
                        : Icons.circle_outlined,
                    color: col(0),
                  ),
                  title: Text(P.servers[i].name),
                  subtitle: Text(
                    '${P.servers[i].url}\n${P.servers[i].key.isEmpty ? 'کلید وارد نشده' : 'کلید وارد شده'}',
                    textDirection: TextDirection.ltr,
                    style: const TextStyle(fontSize: 12),
                  ),
                  isThreeLine: true,
                  onTap: () => setState(() {
                    P.idx = i;
                    P.save();
                  }),
                  trailing: PopupMenuButton<String>(
                    onSelected: (v) {
                      if (v == 'edit') _editServer(i);
                      if (v == 'test') _test(P.servers[i]);
                      if (v == 'del') _deleteServer(i);
                    },
                    itemBuilder: (c) => const [
                      PopupMenuItem(value: 'edit', child: Text('ویرایش')),
                      PopupMenuItem(value: 'test', child: Text('تست اتصال')),
                      PopupMenuItem(value: 'del', child: Text('حذف')),
                    ],
                  ),
                ),
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton.icon(
                  onPressed: () => _editServer(),
                  icon: const Icon(Icons.add_rounded),
                  label: const Text('افزودن حساب'),
                ),
              ),
            ],
          ),
        ),
        _h(P.dark ? 'قالب آماده (تم تیره)' : 'قالب آماده (تم روشن)'),
        box(
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final p in kPresets)
                ActionChip(
                  avatar: CircleAvatar(
                      radius: 8, backgroundColor: Color(p.c[0])),
                  label: Text(p.name),
                  onPressed: () {
                    P.colors = List<int>.from(p.c);
                    P.save();
                    setState(() {});
                  },
                ),
            ],
          ),
        ),
        _h('رنگ‌ها'),
        box(
          Column(
            children: [
              for (var i = 0; i < kSlots.length; i++)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: col(i),
                      shape: BoxShape.circle,
                      border: Border.all(color: Colors.black26),
                    ),
                  ),
                  title: Text(kSlots[i]),
                  subtitle: Text('#${_hex(col(i))}',
                      textDirection: TextDirection.ltr),
                  trailing: const Icon(Icons.edit_rounded),
                  onTap: () async {
                    final c = await pickColor(context, col(i));
                    if (c != null) {
                      final l = List<int>.from(P.colors);
                      l[i] = c.value;
                      P.colors = l;
                      P.save();
                      setState(() {});
                    }
                  },
                ),
            ],
          ),
        ),
        _h('فونت'),
        box(
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Sahel و Vazirmatn داخل برنامه هستند. هر فونت دیگر را که انتخاب کنی یک بار از Google Fonts دانلود و روی همین دستگاه ذخیره می‌شود و دفعه‌ی بعد بدون اینترنت هم می‌ماند.',
                style: TextStyle(color: mutedColor(), fontSize: 12.5),
              ),
              const SizedBox(height: 8),
              for (final f in kBundled) _fontTile(f),
              for (final f in kGoogleFonts) _fontTile(f),
              const SizedBox(height: 6),
              const Text('نمونه: ۱۲۳۴۵ — نوبت‌دهی ESMAIRO Time',
                  style: TextStyle(fontSize: 16)),
            ],
          ),
        ),
        _h('شکل و اندازه'),
        box(
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('گردی گوشه‌ها: ${P.radius.round()}'),
              Slider(
                value: P.radius,
                min: 6,
                max: 32,
                divisions: 26,
                onChanged: (v) {
                  P.radius = v;
                  P.save();
                  setState(() {});
                },
              ),
              Text('اندازه‌ی نوشته‌ها: ${P.fontScale.toStringAsFixed(2)}'),
              Slider(
                value: P.fontScale,
                min: 0.85,
                max: 1.4,
                divisions: 11,
                onChanged: (v) {
                  P.fontScale = v;
                  P.save();
                  setState(() {});
                },
              ),
            ],
          ),
        ),
        _h('نام و اطلاعات برند'),
        box(
          Column(
            children: [
              TextField(
                controller: _title,
                decoration: const InputDecoration(
                    labelText: 'نام برنامه (داخل برنامه، بالای صفحه)'),
                onChanged: (v) {
                  P.appTitle = v;
                  P.save();
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _footer,
                decoration: const InputDecoration(
                    labelText: 'متن پایین صفحه (مثلاً قدرت گرفته از SEN)'),
                onChanged: (v) {
                  P.footer = v;
                  P.save();
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _email,
                textDirection: TextDirection.ltr,
                decoration: const InputDecoration(labelText: 'ایمیل'),
                onChanged: (v) {
                  P.email = v;
                  P.save();
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _site,
                textDirection: TextDirection.ltr,
                decoration: const InputDecoration(labelText: 'آدرس سایت'),
                onChanged: (v) {
                  P.site = v;
                  P.save();
                },
              ),
              const SizedBox(height: 10),
              Text(
                'نام زیر آیکن برنامه در گوشی و ویندوز ثابت است و از داخل برنامه عوض نمی‌شود.',
                style: TextStyle(color: mutedColor(), fontSize: 12.5),
              ),
            ],
          ),
        ),
        _h('پیش‌نمایش'),
        box(
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(P.appTitle,
                  style: const TextStyle(
                      fontSize: 17, fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              if (P.footer.isNotEmpty) Text(P.footer),
              if (P.email.isNotEmpty)
                TextButton.icon(
                  onPressed: () => copy(context, P.email),
                  icon: const Icon(Icons.email_outlined),
                  label: Text(P.email, textDirection: TextDirection.ltr),
                ),
              if (P.site.isNotEmpty)
                TextButton.icon(
                  onPressed: () => copy(context, P.site),
                  icon: const Icon(Icons.language_rounded),
                  label: Text(P.site, textDirection: TextDirection.ltr),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
