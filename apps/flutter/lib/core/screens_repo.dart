import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;
import 'package:meera_screens/meera_screens.dart';

/// Loads the bundled screen definitions (`assets/screens/*.json`) once per
/// session and caches the parsed result.
///
/// The same schema is what a remote `/v1/screens/<name>` endpoint would return
/// in the future; today the JSON ships inside the APK so the app works offline.
class MfScreensRepo {
  MfScreensRepo._();

  static final Map<String, Future<MfScreenSpec>> _cache = {};

  static Future<MfScreenSpec> load(String name) {
    return _cache.putIfAbsent(name, () async {
      final raw = await rootBundle.loadString('assets/screens/$name.json');
      final decoded = jsonDecode(raw);
      if (decoded is! Map) {
        throw const FormatException('Screen definition must be a JSON object');
      }
      return MfScreenSpec.fromJson(decoded.cast<String, dynamic>());
    });
  }

  /// Drops cached definitions (used by tests and pull-to-refresh).
  static void clear() => _cache.clear();
}
