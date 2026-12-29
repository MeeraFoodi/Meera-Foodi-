import 'dart:math' as math;

/// Which road route the customer tracking map should show.
enum CustomerRouteStage {
  /// Rider accepted and their live GPS is known: rider -> pickup.
  toPickup,

  /// Pickup -> drop preview/trip route (searching, arrived, in progress,
  /// completed, or accepted while the rider's GPS fix is not available yet).
  trip,
}

/// Decides the tracking route for the current booking state.
///
/// Only `accepted` bookings with a live rider point use the rider->pickup
/// route; every other stage shows the pickup->drop route.
CustomerRouteStage customerRouteStage({required String status, required bool hasRiderPoint}) {
  if (status == 'accepted' && hasRiderPoint) return CustomerRouteStage.toPickup;
  return CustomerRouteStage.trip;
}

/// Great-circle distance in metres between two WGS84 points.
double trackHaversineMeters(double lat1, double lng1, double lat2, double lng2) {
  const r = 6371000.0;
  double rad(double d) => d * math.pi / 180.0;
  final dLat = rad(lat2 - lat1);
  final dLng = rad(lng2 - lng1);
  final s = math.pow(math.sin(dLat / 2), 2) +
      math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.pow(math.sin(dLng / 2), 2);
  return 2 * r * math.asin(math.min(1.0, math.sqrt(s.toDouble())));
}

/// Whether the pickup route should be refetched for a moved rider fix.
/// Refetches after [minMoveM] metres of movement or [maxAge] seconds.
bool trackShouldRefreshRoute({
  required double? lastLat,
  required double? lastLng,
  required double lat,
  required double lng,
  required DateTime? lastAt,
  required DateTime now,
  double minMoveM = 60,
  Duration maxAge = const Duration(seconds: 15),
}) {
  if (lastLat == null || lastLng == null || lastAt == null) return true;
  if (now.difference(lastAt) >= maxAge) return true;
  return trackHaversineMeters(lastLat, lastLng, lat, lng) >= minMoveM;
}

/// Fallback estimate when `/v1/route` is unreachable: 1.25x straight-line
/// distance at a conservative urban speed.
({double distanceM, double durationS}) trackFallbackEstimate({
  required double straightM,
  required String kind,
  required String service,
}) {
  const speeds = <String, double>{
    'bike': 24,
    'cng': 20,
    'car': 24,
    'bicycle': 10,
  };
  final speed = kind == 'ride' ? (speeds[service] ?? 20) : 20;
  final distance = straightM * 1.25;
  final duration = distance / 1000 / speed * 3600 + 60;
  return (distanceM: distance, durationS: duration);
}

/// Builds a `tel:` URI for the phone dialer; null when [phone] has too few
/// digits to dial.
Uri? trackTelUri(String phone) {
  final digits = phone.replaceAll(RegExp(r'[^\d+]'), '');
  final count = digits.replaceAll('+', '').length;
  if (count < 5) return null;
  return Uri(scheme: 'tel', path: digits);
}

/// Route stage for a food / grocery / shop order on the customer map:
/// while the rider is heading to the store (`accepted` + live rider GPS) the
/// map shows rider -> store; every other stage shows store -> customer.
CustomerRouteStage customerOrderRouteStage({required String status, required bool hasRiderPoint}) {
  if (status == 'accepted' && hasRiderPoint) return CustomerRouteStage.toPickup;
  return CustomerRouteStage.trip;
}
