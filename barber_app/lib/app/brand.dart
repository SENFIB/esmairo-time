import 'package:flutter/material.dart';
import 'brand_config.dart';

/// نام نمایشی برنامه
const String kAppName = 'ESMAIRO';
const Color kBrandViolet = Color(0xFF7C3AED);
const Color kBrandPink = Color(0xFFEC4899);
const LinearGradient kBrandGradient = LinearGradient(
  begin: Alignment.topLeft,
  end: Alignment.bottomRight,
  colors: [kBrandViolet, kBrandPink],
);

/// اسم برنامه به سه زبان
String appNameFor(String lang) {
  final fallback = switch (lang) {
    'fa' => 'اِسمایرو',
    'ar' => 'إسمايرو',
    _ => kAppName,
  };
  return BrandConfig.instance.brand(lang, fallback);
}

/// برچسب ثابت برنامه + نامی که مدیر از پنل تنظیم می‌کند.
String poweredByLine(String lang) {
  final fallbackName = switch (lang) {
    'en' => 'Esmail',
    'ar' => 'إسماعيل',
    _ => 'اسماعیل',
  };
  var name = BrandConfig.instance.poweredBy(lang, fallbackName).trim();
  final oldPrefix = switch (lang) {
    'en' => RegExp(r'^\s*powered\s+by\s*', caseSensitive: false),
    'ar' => RegExp(r'^\s*بدعم\s*'),
    _ => RegExp(r'^\s*قدرت[‌\s-]*گرفته\s+از\s*'),
  };
  name = name.replaceFirst(oldPrefix, '').trim();
  if (name.isEmpty) name = fallbackName;
  final prefix = switch (lang) {
    'en' => 'Powered by',
    'ar' => 'بدعم',
    _ => 'قدرت‌گرفته از',
  };
  return '$prefix $name';
}

/// لوگوی خودت (barber_app/assets/logo.png)
class EsmairoMark extends StatelessWidget {
  final double size;
  final bool tile;
  const EsmairoMark({super.key, this.size = 64, this.tile = true});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Image.asset(
        'assets/logo.png',
        fit: BoxFit.contain,
        filterQuality: FilterQuality.high,
        errorBuilder: (_, __, ___) =>
            Icon(Icons.content_cut_rounded, size: size * 0.6),
      ),
    );
  }
}

/// لوگو + اسم برنامه
class EsmairoLogo extends StatelessWidget {
  final double size;
  final bool showName;
  const EsmairoLogo({super.key, this.size = 88, this.showName = true});

  @override
  Widget build(BuildContext context) {
    final lang = Localizations.maybeLocaleOf(context)?.languageCode ?? 'en';
    final latin = lang != 'fa' && lang != 'ar';
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        EsmairoMark(size: size),
        if (showName) ...[
          SizedBox(height: size * 0.16),
          ShaderMask(
            blendMode: BlendMode.srcIn,
            shaderCallback: (b) => kBrandGradient.createShader(b),
            child: Text(
              appNameFor(lang),
              textDirection: latin ? TextDirection.ltr : null,
              style: TextStyle(
                fontSize: size * 0.30,
                fontWeight: FontWeight.w700,
                letterSpacing: latin ? size * 0.06 : 0,
                color: Colors.white,
              ),
            ),
          ),
        ],
      ],
    );
  }
}
