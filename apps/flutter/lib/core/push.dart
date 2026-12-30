import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

/// Background/terminated FCM handler (notification messages are shown by the
/// system tray; nothing else is needed here).
@pragma('vm:entry-point')
Future<void> meeraFcmBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // Never crash the background isolate if Firebase is unavailable.
  }
}

/// Thin wrapper around Firebase Messaging for the Meera Foodi customer app.
///
/// Initialisation is best-effort: if Firebase fails (no Play services, no
/// network, …) the app keeps working and only the server-side inbox is used.
/// The phone's FCM token is registered with the Worker under the same random
/// per-device notify key that orders, bookings and support tickets use.
class MfPush {
  MfPush._();

  static bool _ready = false;
  static Future<bool>? _initFuture;

  static bool get ready => _ready;

  static Future<bool> init() => _initFuture ??= _doInit();

  static Future<bool> _doInit() async {
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(meeraFcmBackgroundHandler);
      final messaging = FirebaseMessaging.instance;
      // On Android the app's own permission flow shows the Android 13+
      // POST_NOTIFICATIONS dialog once at first launch (so the prompt still
      // appears even if Firebase is unavailable and never doubles up). Other
      // platforms use Firebase's request helper.
      if (defaultTargetPlatform != TargetPlatform.android) {
        await messaging.requestPermission(alert: true, badge: true, sound: true);
      }
      try {
        await messaging.setForegroundNotificationPresentationOptions(alert: true, badge: true, sound: true);
      } catch (_) {
        // iOS-only option; ignore on Android.
      }
      _ready = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  /// Current FCM token, or null when push is unavailable/not initialised.
  static Future<String?> token() async {
    if (!_ready) return null;
    try {
      return await FirebaseMessaging.instance.getToken();
    } catch (_) {
      return null;
    }
  }

  static void onTokenRefresh(Future<void> Function(String token) cb) {
    if (!_ready) return;
    try {
      FirebaseMessaging.instance.onTokenRefresh.listen(cb, onError: (_) {});
    } catch (_) {
      // Ignore listener failures.
    }
  }
}
