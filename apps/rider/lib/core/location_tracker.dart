import 'dart:async';

import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';

import 'api.dart';

enum LocationState { idle, starting, running, denied, deniedForever, servicesOff, error }

/// Streams the rider's GPS while they are online or on an active trip and
/// pushes it to the Worker (`POST /v1/rider/location`) at most every 5 seconds
/// (or sooner when the rider has moved more than [minDistanceM]).
///
/// The Worker mirrors the latest fix into the active booking (`trk:<id>`) so
/// the customer's tracking map moves live. Tracking only runs while the app is
/// in the foreground; if Android pauses the app, updates resume when it is
/// reopened (the Worker marks the location stale after 45 s).
class LocationTracker {
  LocationTracker(this.api);

  final RiderApi api;
  String? Function()? tokenProvider;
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

  LocationState get state => _state;
  double? get lat => _lat;
  double? get lng => _lng;
  int? get at => _at;
  String? get lastError => _lastError;
  int get pushes => _pushes;
  bool get running => _sub != null || _timer != null;
  bool get hasFix => _lat != null && _lng != null;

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
      const settings = LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 5);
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
