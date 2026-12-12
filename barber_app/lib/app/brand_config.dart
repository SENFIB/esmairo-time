import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'config.dart';

/// Public brand strings served by the existing Worker. No admin credentials are used here.
class BrandConfig extends ChangeNotifier {
  BrandConfig._();
  static final BrandConfig instance = BrandConfig._();
  static const _storeKey = 'remote_brand_config_v1';
  Map<String, String> _values = {};
  bool _loading = false;
  Timer? _timer;

  String get contact => (_values['contact'] ?? '').trim();
  String get site => (_values['site'] ?? '').trim();

  String brand(String lang, String fallback) =>
      _pick('brand${lang == 'fa' ? '' : lang == 'en' ? 'En' : 'Ar'}', fallback);
  String power(String lang, String fallback) =>
      _pick('power${lang == 'fa' ? '' : lang == 'en' ? 'En' : 'Ar'}', fallback);
  String poweredBy(String lang, String fallback) => _pick(
        'poweredBy${lang == 'fa' ? '' : lang == 'en' ? 'En' : 'Ar'}',
        fallback,
      );
  String _pick(String key, String fallback) {
    final specific = (_values[key] ?? '').trim();
    if (specific.isNotEmpty) return specific;
    final faKey = key.endsWith('En') ? key.substring(0, key.length - 2) : key.endsWith('Ar') ? key.substring(0, key.length - 2) : key;
    final fa = (_values[faKey] ?? '').trim();
    return fa.isNotEmpty ? fa : fallback;
  }

  Future<void> load() async {
    if (_loading) return;
    _loading = true;
    try {
      final prefs = await SharedPreferences.getInstance();
      final cached = prefs.getString(_storeKey);
      if (cached != null) {
        final v = jsonDecode(cached);
        if (v is Map) _values = v.map((k, v) => MapEntry('$k', '$v'));
        notifyListeners();
      }
      final response = await http.get(Uri.parse('$kGateUrl/config')).timeout(const Duration(seconds: 3));
      if (response.statusCode == 200) {
        final decoded = jsonDecode(utf8.decode(response.bodyBytes));
        final config = decoded is Map ? decoded['config'] : null;
        if (config is Map) {
          _values = config.map((k, v) => MapEntry('$k', '$v'));
          await prefs.setString(_storeKey, jsonEncode(_values));
          notifyListeners();
        }
      }
    } catch (_) {
      // Keep the last known or built-in brand when offline.
    } finally {
      _loading = false;
      _timer ??= Timer.periodic(const Duration(minutes: 1), (_) => _refreshOnline());
    }
  }

  Future<void> _refreshOnline() async {
    if (_loading) return;
    _loading = true;
    try {
      final response = await http.get(Uri.parse('$kGateUrl/config')).timeout(const Duration(seconds: 3));
      if (response.statusCode != 200) return;
      final decoded = jsonDecode(utf8.decode(response.bodyBytes));
      final config = decoded is Map ? decoded['config'] : null;
      if (config is! Map) return;
      final next = config.map((k, v) => MapEntry('$k', '$v'));
      if (mapEquals(_values, next)) return;
      _values = next;
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_storeKey, jsonEncode(_values));
      notifyListeners();
    } catch (_) {
      // Preserve the last known brand through network interruptions.
    } finally {
      _loading = false;
    }
  }
}
