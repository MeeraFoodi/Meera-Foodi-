import 'dart:async';

import 'package:geolocator/geolocator.dart';

enum MfLocateStatus { ok, serviceOff, denied, deniedForever, failed }

class MfLocateResult {
  const MfLocateResult(this.status, [this.position]);

  final MfLocateStatus status;
  final Position? position;
}

/// One-shot device location with permission handling. Never throws.
///
/// Reliability order (fast -> slow):
///  1. a fresh (< 90 s) cached fix returned immediately,
///  2. a live medium-accuracy fix (wifi/cell + GPS, usually < 3 s),
///  3. a high-accuracy fix (open sky / cold GPS),
///  4. any older cached fix rather than failing outright.
class MfLocator {
  const MfLocator._();

  static const Duration _freshFor = Duration(seconds: 90);

  static Future<MfLocateResult> currentPosition({Duration timeLimit = const Duration(seconds: 9)}) async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return const MfLocateResult(MfLocateStatus.serviceOff);
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission().timeout(
              const Duration(seconds: 90),
              onTimeout: () => LocationPermission.denied,
            );
      }
      if (permission == LocationPermission.deniedForever) return const MfLocateResult(MfLocateStatus.deniedForever);
      if (permission == LocationPermission.denied) return const MfLocateResult(MfLocateStatus.denied);

      Position? last;
      try {
        last = await Geolocator.getLastKnownPosition();
      } catch (_) {
        last = null;
      }
      if (last != null && _isFresh(last)) return MfLocateResult(MfLocateStatus.ok, last);

      final medium = await _firstFix(LocationAccuracy.medium, timeLimit);
      if (medium != null) return MfLocateResult(MfLocateStatus.ok, medium);

      final high = await _firstFix(LocationAccuracy.high, const Duration(seconds: 7));
      if (high != null) return MfLocateResult(MfLocateStatus.ok, high);

      if (last != null) return MfLocateResult(MfLocateStatus.ok, last);
      return const MfLocateResult(MfLocateStatus.failed);
    } catch (_) {
      try {
        final last = await Geolocator.getLastKnownPosition();
        if (last != null) return MfLocateResult(MfLocateStatus.ok, last);
      } catch (_) {
        // fall through
      }
      return const MfLocateResult(MfLocateStatus.failed);
    }
  }

  static bool _isFresh(Position p) {
    try {
      final age = DateTime.now().difference(p.timestamp);
      return !age.isNegative && age <= _freshFor;
    } catch (_) {
      return false;
    }
  }

  static Future<Position?> _firstFix(LocationAccuracy accuracy, Duration limit) async {
    try {
      final settings = LocationSettings(accuracy: accuracy, distanceFilter: 0, timeLimit: limit);
      return await Geolocator.getPositionStream(locationSettings: settings)
          .first
          .timeout(limit + const Duration(seconds: 2));
    } catch (_) {
      return null;
    }
  }
}
