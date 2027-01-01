import 'catalog.dart';

/// A point the user picked: a bundled service area, a geocoded OSM place
/// (shop, house, road, town — anywhere in Bangladesh), a GPS fix or a map pin.
class MfPlace {
  const MfPlace({
    required this.name,
    required this.label,
    required this.lat,
    required this.lng,
    this.kind = 'place',
    this.areaId,
    this.source = 'search',
    this.road = '',
    this.area = '',
    this.city = '',
  });

  /// Short title (e.g. `Bashundhara City`).
  final String name;

  /// Full line (e.g. `Bashundhara City, Panthapath, Dhaka`).
  final String label;
  final double lat;
  final double lng;

  /// OSM kind (`mall`, `residential`, `quarter`, …) or `area` for bundled areas.
  final String kind;

  /// Bundled area id when this place *is* one of the service areas.
  final String? areaId;

  /// `area` | `search` | `gps` | `map`.
  final String source;

  /// Reverse-geocoded parts: road, area (suburb / neighbourhood) and city.
  final String road;
  final String area;
  final String city;

  bool get isArea => areaId != null && source == 'area';

  factory MfPlace.fromArea(MfArea a, {required bool isBn}) => MfPlace(
        name: a.label(isBn),
        label: a.label(isBn),
        lat: a.lat,
        lng: a.lng,
        kind: 'area',
        areaId: a.id,
        source: 'area',
      );

  factory MfPlace.fromJson(Map<String, dynamic> j) => MfPlace(
        name: (j['name'] ?? '').toString(),
        label: (j['label'] ?? j['name'] ?? '').toString(),
        lat: (j['lat'] as num?)?.toDouble() ?? 0,
        lng: (j['lng'] as num?)?.toDouble() ?? 0,
        kind: (j['kind'] ?? 'place').toString(),
        areaId: j['areaId']?.toString(),
        source: (j['source'] ?? 'search').toString(),
        road: (j['road'] ?? '').toString(),
        area: (j['area'] ?? '').toString(),
        city: (j['city'] ?? '').toString(),
      );

  Map<String, dynamic> toJson() => {
        'name': name,
        'label': label,
        'lat': lat,
        'lng': lng,
        'kind': kind,
        if (areaId != null) 'areaId': areaId,
        'source': source,
        if (road.isNotEmpty) 'road': road,
        if (area.isNotEmpty) 'area': area,
        if (city.isNotEmpty) 'city': city,
      };

  MfPlace copyWith({
    String? name,
    String? label,
    String? areaId,
    String? source,
    String? kind,
    String? road,
    String? area,
    String? city,
  }) =>
      MfPlace(
        name: name ?? this.name,
        label: label ?? this.label,
        lat: lat,
        lng: lng,
        kind: kind ?? this.kind,
        areaId: areaId ?? this.areaId,
        source: source ?? this.source,
        road: road ?? this.road,
        area: area ?? this.area,
        city: city ?? this.city,
      );

  /// Bundled areas are bilingual, so their title follows the current language.
  String title(MfCatalog catalog, {required bool isBn}) {
    if (isArea) {
      final a = catalog.area(areaId!);
      if (a != null) return a.label(isBn);
    }
    return name.isNotEmpty ? name : label;
  }

  String subtitle(MfCatalog catalog, {required bool isBn}) {
    if (isArea) return '';
    final t = title(catalog, isBn: isBn);
    if (label == t) return '';
    if (label.startsWith('$t, ')) return label.substring(t.length + 2);
    return label;
  }

  bool samePoint(MfPlace other, {double toleranceKm = 0.15}) {
    final dLat = (lat - other.lat).abs();
    final dLng = (lng - other.lng).abs();
    // ~111 km per degree latitude; good enough for a "same spot" check.
    return dLat * 111 < toleranceKm && dLng * 102 < toleranceKm;
  }

  @override
  bool operator ==(Object other) =>
      other is MfPlace && other.lat == lat && other.lng == lng && other.label == label && other.areaId == areaId;

  @override
  int get hashCode => Object.hash(lat, lng, label, areaId);
}
