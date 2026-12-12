import 'package:flutter/foundation.dart';

// ===== تنظیم قیمت‌ها و پلن‌ها =====
// ظرفیت، شیفت، قیمت و اسم پایه و حرفه‌ای از سرور (اپ ادمین) گرفته می‌شود و روی این مقدارها می‌نشیند.
// مقدارهای زیر فقط پیش‌فرض هستند (وقتی سرور در دسترس نیست).
// سه پلن: رایگان، پایه، حرفه‌ای.

/// مقدارهایی که از سرور می‌آیند
class PlanOverride {
  const PlanOverride({
    this.staff,
    this.shifts,
    this.monthly,
    this.usdt,
    this.names = const <String, String>{},
  });
  final int? staff;
  final int? shifts;
  final int? monthly;
  final double? usdt;
  final Map<String, String> names;
}

final Map<String, PlanOverride> _overrides = <String, PlanOverride>{};

/// Rebuilds active app screens whenever server-controlled plan values change.
final ValueNotifier<int> planInfoRevision = ValueNotifier<int>(0);

int? _toInt(dynamic v) {
  if (v is num) return v.toInt();
  return int.tryParse('$v'.trim());
}

double? _toDouble(dynamic v) {
  if (v is num) return v.toDouble();
  return double.tryParse('$v'.trim());
}

/// پاسخ سرور (plan_info) را روی پلن‌ها اعمال می‌کند
void applyPlanInfo(Map<String, dynamic> data) {
  for (final k in const <String>['basic', 'pro']) {
    final m = data[k];
    if (m is! Map) continue;
    final staff = _toInt(m['staff']);
    final shifts = _toInt(m['shifts']);
    final irt = _toInt(m['irt']);
    final usdt = _toDouble(m['usdt']);
    final names = <String, String>{};
    for (final l in const <String>['fa', 'en', 'ar']) {
      final s = '${m['name_$l'] ?? ''}'.trim();
      if (s.isNotEmpty) names[l] = s;
    }
    _overrides[k] = PlanOverride(
      staff: (staff != null && staff >= 1) ? staff : null,
      shifts: (shifts != null && shifts >= 1) ? shifts : null,
      monthly: (irt != null && irt >= 0) ? irt : null,
      usdt: (usdt != null && usdt >= 0) ? usdt : null,
      names: names,
    );
  }
  planInfoRevision.value++;
}

/// اسمی که ادمین برای پلن گذاشته (اگر نگذاشته باشد null)
String? planNameOverride(String key, String lang) {
  final s = _overrides[key]?.names[lang];
  return (s == null || s.isEmpty) ? null : s;
}

class PlanDef {
  const PlanDef({
    required this.key,
    required int monthly,
    required this.oneTime,
    required int maxBarbers,
    required int maxShifts,
    required this.features,
    double usdtMonthly = 0.0,
  })  : _monthly = monthly,
        _maxBarbers = maxBarbers,
        _maxShifts = maxShifts,
        _usdtMonthly = usdtMonthly;

  /// free | basic | pro  (special فقط برای کاربران قدیمی روی سرور می‌ماند)
  final String key;
  final int _monthly;
  final int _maxBarbers;
  final int _maxShifts;
  final double _usdtMonthly;

  /// قیمت یک ماه به تومان (۰ یعنی رایگان)
  int get monthly => _overrides[key]?.monthly ?? _monthly;

  /// قیمت خرید یک‌باره (دیگر استفاده نمی‌شود؛ برای سازگاری می‌ماند)
  final int oneTime;

  /// سقف پرسنل
  int get maxBarbers => _overrides[key]?.staff ?? _maxBarbers;

  /// سقف شیفت کاری هر نفر در روز
  int get maxShifts => _overrides[key]?.shifts ?? _maxShifts;

  /// کلید متن ویژگی‌ها (در strings_s5.dart). برای پلن رایگان کلیدها در free_plan.dart هستند
  final List<String> features;

  /// قیمت یک ماه به تتر (اعشاری). ۰ یعنی با تتر فروخته نمی‌شود
  double get usdtMonthly => _overrides[key]?.usdt ?? _usdtMonthly;

  /// پرداخت آنلاین (تتر) فعال است؟
  bool get autoPay => usdtMonthly > 0;

  /// پرداخت کارت‌به‌کارت (دیگر استفاده نمی‌شود)
  bool get cardPay => autoPay && monthly > 0;

  /// پلن رایگان؟
  bool get isFree => key == 'free';
}

/// مدت پلن رایگان (روز) و سقف نوبت روزانه. فقط نمایشی؛ سرور (Config) تعیین‌کننده است
const int kFreeDays = 30;
const int kFreeMaxBookingsPerDay = 10;

const PlanDef _free = PlanDef(
  key: 'free',
  monthly: 0,
  oneTime: 0,
  maxBarbers: 1,
  maxShifts: 1,
  features: <String>[
    'f_staff',
    'f_shift',
    'f_cap',
    'f_window',
    'f_book',
    'f_cleanup',
  ],
);

const PlanDef _basic = PlanDef(
  key: 'basic',
  monthly: 199000,
  oneTime: 0,
  usdtMonthly: 1.49,
  maxBarbers: 2,
  maxShifts: 2,
  features: <String>[
    'pl_f_barbers',
    'pl_f_shifts',
    'pl_f_booking',
    'pl_f_biz',
    'pl_f_ads_paid',
    'pl_f_cleanup7',
  ],
);

const PlanDef _pro = PlanDef(
  key: 'pro',
  monthly: 499000,
  oneTime: 0,
  usdtMonthly: 3.99,
  maxBarbers: 15,
  maxShifts: 3,
  features: <String>[
    'pl_f_barbers',
    'pl_f_shifts',
    'pl_f_booking',
    'pl_f_biz',
    'pl_f_store_pro',
    'pl_f_ads_paid',
    'pl_f_cleanup14',
  ],
);

/// فقط برای کاربران قدیمی که هنوز روی سرور پلن ویژه دارند. فروخته نمی‌شود.
const PlanDef _special = PlanDef(
  key: 'special',
  monthly: 0,
  oneTime: 0,
  maxBarbers: 30,
  maxShifts: 5,
  features: <String>[
    'pl_f_barbers',
    'pl_f_shifts',
    'pl_f_booking',
    'pl_f_photo',
    'pl_f_theme',
    'pl_f_winback',
    'pl_f_store_sp',
    'pl_f_ads_free',
    'pl_f_ownsheet',
    'pl_f_backup',
    'pl_f_cleanup30',
  ],
);

/// پلن‌های پولی که در صفحهٔ خرید نشان داده می‌شوند (رایگان در آن نیست)
const List<PlanDef> kPlans = <PlanDef>[_basic, _pro];

/// پلن رایگان
const PlanDef kFreePlan = _free;

/// پلن‌هایی که هنگام ثبت‌نام نشان داده می‌شوند (رایگان اول)
const List<PlanDef> kSignupPlans = <PlanDef>[_free, _basic, _pro];

/// همه‌ی پلن‌ها (برای جست‌وجو با کلید؛ شامل ویژه‌ی قدیمی)
const List<PlanDef> kAllPlans = <PlanDef>[_free, _basic, _pro, _special];

/// سقفِ شیفتِ یک پلن (برای ویرایشگر شیفت‌ها)
int shiftCapForPlan(String planKey) {
  if (planKey == 'personal') return 5;
  for (final p in kAllPlans) {
    if (p.key == planKey) return p.maxShifts;
  }
  return 3;
}

/// مدت‌های قابل خرید (ماه)
const List<int> kMonthOptions = <int>[1, 3, 6, 9, 12];

/// درصد تخفیف هر مدت
const Map<int, int> kDiscountPercent = <int, int>{
  1: 0,
  3: 10,
  6: 15,
  9: 20,
  12: 25,
};

/// ایمیل توسعه‌دهنده (برای سازگاری با فایل‌های دیگر می‌ماند؛ در صفحه‌های خرید نمایش داده نمی‌شود)
const String kSupportEmail = 'EFMFIB.1373@gmail.com';

/// راه ارتباط برای خرید (قدیمی؛ برای سازگاری با فایل‌های دیگر می‌ماند)
const String kPayContact = '';

/// قیمت نهایی (تومان) برای یک پلن ماهانه و تعداد ماه، گرد شده به هزار تومان
int planTotal(PlanDef p, int months) {
  final d = kDiscountPercent[months] ?? 0;
  final raw = p.monthly * months * (100 - d) ~/ 100;
  return (raw ~/ 1000) * 1000;
}

/// قیمت نهایی (تتر، با دو رقم اعشار). سرور هم دقیقاً همین فرمول را دارد.
double planTotalUsdt(PlanDef p, int months) {
  final d = kDiscountPercent[months] ?? 0;
  final cents = (p.usdtMonthly * months * (100 - d)).round();
  final v = cents / 100;
  return v < 0.01 ? 0.01 : v;
}
