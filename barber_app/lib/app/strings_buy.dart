import 'package:barber_core/barber_core.dart';
import 'plans_config.dart';

/// مهلتی که به مشتری گفته می‌شود (ساعت). اگر وعده‌ات فرق دارد فقط همین عدد را عوض کن
const int kBuyWaitHours = 24;

/// متن‌های خرید (ایمیل برای فارسی، تتر برای بقیه) و صفحه‌ی «در حال آماده‌سازی»
class BuyT {
  const BuyT(this.lang);
  final String lang;

  int get _i => lang == 'en' ? 1 : (lang == 'ar' ? 2 : 0);

  bool has(String k) => _d.containsKey(k);

  String t(String k, [Map<String, dynamic>? a]) {
    final v = _d[k];
    if (v == null) return k;
    var s = v[_i];
    a?.forEach((key, val) {
      s = s.replaceAll('{$key}', '$val');
    });
    return s;
  }

  String error(ApiException e) => has('err_${e.code}') ? t('err_${e.code}') : '';

  static String _faPlan(String key) {
    final o = planNameOverride(key, 'fa');
    if (o != null && o.isNotEmpty) return o;
    switch (key) {
      case 'basic':
        return 'پایه';
      case 'pro':
        return 'حرفه‌ای';
      case 'special':
        return 'ویژه';
    }
    return key;
  }

  /// موضوع و متن ایمیل: همیشه فارسی
  static String mailSubject(String planKey, int months) =>
      'درخواست خرید پلن ${_faPlan(planKey)} - $months ماهه';

  static String mailText({
    required String planKey,
    required int months,
    required String shopName,
    required String phone,
    required String email,
    required String price,
  }) =>
      'سلام،\n'
      'می‌خواهم پلن ${_faPlan(planKey)} را برای $months ماه بخرم.\n\n'
      'نام کسب‌وکار: $shopName\n'
      'شماره موبایل: $phone\n'
      'ایمیل: $email\n'
      '${price.isEmpty ? '' : 'مبلغ: $price\n'}';

  static const Map<String, List<String>> _d = {
    'title': ['خرید پلن', 'Buy a plan', 'شراء باقة'],
    'f_email': ['ایمیل شما', 'Your email', 'بريدك الإلكتروني'],
    'f_phone': ['شماره موبایل', 'Mobile number', 'رقم الجوال'],
    'f_shop': ['نام کسب‌وکار', 'Business name', 'اسم النشاط التجاري'],
    'email_hint': [
      'کد فعال‌سازی به همین ایمیل ارسال می‌شود. ایمیل را درست و کامل بنویسید.',
      'The activation code is sent to this email. Type it carefully.',
      'يُرسل رمز التفعيل إلى هذا البريد. اكتبه بدقة.'
    ],
    'period': ['مدت اشتراک', 'Subscription period', 'مدة الاشتراك'],
    'total': ['مبلغ کل', 'Total', 'الإجمالي'],
    'toman': ['تومان', 'Toman', 'تومان'],
    'ready_title': [
      'متنی که برای ما ارسال می‌شود',
      'The message we will receive',
      'الرسالة التي سنستلمها'
    ],
    'send_btn': [
      'ارسال درخواست خرید',
      'Send purchase request',
      'إرسال طلب الشراء'
    ],
    'go_pay': ['ادامه به پرداخت', 'Continue to payment', 'المتابعة إلى الدفع'],
    'cont': ['ادامه', 'Continue', 'متابعة'],
    'done': ['باشه', 'OK', 'حسناً'],
    'need_email': [
      'یک ایمیل معتبر وارد کنید',
      'Enter a valid email',
      'أدخل بريداً إلكترونياً صالحاً'
    ],
    'need_phone': [
      'شماره موبایل را وارد کنید',
      'Enter the mobile number',
      'أدخل رقم الجوال'
    ],
    'need_shop': [
      'نام کسب‌وکار را وارد کنید',
      'Enter the business name',
      'أدخل اسم النشاط التجاري'
    ],
    'mail_sent': [
      'درخواست شما ثبت شد ✅\nبه ایمیل {e} پیام می‌دهیم و روش پرداخت را همان‌جا هماهنگ می‌کنیم. بعد از پرداخت، کد فعال‌سازی به همان ایمیل ارسال می‌شود. پوشه‌ی اسپم را هم نگاه کنید.',
      'Your request was recorded ✅\nWe will message {e} and arrange payment there. After payment, the activation code is sent to the same email. Check your spam folder too.',
      'تم تسجيل طلبك ✅\nسنراسل {e} وننسق الدفع هناك. بعد الدفع يُرسل رمز التفعيل إلى البريد نفسه. تحقق من البريد المزعج أيضاً.'
    ],
    'paid_wait': [
      'کد فعال‌سازی شما در حال آماده‌سازی است و حداکثر تا {h} ساعت دیگر به ایمیل {e} ارسال می‌شود. پوشه‌ی اسپم را هم نگاه کنید.\nشناسه‌ی سفارش: {id}\nبعد از دریافت کد، در برنامه گزینه‌ی «کد فعال‌سازی» را بزنید و کد را بچسبانید.',
      'Your activation code is being prepared and will be sent to {e} within {h} hours. Check your spam folder too.\nOrder ID: {id}\nWhen it arrives, tap “Activation code” in the app and paste it.',
      'يجري تجهيز رمز التفعيل وسيُرسل إلى {e} خلال {h} ساعة. تحقق من البريد المزعج أيضاً.\nرقم الطلب: {id}\nعند وصوله اضغط «رمز التفعيل» في التطبيق والصقه.'
    ],
    'err_BAD_EMAIL': [
      'ایمیل معتبر نیست',
      'The email is not valid',
      'البريد الإلكتروني غير صالح'
    ],
    'err_MAIL_LIMIT': [
      'در ۲۴ ساعت گذشته از این ایمیل یا این دستگاه درخواست ثبت شده است. بعداً دوباره امتحان کنید.',
      'A request from this email or device was already recorded in the last 24 hours. Try again later.',
      'تم تسجيل طلب من هذا البريد أو الجهاز خلال 24 ساعة. حاول لاحقاً.'
    ],
    'err_MAIL_FAIL': [
      'ارسال انجام نشد. دوباره امتحان کنید',
      'Sending failed. Try again',
      'فشل الإرسال. حاول مجدداً'
    ],
  };
}
