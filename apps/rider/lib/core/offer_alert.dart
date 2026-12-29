import 'package:flutter/services.dart';

/// Plays the original Meera Foodi Rider request tone + repeating vibration
/// while an incoming trip request is counting down.
///
/// Android side lives in `MainActivity.kt` (`xyz.meerafoodi.rider/ringtone`
/// channel): a bundled, originally composed WAV loops on the notification
/// ringtone stream and the vibrator pulses until [sync] is called with no offer
/// (accepted / declined / expired / app sent to background). The alert is
/// foreground-only; no background service is used.
class OfferAlert {
  static const MethodChannel _channel = MethodChannel('xyz.meerafoodi.rider/ringtone');

  static String? _ringingOfferId;
  static bool _channelAvailable = true;
  static int startCount = 0;
  static int stopCount = 0;

  /// Offer id currently ringing (null when silent). Exposed for tests.
  static String? get ringingOfferId => _ringingOfferId;
  static bool get isRinging => _ringingOfferId != null;

  /// True when [offerId] is a live offer whose countdown has not finished.
  static bool isLiveOffer({required String? offerId, required int expiresAt, required int nowMs}) {
    if (offerId == null || offerId.isEmpty) return false;
    if (expiresAt > 0 && nowMs >= expiresAt) return false;
    return true;
  }

  /// Synchronises the alert with the current screen state. Starts the looping
  /// tone for [offerId] when there is a live incoming request; stops it as soon
  /// as the offer disappears, changes or the app goes to the background.
  static Future<void> sync({String? offerId, bool foreground = true}) async {
    final want = foreground && offerId != null && offerId.isNotEmpty ? offerId : null;
    if (want == _ringingOfferId) return;
    _ringingOfferId = want;
    if (want == null) {
      stopCount++;
      await _invoke('stop');
    } else {
      startCount++;
      await _invoke('start');
    }
  }

  /// Stops any active tone/vibration (dispose, logout, app paused).
  static Future<void> stop() => sync(offerId: null);

  static Future<void> _invoke(String method) async {
    if (!_channelAvailable) return;
    try {
      await _channel.invokeMethod<Object?>(method);
    } on MissingPluginException {
      // Non-Android host (widget tests / desktop): alert is a silent no-op.
      _channelAvailable = false;
    } on PlatformException {
      // Never crash the request flow if the ringtone fails to start.
    }
  }

  /// Resets static state between tests.
  static void debugReset() {
    _ringingOfferId = null;
    _channelAvailable = true;
    startCount = 0;
    stopCount = 0;
  }
}
