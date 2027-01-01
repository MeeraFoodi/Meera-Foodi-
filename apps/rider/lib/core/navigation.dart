import 'dart:math' as math;

import 'api.dart';
import 'strings.dart';

/// Which road route the rider map should show for the current booking.
enum RiderRouteStage {
  /// Incoming offer: full trip preview (pickup -> drop).
  offer,

  /// Accepted, heading to the customer: rider's live GPS -> pickup.
  toPickup,

  /// Trip started: rider's live GPS -> drop, refreshed as the rider moves.
  toDrop,

  /// Arrived / waiting: pickup -> drop preview.
  trip,
}

/// Decides the route stage from the active booking / offer state. Custom
/// orders have no fixed shop (the pickup point mirrors the delivery address),
/// so the rider's live GPS to that address stays the route stage throughout.
RiderRouteStage riderRouteStage({
  required bool hasActive,
  required String? status,
  required bool hasOffer,
  bool isCustom = false,
}) {
  if (hasActive) {
    if (isCustom || status == 'accepted') return RiderRouteStage.toPickup;
    if (status == 'in_progress' || status == 'picked_up') return RiderRouteStage.toDrop;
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
  double minMoveM = 40,
  Duration maxAge = const Duration(seconds: 10),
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

bool _validPoint(double lat, double lng) =>
    lat.isFinite && lng.isFinite && lat.abs() <= 90 && lng.abs() <= 180;

/// Android Google Maps turn-by-turn navigation intent. Falls back to
/// [webNavigationUriFor] when no maps app handles it.
Uri? googleNavigationUriFor(double lat, double lng) {
  if (!_validPoint(lat, lng)) return null;
  return Uri.parse('google.navigation:q=${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}&mode=d');
}

/// Universal Google Maps driving-directions link (also opens the installed
/// Maps app via Android/iOS app links).
Uri? webNavigationUriFor(double lat, double lng) {
  if (!_validPoint(lat, lng)) return null;
  return Uri.https('www.google.com', '/maps/dir/', {
    'api': '1',
    'destination': '${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}',
    'travelmode': 'driving',
    'dir_action': 'navigate',
  });
}

/// `geo:` fallback that opens any installed map app at the destination.
Uri? geoNavigationUriFor(double lat, double lng) {
  if (!_validPoint(lat, lng)) return null;
  return Uri.parse('geo:${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}?q=${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}');
}

/// All external navigation targets in the order the Rider app should try them.
List<Uri> navigationTargetsFor(double lat, double lng) => [
      if (googleNavigationUriFor(lat, lng) case final u?) u,
      if (webNavigationUriFor(lat, lng) case final u?) u,
      if (geoNavigationUriFor(lat, lng) case final u?) u,
    ];

/// Projects a GPS point onto the route polyline and returns how many metres
/// along the route the rider is (0 at the start, road length at the end).
double? routeProgressMeters(List<List<double>> geometry, double lat, double lng) {
  if (geometry.length < 2 || !_validPoint(lat, lng)) return null;
  double along = 0;
  double? bestProgress;
  var bestDist = double.infinity;
  for (var i = 0; i < geometry.length - 1; i++) {
    final a = geometry[i], b = geometry[i + 1];
    final lat1 = a[0], lng1 = a[1], lat2 = b[0], lng2 = b[1];
    final segM = haversineMeters(lat1, lng1, lat2, lng2);
    final cosLat = math.cos(lat1 * math.pi / 180);
    final sx = (lng2 - lng1) * 111320 * cosLat;
    final sy = (lat2 - lat1) * 110540;
    final px = (lng - lng1) * 111320 * cosLat;
    final py = (lat - lat1) * 110540;
    final seg2 = sx * sx + sy * sy;
    final t = seg2 <= 0 ? 0.0 : ((px * sx + py * sy) / seg2).clamp(0.0, 1.0);
    final dx = px - sx * t, dy = py - sy * t;
    final d = math.sqrt(dx * dx + dy * dy);
    if (d < bestDist) {
      bestDist = d;
      bestProgress = along + segM * t;
    }
    along += segM;
  }
  return bestProgress;
}

/// Index of the next manoeuvre the rider should perform. Falls back to the
/// first step when there is no GPS fix yet (or the last step at the end).
int activeRouteStepIndex(
  List<RiderRouteStep> steps,
  List<List<double>> geometry, {
  double? lat,
  double? lng,
}) {
  if (steps.isEmpty) return -1;
  if (lat == null || lng == null || geometry.length < 2) return 0;
  final progress = routeProgressMeters(geometry, lat, lng);
  if (progress == null) return 0;
  for (var i = 0; i < steps.length; i++) {
    final p = steps[i].point;
    if (p == null || p.length < 2) continue;
    final sp = routeProgressMeters(geometry, p[0], p[1]);
    if (sp != null && sp > progress + 15) return i;
  }
  return steps.length - 1;
}

/// Localised turn-by-turn instruction for one route step.
String routeStepInstruction(MfStrings t, RiderRouteStep step) {
  final road = step.name.trim();
  final withRoad = road.isEmpty ? '' : ' · $road';
  final type = step.type.toLowerCase();
  final mod = step.modifier.toLowerCase();
  String key;
  switch (type) {
    case 'depart':
      return t('stepDepart', args: {'road': withRoad});
    case 'arrive':
      return t('stepArrive');
    case 'turn':
      if (mod.contains('sharp left')) {
        key = 'stepSharpLeft';
      } else if (mod.contains('sharp right')) {
        key = 'stepSharpRight';
      } else if (mod.contains('slight left')) {
        key = 'stepSlightLeft';
      } else if (mod.contains('slight right')) {
        key = 'stepSlightRight';
      } else if (mod.contains('uturn') || mod.contains('u-turn')) {
        key = 'stepUturn';
      } else if (mod.contains('left')) {
        key = 'stepTurnLeft';
      } else if (mod.contains('right')) {
        key = 'stepTurnRight';
      } else {
        key = 'stepContinue';
      }
      break;
    case 'merge':
      key = 'stepMerge';
      break;
    case 'fork':
    case 'end of road':
      key = mod.contains('right') ? 'stepForkRight' : 'stepForkLeft';
      break;
    case 'on ramp':
    case 'off ramp':
    case 'ramp':
      key = mod.contains('right') ? 'stepSlightRight' : 'stepSlightLeft';
      break;
    case 'roundabout':
    case 'rotary':
    case 'roundabout turn':
    case 'exit roundabout':
    case 'exit rotary':
      key = 'stepRoundabout';
      break;
    case 'continue':
    case 'new name':
    case 'use lane':
    case 'notification':
    case 'straight':
      key = 'stepContinue';
      break;
    default:
      final fallback = step.instruction.trim();
      if (fallback.isNotEmpty) return fallback;
      key = 'stepContinue';
  }
  return t(key, args: {'road': withRoad});
}

/// Icon representing a route manoeuvre (used in the turn banner and list).
String routeStepIconKey(RiderRouteStep step) {
  final type = step.type.toLowerCase();
  final mod = step.modifier.toLowerCase();
  if (type == 'arrive') return 'flag';
  if (type == 'depart') return 'depart';
  if (type == 'roundabout' || type == 'rotary' || type == 'roundabout turn' || type == 'exit roundabout') return 'roundabout';
  if (type == 'merge') return 'merge';
  if (type == 'fork' || type == 'end of road') return mod.contains('right') ? 'fork_right' : 'fork_left';
  if (type == 'turn' || type == 'continue' || type == 'new name' || type == 'on ramp' || type == 'off ramp') {
    if (mod.contains('sharp left')) return 'sharp_left';
    if (mod.contains('sharp right')) return 'sharp_right';
    if (mod.contains('slight left')) return 'slight_left';
    if (mod.contains('slight right')) return 'slight_right';
    if (mod.contains('left')) return 'left';
    if (mod.contains('right')) return 'right';
    if (mod.contains('uturn') || mod.contains('u-turn')) return 'uturn';
    return 'straight';
  }
  return 'straight';
}
