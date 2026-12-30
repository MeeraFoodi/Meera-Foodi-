import 'package:flutter/services.dart';

/// Snapshot of the Android runtime permissions the Rider app needs.
///
/// Read from the native `xyz.meerafoodi.rider/permissions` channel in
/// `MainActivity.kt`. Used to render honest status strips and to recover after
/// the rider changes permissions in Android settings and returns to the app.
class RiderPermissionStatus {
  const RiderPermissionStatus({
    required this.fineLocation,
    required this.coarseLocation,
    required this.backgroundLocation,
    required this.notifications,
    this.canInstall = true,
  });

  final bool fineLocation;
  final bool coarseLocation;
  final bool backgroundLocation;
  final bool notifications;
  final bool canInstall;

  bool get foregroundLocation => fineLocation || coarseLocation;

  /// Used on hosts without the Android channel (tests / desktop) so no
  /// permission prompt is simulated there.
  static const RiderPermissionStatus allGranted = RiderPermissionStatus(
    fineLocation: true,
    coarseLocation: true,
    backgroundLocation: true,
    notifications: true,
    canInstall: true,
  );

  factory RiderPermissionStatus.fromMap(Map<Object?, Object?>? raw) {
    bool read(String key) {
      final value = raw?[key];
      return value is bool ? value : true;
    }

    return RiderPermissionStatus(
      fineLocation: read('fineLocation'),
      coarseLocation: read('coarseLocation'),
      backgroundLocation: read('backgroundLocation'),
      notifications: read('notifications'),
      canInstall: read('canInstall'),
    );
  }

  @override
  bool operator ==(Object other) =>
      other is RiderPermissionStatus &&
      other.fineLocation == fineLocation &&
      other.coarseLocation == coarseLocation &&
      other.backgroundLocation == backgroundLocation &&
      other.notifications == notifications &&
      other.canInstall == canInstall;

  @override
  int get hashCode => Object.hash(fineLocation, coarseLocation, backgroundLocation, notifications, canInstall);

  @override
  String toString() =>
      'RiderPermissionStatus(fine: $fineLocation, coarse: $coarseLocation, background: $backgroundLocation, notifications: $notifications, canInstall: $canInstall)';
}

/// Bridge to the native Android permission helpers in `MainActivity.kt`.
///
/// * [status] reports foreground location, background location and
///   notification permission state.
/// * [requestBackgroundLocation] asks for background location (Android 10
///   dialog, Android 11+ opens this app's settings page) — the caller re-checks
///   [status] when the app resumes.
/// * [requestNotifications] asks for `POST_NOTIFICATIONS` on Android 13+.
/// * [openAppSettings], [openNotificationSettings] and [openLocationSettings]
///   open the relevant system settings page as a safe fallback.
class RiderPermissions {
  RiderPermissions._();

  static const MethodChannel _channel = MethodChannel('xyz.meerafoodi.rider/permissions');

  static Future<RiderPermissionStatus> status() async {
    try {
      final raw = await _channel.invokeMethod<Map<Object?, Object?>?>('status');
      return RiderPermissionStatus.fromMap(raw);
    } on MissingPluginException {
      return RiderPermissionStatus.allGranted;
    } on PlatformException {
      return RiderPermissionStatus.allGranted;
    }
  }

  static Future<String> requestBackgroundLocation() async {
    try {
      final result = await _channel.invokeMethod<String>('requestBackgroundLocation');
      return result ?? 'unknown';
    } on MissingPluginException {
      return 'unsupported';
    } on PlatformException {
      return 'error';
    }
  }

  static Future<bool> requestNotifications() async {
    try {
      final result = await _channel.invokeMethod<bool>('requestNotifications');
      return result ?? false;
    } on MissingPluginException {
      return true;
    } on PlatformException {
      return false;
    }
  }

  static Future<bool> openAppSettings() => _invokeBool('openAppSettings');

  static Future<bool> openNotificationSettings() => _invokeBool('openNotificationSettings');

  static Future<bool> openLocationSettings() => _invokeBool('openLocationSettings');

  static Future<bool> openInstallSettings() => _invokeBool('openInstallSettings');

  static Future<bool> _invokeBool(String method) async {
    try {
      final result = await _channel.invokeMethod<bool>(method);
      return result ?? true;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }
}
