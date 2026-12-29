import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;

import 'geo.dart';
import 'place.dart';

/// One upazila (or city thana) inside a district.
class BdUpazila {
  const BdUpazila({
    required this.en,
    required this.bn,
    required this.lat,
    required this.lng,
    this.isThana = false,
    this.aliases = const <String>[],
  });

  final String en;
  final String bn;
  final double lat;
  final double lng;
  final bool isThana;
  final List<String> aliases;

  String name(bool isBn) => isBn ? bn : en;
  String get kind => isThana ? 'thana' : 'upazila';

  factory BdUpazila.fromJson(Map<String, dynamic> j) => BdUpazila(
        en: (j['en'] ?? '').toString(),
        bn: (j['bn'] ?? '').toString(),
        lat: (j['lat'] as num?)?.toDouble() ?? 0,
        lng: (j['lng'] as num?)?.toDouble() ?? 0,
        isThana: j['type'] == 'thana',
        aliases: _aliases(j['aliases']),
      );
}

/// One district inside a division.
class BdDistrict {
  const BdDistrict({
    required this.en,
    required this.bn,
    required this.lat,
    required this.lng,
    required this.upazilas,
    this.aliases = const <String>[],
  });

  final String en;
  final String bn;
  final double lat;
  final double lng;
  final List<BdUpazila> upazilas;
  final List<String> aliases;

  String name(bool isBn) => isBn ? bn : en;

  factory BdDistrict.fromJson(Map<String, dynamic> j) => BdDistrict(
        en: (j['en'] ?? '').toString(),
        bn: (j['bn'] ?? '').toString(),
        lat: (j['lat'] as num?)?.toDouble() ?? 0,
        lng: (j['lng'] as num?)?.toDouble() ?? 0,
        aliases: _aliases(j['aliases']),
        upazilas: (j['upazilas'] as List? ?? const [])
            .whereType<Map>()
            .map((e) => BdUpazila.fromJson(e.cast<String, dynamic>()))
            .toList(growable: false),
      );
}

/// One of Bangladesh's divisions.
class BdDivision {
  const BdDivision({
    required this.en,
    required this.bn,
    required this.lat,
    required this.lng,
    required this.districts,
    this.aliases = const <String>[],
  });

  final String en;
  final String bn;
  final double lat;
  final double lng;
  final List<BdDistrict> districts;
  final List<String> aliases;

  String name(bool isBn) => isBn ? bn : en;

  factory BdDivision.fromJson(Map<String, dynamic> j) => BdDivision(
        en: (j['en'] ?? '').toString(),
        bn: (j['bn'] ?? '').toString(),
        lat: (j['lat'] as num?)?.toDouble() ?? 0,
        lng: (j['lng'] as num?)?.toDouble() ?? 0,
        aliases: _aliases(j['aliases']),
        districts: (j['districts'] as List? ?? const [])
            .whereType<Map>()
            .map((e) => BdDistrict.fromJson(e.cast<String, dynamic>()))
            .toList(growable: false),
      );
}

List<String> _aliases(Object? raw) =>
    raw is List ? raw.map((e) => e.toString()).where((e) => e.trim().isNotEmpty).toList(growable: false) : const <String>[];

/// Complete Bangladesh administrative hierarchy (8 divisions → 64 districts →
/// upazilas / city thanas) bundled with the app for offline browse and search.
class BdLocations {
  const BdLocations({required this.divisions});

  final List<BdDivision> divisions;

  static const String assetPath = 'assets/data/bd_locations.json';

  factory BdLocations.fromJson(Map<String, dynamic> j) => BdLocations(
        divisions: (j['divisions'] as List? ?? const [])
            .whereType<Map>()
            .map((e) => BdDivision.fromJson(e.cast<String, dynamic>()))
            .toList(growable: false),
      );

  static BdLocations? _cached;

  /// Seeds the in-memory cache (used by tests to avoid asset I/O).
  static void prime(BdLocations loc) => _cached = loc;

  /// Loads the bundled dataset once per app run.
  static Future<BdLocations> load() async {
    final cached = _cached;
    if (cached != null) return cached;
    final raw = await rootBundle.loadString(assetPath);
    final parsed = BdLocations.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    _cached = parsed;
    return parsed;
  }

  int get districtCount => divisions.fold(0, (sum, d) => sum + d.districts.length);
  int get upazilaCount => divisions.fold(0, (sum, d) => sum + d.districts.fold(0, (s, di) => s + di.upazilas.length));

  MfPlace divisionPlace(BdDivision d, {required bool isBn}) => MfPlace(
        name: d.name(isBn),
        label: '${d.name(isBn)}, ${isBn ? 'বাংলাদেশ' : 'Bangladesh'}',
        lat: d.lat,
        lng: d.lng,
        kind: 'division',
        source: 'search',
      );

  MfPlace districtPlace(BdDivision dv, BdDistrict d, {required bool isBn}) => MfPlace(
        name: d.name(isBn),
        label: '${d.name(isBn)}, ${dv.name(isBn)}',
        lat: d.lat,
        lng: d.lng,
        kind: 'district',
        source: 'search',
      );

  MfPlace upazilaPlace(BdDivision dv, BdDistrict d, BdUpazila u, {required bool isBn}) => MfPlace(
        name: u.name(isBn),
        label: '${u.name(isBn)}, ${d.name(isBn)}, ${dv.name(isBn)}',
        lat: u.lat,
        lng: u.lng,
        kind: u.kind,
        source: 'search',
      );

  static bool _matches(String query, String name, List<String> aliases, String bn) {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return false;
    if (name.toLowerCase().contains(q) || bn.contains(query.trim())) return true;
    for (final a in aliases) {
      if (a.toLowerCase().contains(q)) return true;
    }
    return false;
  }

  static int _rank(String query, String name, List<String> aliases, String bn) {
    final q = query.trim().toLowerCase();
    final n = name.toLowerCase();
    if (n == q || bn == query.trim()) return 0;
    if (n.startsWith(q) || bn.startsWith(query.trim())) return 1;
    for (final a in aliases) {
      final al = a.toLowerCase();
      if (al == q) return 0;
      if (al.startsWith(q)) return 1;
    }
    return 2;
  }

  /// Searches divisions, districts and upazilas/thanas by English name, Bangla
  /// name or known alias. Prefix matches come first, then substring matches.
  List<MfPlace> search(String query, {required bool isBn, int limit = 40}) {
    final q = query.trim();
    if (q.isEmpty) return const <MfPlace>[];
    final hits = <(int, int, int, MfPlace)>[];
    var order = 0;
    for (final dv in divisions) {
      if (_matches(q, dv.en, dv.aliases, dv.bn)) {
        hits.add((_rank(q, dv.en, dv.aliases, dv.bn), 0, order++, divisionPlace(dv, isBn: isBn)));
      }
      for (final di in dv.districts) {
        if (_matches(q, di.en, di.aliases, di.bn)) {
          hits.add((_rank(q, di.en, di.aliases, di.bn), 1, order++, districtPlace(dv, di, isBn: isBn)));
        }
        for (final up in di.upazilas) {
          if (_matches(q, up.en, up.aliases, up.bn)) {
            hits.add((_rank(q, up.en, up.aliases, up.bn), 2, order++, upazilaPlace(dv, di, up, isBn: isBn)));
          }
        }
      }
    }
    // Rank first, then hierarchy level (divisions, districts, upazilas).
    hits.sort((a, b) {
      final byRank = a.$1.compareTo(b.$1);
      if (byRank != 0) return byRank;
      final byLevel = a.$2.compareTo(b.$2);
      if (byLevel != 0) return byLevel;
      return a.$3.compareTo(b.$3);
    });
    return hits.take(limit).map((e) => e.$4).toList(growable: false);
  }

  /// Closest upazila/thana place to a coordinate; used as an offline fallback
  /// when reverse geocoding is unavailable, and by map/location pickers.
  MfPlace? nearest(double lat, double lng, {required bool isBn}) {
    if (!mfInsideBangladesh(lat, lng)) return null;
    BdDivision? bestDv;
    BdDistrict? bestDi;
    BdUpazila? bestUp;
    var bestKm = double.infinity;
    for (final dv in divisions) {
      for (final di in dv.districts) {
        for (final up in di.upazilas) {
          final km = mfHaversineKm(lat, lng, up.lat, up.lng);
          if (km < bestKm) {
            bestKm = km;
            bestDv = dv;
            bestDi = di;
            bestUp = up;
          }
        }
        // District centre is useful when a district has no mapped upazilas.
        if (di.upazilas.isEmpty) {
          final km = mfHaversineKm(lat, lng, di.lat, di.lng);
          if (km < bestKm) {
            bestKm = km;
            bestDv = dv;
            bestDi = di;
            bestUp = null;
          }
        }
      }
    }
    if (bestDv == null || bestDi == null) return null;
    if (bestUp == null) return districtPlace(bestDv, bestDi, isBn: isBn);
    return upazilaPlace(bestDv, bestDi, bestUp, isBn: isBn);
  }
}
