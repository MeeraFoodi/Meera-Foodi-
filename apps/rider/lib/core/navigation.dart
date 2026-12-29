import 'dart:math' as math;

/// Which road route the rider map should show for the current booking.
enum RiderRouteStage {
  /// Incoming offer: full trip preview (pickup -> drop).
  offer,

  /// Accepted, heading to the customer: rider's live GPS -> pickup.
  toPickup,

  /// Arrived / trip started: pickup -> drop.
  trip,
}

/// Decides the route stage from the active booking / offer state.
RiderRouteStage riderRouteStage({required bool hasActive, required String? status, required bool hasOffer}) {
  if (hasActive) {
    if (status == 'accepted') return RiderRouteStage.toPickup;
    return RiderRouteStage.trip;
  }
  return RiderRouteStage.offer;
}

/// Builds a `tel:` URI for the phone dialer; returns null when [phone] does not
/// contain enough digits to dial.
Uri? telUriFor(String phone) {
  final digits = phone.replaceAll(RegExp(r'[^\d+]'), '');
  final count = digits.replaceAll('+', '').length;
  if (count < 5) return null;
  return Uri(scheme: 'tel', path: digits);
}

/// Great-circle distance in metres between two WGS84 points.
double haversineMeters(double lat1, double lng1, double lat2, double lng2) {
  const r = 6371000.0;
  double rad(double d) => d * math.pi / 180.0;
  final dLat = rad(lat2 - lat1);
  final dLng = rad(lng2 - lng1);
  final s = math.pow(math.sin(dLat / 2), 2) +
      math.cos(rad(lat1)) * math.cos(rad(lat2)) * math.pow(math.sin(dLng / 2), 2);
  return 2 * r * math.asin(math.min(1.0, math.sqrt(s.toDouble())));
}

/// Whether the live pickup route should be refetched for a moved rider fix.
/// Refetches after [minMoveM] metres of movement or [maxAge] seconds.
bool shouldRefreshRoute({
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
  return haversineMeters(lastLat, lastLng, lat, lng) >= minMoveM;
}

/// Fallback straight-line road estimate used when `/v1/route` is unreachable:
/// 1.25x crow distance and an urban speed for the vehicle type.
({double distanceM, double durationS}) fallbackRouteEstimate({
  required double straightM,
  required String kind,
  required String service,
}) {
  const speeds = <String, double>{
    'bike': 24,
    'cng': 20,
    'car': 24,
    'bicycle': 10,
    'document': 20,
    'food': 20,
    'gift': 20,
    'other': 20,
  };
  final speed = kind == 'ride' ? (speeds[service] ?? 20) : 20;
  final distance = straightM * 1.25;
  final duration = distance / 1000 / speed * 3600 + 60;
  return (distanceM: distance, durationS: duration);
}
