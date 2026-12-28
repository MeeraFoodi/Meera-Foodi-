import 'package:flutter/material.dart';

/// Parses "#RRGGBB" / "#AARRGGBB" strings into colours. Returns null for
/// null, empty or malformed input.
Color? mfHexColor(String? input) {
  if (input == null) return null;
  var value = input.trim();
  if (value.startsWith('#')) value = value.substring(1);
  if (value.length == 6) value = 'FF$value';
  if (value.length != 8) return null;
  final parsed = int.tryParse(value, radix: 16);
  if (parsed == null) return null;
  return Color(parsed);
}

double mfAsDouble(dynamic value, [double fallback = 0]) {
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value) ?? fallback;
  return fallback;
}

int mfAsInt(dynamic value, [int fallback = 0]) {
  if (value is num) return value.toInt();
  if (value is String) return int.tryParse(value) ?? fallback;
  return fallback;
}

bool mfAsBool(dynamic value, [bool fallback = false]) {
  if (value is bool) return value;
  return fallback;
}

Map<String, dynamic> mfAsMap(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return value.map((k, v) => MapEntry(k.toString(), v));
  return const <String, dynamic>{};
}

List<Map<String, dynamic>> mfAsMapList(dynamic value) {
  if (value is List) return value.map(mfAsMap).toList(growable: false);
  return const <Map<String, dynamic>>[];
}

String mfAsString(dynamic value, [String fallback = '']) {
  if (value == null) return fallback;
  return value.toString();
}

/// A navigation action embedded in a screen definition.
class MfActionSpec {
  const MfActionSpec({this.type = 'none', this.ref = '', this.params = const <String, dynamic>{}});

  final String type;
  final String ref;
  final Map<String, dynamic> params;

  static const none = MfActionSpec();

  factory MfActionSpec.fromJson(Map<String, dynamic>? json) {
    if (json == null || json.isEmpty) return none;
    return MfActionSpec(
      type: mfAsString(json['type'], 'none'),
      ref: mfAsString(json['ref']),
      params: mfAsMap(json['params']),
    );
  }

  factory MfActionSpec.module(String module, {Map<String, dynamic>? params}) =>
      MfActionSpec(type: 'module', ref: module, params: params ?? const {});

  factory MfActionSpec.screen(String screen, {Map<String, dynamic>? params}) =>
      MfActionSpec(type: 'screen', ref: screen, params: params ?? const {});

  bool get isNone => type == 'none' || (type == 'screen' && ref.isEmpty);
}

/// Visual overrides of a section (`appearance` in the JSON schema).
class MfAppearance {
  const MfAppearance({
    this.background,
    this.paddingTop = 0,
    this.paddingBottom = 0,
    this.texture = 'none',
    this.headerBand = 0,
  });

  final String? background;
  final double paddingTop;
  final double paddingBottom;
  final String texture;
  final double headerBand;

  Color? get backgroundValue => mfHexColor(background);
  bool get hasTexture => texture != 'none' && texture.isNotEmpty;

  factory MfAppearance.fromJson(Map<String, dynamic>? json) {
    if (json == null) return const MfAppearance();
    return MfAppearance(
      background: json['background']?.toString(),
      paddingTop: mfAsDouble(json['padding_top']),
      paddingBottom: mfAsDouble(json['padding_bottom']),
      texture: mfAsString(json['texture'], 'none'),
      headerBand: mfAsDouble(json['header_band']),
    );
  }
}

/// One section inside a screen definition.
class MfSectionSpec {
  const MfSectionSpec({
    required this.id,
    required this.type,
    this.variant = '',
    this.appearance = const MfAppearance(),
    this.data = const <String, dynamic>{},
    this.seeAll,
    this.lazy = false,
  });

  final String id;
  final String type;
  final String variant;
  final MfAppearance appearance;
  final Map<String, dynamic> data;
  final MfActionSpec? seeAll;
  final bool lazy;

  factory MfSectionSpec.fromJson(Map<String, dynamic> json) {
    final seeAllRaw = json['see_all'];
    return MfSectionSpec(
      id: mfAsString(json['id'], 'section'),
      type: mfAsString(json['type'], 'unknown'),
      variant: mfAsString(json['variant']),
      appearance: MfAppearance.fromJson(mfAsMap(json['appearance'])),
      data: mfAsMap(json['data']),
      seeAll: seeAllRaw is Map ? MfActionSpec.fromJson(mfAsMap(seeAllRaw)) : null,
      lazy: mfAsBool(json['lazy']),
    );
  }
}

/// A full server-driven screen definition.
///
/// The JSON envelope is `{ "data": { "screen", "version", "schema", "sections" } }`.
/// A bare `{ "screen", "sections" }` object is accepted as well so remote
/// responses from `/api/bootstrap` can be passed straight in.
class MfScreenSpec {
  const MfScreenSpec({
    required this.screen,
    this.version = 0,
    this.schema = 1,
    this.preview = false,
    this.sections = const <MfSectionSpec>[],
  });

  final String screen;
  final int version;
  final int schema;
  final bool preview;
  final List<MfSectionSpec> sections;

  factory MfScreenSpec.fromJson(Map<String, dynamic> json) {
    final data = json['data'] is Map ? mfAsMap(json['data']) : json;
    return MfScreenSpec(
      screen: mfAsString(data['screen'], 'home'),
      version: mfAsInt(data['version']),
      schema: mfAsInt(data['schema'], 1),
      preview: mfAsBool(data['preview']),
      sections: mfAsMapList(data['sections']).map(MfSectionSpec.fromJson).toList(growable: false),
    );
  }

  MfSectionSpec? find(String type) {
    for (final s in sections) {
      if (s.type == type) return s;
    }
    return null;
  }
}
