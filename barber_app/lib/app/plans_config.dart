// ===== تنظیم قیمت‌ها و پلن‌ها =====
// هر وقت خواستید قیمت یا تخفیف را عوض کنید فقط همین فایل را ویرایش کنید.
// قیمت‌های تومانی و تتری فقط نمایشی هستند و قیمت واقعی را سرور حساب می‌کند
// (باید با Config سرور یکی باشد: price_basic_usdt و price_pro_usdt).
// سه پلن: رایگان، پایه، حرفه‌ای.

class PlanDef {
  const PlanDef({
    required this.key,
    required this.monthly,
    required this.oneTime,
    required this.maxBarbers,
    required this.maxShifts,
    required this.features,
    this.usdtMonthly = 0.0,
  });

  /// free | basic | pro  (special فقط برای کاربران قدیمی روی سرور می‌ماند)
  final String key;

  /// قیمت یک ماه به تومان (۰ یعنی رایگان)
  final int monthly;

  /// قیمت خرید یک‌باره (دیگر استفاده نمی‌شود؛ برای سازگاری می‌ماند)
  final int oneTime;

  /// سقف پرسنل (۰ یعنی نامحدود)
  final int maxBarbers;

  /// سقف شیفت کاری هر نفر در روز
  final int maxShifts;

  /// کلید متن ویژگی‌ها (در strings_s5.dart). برای پلن رایگان کلیدها در free_plan.dart هستند
  final List<String> features;

  /// قیمت یک ماه به تتر (اعشاری، مثل 1.49). ۰ یعنی با تتر فروخته نمی‌شود
  final double usdtMonthly;

  /// پرداخت آنلاین (تتر) فعال است؟
  bool get autoPay => usdtMonthly > 0;

  /// پرداخت کارت‌به‌کارت (دیگر استفاده نمی‌شود)
  bool get cardPay => autoPay && monthly > 0;

  /// پلن رایگان؟
  bool get isFree => key == 'free';
}

/// مدت پلن رایگان (روز) و سقف نوبت روزانه. فقط نمایشی؛ سرور (Config) تعیین‌کننده است:
/// free_days و free_max_bookings_per_day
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
  usdtMonthly: 1.49, // در Config سرور هم price_basic_usdt = 1.49
  maxBarbers: 1,
  maxShifts: 2,
  features: <String>[
    'pl_f_barber_one',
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
  usdtMonthly: 3.99, // در Config سرور هم price_pro_usdt = 3.99
  maxBarbers: 5,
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
  // شخصی و ویژه از اپ حذف شده، ولی کاربران قدیمی آن روی سرور هنوز هستند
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
