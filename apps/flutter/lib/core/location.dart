import 'package:geolocator/geolocator.dart';

enum MfLocateStatus { ok, serviceOff, denied, deniedForever, failed }

class MfLocateResult {
  const MfLocateResult(this.status, [this.position]);

  final MfLocateStatus status;
  final Position? position;
}

/// One-shot device location with permission handling. Never throws.
class MfLocator {
  const MfLocator._();

  static Future<MfLocateResult> currentPosition({Duration timeLimit = const Duration(seconds: 15)}) async {
    try {
      if (!await Geolocator.isLocationServiceEnabled()) return const MfLocateResult(MfLocateStatus.serviceOff);
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.deniedForever) return const MfLocateResult(MfLocateStatus.deniedForever);
      if (permission == LocationPermission.denied) return const MfLocateResult(MfLocateStatus.denied);
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: LocationSettings(accuracy: LocationAccuracy.high, timeLimit: timeLimit),
      );
      return MfLocateResult(MfLocateStatus.ok, pos);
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
}
