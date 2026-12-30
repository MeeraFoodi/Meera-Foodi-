import 'package:flutter/services.dart';

/// Snapshot of the Android runtime permissions the customer app uses.
///
/// Read from the native `xyz.meerafoodi.app/permissions` channel in
/// `MainActivity.kt`. Everything is optional: the app keeps working when a
/// permission is denied, and the Profile → Permissions sheet offers Android
/// settings shortcuts that are re-checked when the user returns.
class MfPermissionStatus {
  const MfPermissionStatus({
    required this.notifications,
    required this.fineLocation,
    required this.coarseLocation,
    required this.canInstall,
  });

  final bool notifications;
  final bool fineLocation;
  final bool coarseLocation;
  final bool canInstall;

  bool get foregroundLocation => fineLocation || coarseLocation;

  /// Used on hosts without the Android channel (tests / desktop) so no
  /// permission prompt is simulated there.
  static const MfPermissionStatus allGranted = MfPermissionStatus(
    notifications: true,
    fineLocation: true,
    coarseLocation: true,
    canInstall: true,
  );

  factory MfPermissionStatus.fromMap(Map<Object?, Object?>? raw) {
    bool read(String key) {
      final value = raw?[key];
      return value is bool ? value : true;
    }

    return MfPermissionStatus(
      notifications: read('notifications'),
      fineLocation: read('fineLocation'),
      coarseLocation: read('coarseLocation'),
      canInstall: read('canInstall'),
    );
  }

  @override
  bool operator ==(Object other) =>
      other is MfPermissionStatus &&
      other.notifications == notifications &&
      other.fineLocation == fineLocation &&
      other.coarseLocation == coarseLocation &&
      other.canInstall == canInstall;

  @override
  int get hashCode => Object.hash(notifications, fineLocation, coarseLocation, canInstall);

  @override
  String toString() =>
      'MfPermissionStatus(notifications: $notifications, fine: $fineLocation, coarse: $coarseLocation, canInstall: $canInstall)';
}

/// Bridge to the native Android permission helpers in `MainActivity.kt`.
///
/// * [status] reports notifications, location and unknown-source install state.
/// * [requestNotifications] shows the Android 13+ notification dialog and
///   resolves with the user's answer.
/// * [openAppSettings], [openNotificationSettings], [openLocationSettings]
///   and [openInstallSettings] open the matching system settings page as a
///   fallback when a permission was denied.
class MfPermissions {
  MfPermissions._();

  static const MethodChannel _channel = MethodChannel('xyz.meerafoodi.app/permissions');

  static Future<MfPermissionStatus> status() async {
    try {
      final raw = await _channel.invokeMethod<Map<Object?, Object?>?>('status');
      return MfPermissionStatus.fromMap(raw);
    } on MissingPluginException {
      return MfPermissionStatus.allGranted;
    } on PlatformException {
      return MfPermissionStatus.allGranted;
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
