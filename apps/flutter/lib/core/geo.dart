import 'dart:math' as math;

import 'catalog.dart';

/// Rough centre of the Dhaka service area, used as the default map camera.
const double kDhakaLat = 23.7806;
const double kDhakaLng = 90.4000;

/// Bounding box of the service region; GPS fixes outside it are treated as
/// "not in Dhaka" so we never silently snap a user in Chittagong to Gulshan.
const double kServiceMinLat = 23.55;
const double kServiceMaxLat = 24.05;
const double kServiceMinLng = 90.20;
const double kServiceMaxLng = 90.60;

/// Whole-country box; anything outside is not a place we can serve or route.
bool mfInsideBangladesh(double lat, double lng) => lat >= 20.5 && lat <= 26.7 && lng >= 88.0 && lng <= 92.7;

bool mfInsideServiceArea(double lat, double lng) =>
    lat >= kServiceMinLat && lat <= kServiceMaxLat && lng >= kServiceMinLng && lng <= kServiceMaxLng;

/// Great-circle distance in kilometres.
double mfHaversineKm(double lat1, double lng1, double lat2, double lng2) {
  const r = 6371.0088;
  final dLat = _rad(lat2 - lat1);
  final dLng = _rad(lng2 - lng1);
  final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
      math.cos(_rad(lat1)) * math.cos(_rad(lat2)) * math.sin(dLng / 2) * math.sin(dLng / 2);
  return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a));
}

double _rad(double deg) => deg * math.pi / 180;

/// Nearest catalogue area to a point, or null when the list is empty.
MfArea? mfNearestArea(List<MfArea> areas, double lat, double lng) {
  MfArea? best;
  var bestKm = double.infinity;
  for (final a in areas) {
    final d = mfHaversineKm(lat, lng, a.lat, a.lng);
    if (d < bestKm) {
      bestKm = d;
      best = a;
    }
  }
  return best;
}

/// Distance from a point to the nearest area, in km (infinity when no areas).
double mfNearestAreaKm(List<MfArea> areas, double lat, double lng) {
  var bestKm = double.infinity;
  for (final a in areas) {
    final d = mfHaversineKm(lat, lng, a.lat, a.lng);
    if (d < bestKm) bestKm = d;
  }
  return bestKm;
}

/// Short human-readable coordinate string, e.g. `23.7461, 90.3742`.
String mfFormatLatLng(double lat, double lng) => '${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}';
