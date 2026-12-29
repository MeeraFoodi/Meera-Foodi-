import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';

import 'api.dart';
import 'permissions.dart';

enum LocationState { idle, starting, running, denied, deniedForever, servicesOff, error }

/// Streams the rider's GPS while they are online or on an active trip and
/// pushes it to the Worker (`POST /v1/rider/location`) at most every 5 seconds
/// (or sooner when the rider has moved more than [minDistanceM]).
///
/// The Worker mirrors the latest fix into the active booking (`trk:<id>`) so
/// the customer's tracking map moves live.
///
/// On Android the position stream runs inside a foreground service with a
/// persistent, low-priority notification (battery-friendly partial wake lock,
/// location foreground service type). It therefore keeps updating when the app
/// is backgrounded or the screen is locked, and stops as soon as [stop] is
/// called (rider goes offline with no active trip, finishes the trip, logs out
/// or the app is closed).
class LocationTracker {
  LocationTracker(this.api);

  final RiderApi api;
  String? Function()? tokenProvider;
  String Function()? notificationTitle;
  String Function()? notificationText;
  void Function()? onChanged;

  static const Duration pushEvery = Duration(seconds: 5);
  static const double minDistanceM = 12;

  LocationState _state = LocationState.idle;
  double? _lat;
  double? _lng;
  int? _at;
  String? _lastError;
  int _pushes = 0;
  bool _starting = false;
  StreamSubscription<Position>? _sub;
  Timer? _timer;
  Position? _pending;
  DateTime _lastPushAt = DateTime.fromMillisecondsSinceEpoch(0);
  bool _pushing = false;
  bool _backgroundGranted = true;

  LocationState get state => _state;
  double? get lat => _lat;
  double? get lng => _lng;
  int? get at => _at;
  String? get lastError => _lastError;
  int get pushes => _pushes;
  bool get running => _sub != null || _timer != null;
  bool get hasFix => _lat != null && _lng != null;

  /// True when the app is running on Android, where the foreground service
  /// notification and "Allow all the time" background location apply.
  bool get backgroundSupported => defaultTargetPlatform == TargetPlatform.android;

  /// Whether background location ("Allow all the time") is currently granted;
  /// when false the persistent foreground-service notification still tracks
  /// while the process is alive, and the UI offers a quick action to enable it.
  bool get backgroundGranted => _backgroundGranted;

  LocationSettings _locationSettings() {
    if (defaultTargetPlatform == TargetPlatform.android) {
      return AndroidSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: 5,
        intervalDuration: const Duration(seconds: 5),
        foregroundNotificationConfig: ForegroundNotificationConfig(
          notificationTitle: notificationTitle?.call() ?? 'Meera Foodi Rider',
          notificationText: notificationText?.call() ?? 'Sharing live location while online or on a trip.',
          notificationChannelName: 'Meera Foodi Rider — live location',
          notificationIcon: const AndroidResource(name: 'ic_stat_rider', defType: 'drawable'),
          enableWakeLock: true,
          setOngoing: true,
          color: const Color(0xFF1D4ED8),
        ),
      );
    }
    return const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 5);
  }

  /// Re-reads the background location permission state (no prompt).
  Future<void> refreshBackgroundPermission() async {
    final st = await RiderPermissions.status();
    final next = !backgroundSupported || st.backgroundLocation;
    if (next != _backgroundGranted) {
      _backgroundGranted = next;
      onChanged?.call();
    }
  }

  /// Opens the system prompt / settings page for "Allow all the time" and
  /// refreshes the cached state. The UI re-checks again on app resume.
  Future<String> requestBackgroundPermission() async {
    final result = await RiderPermissions.requestBackgroundLocation();
    await refreshBackgroundPermission();
    return result;
  }

  /// Called when the app returns to the foreground: picks up a permission or
  /// GPS change made in Android settings and restarts tracking when the rider
  /// is still online / on a trip, so the screen never hangs on a stale error.
  Future<void> recheckOnResume() async {
    await refreshBackgroundPermission();
    if (_state == LocationState.denied || _state == LocationState.deniedForever || _state == LocationState.servicesOff) {
      try {
        final service = await Geolocator.isLocationServiceEnabled();
        final perm = await Geolocator.checkPermission();
        final ok = service && (perm == LocationPermission.whileInUse || perm == LocationPermission.always);
        if (ok) {
          await start();
          return;
        }
      } catch (_) {
        // Keep the current state so the UI strip still explains what is needed.
      }
    }
    onChanged?.call();
  }

  void _set(LocationState s, {String? error}) {
    _state = s;
    _lastError = error;
    onChanged?.call();
  }

  /// Requests permission, takes an initial fix and starts streaming. Returns
  /// false when location cannot be used (the [state] explains why).
  Future<bool> start() async {
    if (running) return true;
    if (_starting) return false;
    _starting = true;
    _set(LocationState.starting);
    try {
      final service = await Geolocator.isLocationServiceEnabled();
      if (!service) {
        _starting = false;
        _set(LocationState.servicesOff);
        return false;
      }
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) {
        perm = await Geolocator.requestPermission();
      }
      if (perm == LocationPermission.denied) {
        _starting = false;
        _set(LocationState.denied);
        return false;
      }
      if (perm == LocationPermission.deniedForever) {
        _starting = false;
        _set(LocationState.deniedForever);
        return false;
      }
      await refreshBackgroundPermission();
      final settings = _locationSettings();
      try {
        final pos = await Geolocator.getCurrentPosition(locationSettings: settings)
            .timeout(const Duration(seconds: 12));
        _onPosition(pos);
        await _push(pos, force: true);
      } catch (_) {
        // The stream below still delivers a fix when one is available.
      }
      _sub = Geolocator.getPositionStream(locationSettings: settings).listen(
        (pos) {
          _onPosition(pos);
          _pending = pos;
        },
        onError: (Object e) {
          _set(LocationState.error, error: '$e');
        },
        cancelOnError: false,
      );
      _timer ??= Timer.periodic(const Duration(seconds: 1), (_) => _tick());
      _starting = false;
      _set(LocationState.running);
      return true;
    } on MissingPluginException {
      _starting = false;
      _set(LocationState.error, error: 'unsupported');
      return false;
    } on TimeoutException {
      _starting = false;
      _set(LocationState.error, error: 'timeout');
      return false;
    } catch (e) {
      _starting = false;
      _set(LocationState.error, error: '$e');
      return false;
    }
  }

  void stop() {
    _sub?.cancel();
    _sub = null;
    _timer?.cancel();
    _timer = null;
    _pending = null;
    _starting = false;
    if (_state != LocationState.idle) _set(LocationState.idle);
  }

  void _onPosition(Position pos) {
    _lat = pos.latitude;
    _lng = pos.longitude;
    _at = DateTime.now().millisecondsSinceEpoch;
  }

  void _tick() {
    final pending = _pending;
    if (pending == null || _pushing) return;
    final now = DateTime.now();
    final due = now.difference(_lastPushAt) >= pushEvery;
    var moved = false;
    if (_at != null && _lat != null && _lng != null) {
      final last = _lastPushed;
      if (last != null) {
        moved = Geolocator.distanceBetween(last.$1, last.$2, pending.latitude, pending.longitude) >= minDistanceM;
      }
    }
    if (!due && !moved) return;
    _pending = null;
    unawaited(_push(pending));
  }

  (double, double)? _lastPushed;

  Future<void> _push(Position pos, {bool force = false}) async {
    final token = tokenProvider?.call();
    if (token == null || token.isEmpty) return;
    if (_pushing) return;
    _pushing = true;
    try {
      await api.sendLocation(
        token,
        lat: pos.latitude,
        lng: pos.longitude,
        heading: pos.heading,
        speed: pos.speed,
        accuracy: pos.accuracy,
      );
      _lastPushed = (pos.latitude, pos.longitude);
      _lastPushAt = DateTime.now();
      _pushes += 1;
      _lastError = null;
      if (_state == LocationState.error) _set(LocationState.running);
    } on RiderApiException catch (e) {
      _lastError = e.code;
      // invalid_token is handled by the request poller; other failures retry
      // on the next tick.
    } catch (e) {
      _lastError = '$e';
    } finally {
      _pushing = false;
    }
  }
}
