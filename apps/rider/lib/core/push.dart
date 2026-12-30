import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

/// Background/terminated FCM handler for new ride/parcel/order offers.
@pragma('vm:entry-point')
Future<void> meeraRiderFcmBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // Never crash the background isolate if Firebase is unavailable.
  }
}

/// Thin wrapper around Firebase Messaging for Meera Foodi Rider.
///
/// Best-effort: if Firebase is unavailable the rider app keeps working with
/// its normal foreground polling and the in-app request ringtone. Offers are
/// pushed to online riders who registered their phone's FCM token.
class MfRiderPush {
  MfRiderPush._();

  static bool _ready = false;
  static Future<bool>? _initFuture;

  static bool get ready => _ready;

  static Future<bool> init() => _initFuture ??= _doInit();

  static Future<bool> _doInit() async {
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(meeraRiderFcmBackgroundHandler);
      final messaging = FirebaseMessaging.instance;
      // Android permission is requested once by the app's own flow (works even
      // without Firebase and never shows two dialogs). Other platforms use
      // Firebase's request helper.
      if (defaultTargetPlatform != TargetPlatform.android) {
        await messaging.requestPermission(alert: true, badge: true, sound: true);
      }
      _ready = true;
      return true;
    } catch (_) {
      return false;
    }
  }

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
