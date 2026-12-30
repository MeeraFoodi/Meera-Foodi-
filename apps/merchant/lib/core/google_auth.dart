import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';

import 'api.dart';

enum GoogleAuthOutcome { success, cancelled, failed, notConfigured, noAccount }

class GoogleAuthResult {
  const GoogleAuthResult(this.outcome, {this.payload = const <String, dynamic>{}, this.detail = ''});

  final GoogleAuthOutcome outcome;

  /// Partner login payload (`token`, `application`, `reviewSlaHours`) returned
  /// by `POST /v1/partner/auth/google`.
  final Map<String, dynamic> payload;

  /// Short machine-readable reason for a failure (for logs only).
  final String detail;
}

/// Google sign-in for Meera Foodi Merchant through the Worker's OAuth flow in
/// a Chrome Custom Tab (`flutter_web_auth_2`). The Worker start URL carries
/// `app=merchant`, so the callback returns to `meerafoodimerchant://oauth`
/// and never collides with the customer or Rider app schemes.
class MerchantGoogleAuth {
  MerchantGoogleAuth(this.api);

  final MerchantApi api;

  static const String callbackScheme = 'meerafoodimerchant';

  Future<GoogleAuthResult> signIn() async {
    try {
      final cfg = await api.config();
      final google = cfg['google'];
      final caps = cfg['capabilities'];
      final enabled = (google is Map && google['enabled'] == true) || (caps is Map && caps['google'] == true);
      if (!enabled) {
        final g = cfg['google'];
        if (g is Map && g['enabled'] == false) {
          return const GoogleAuthResult(GoogleAuthOutcome.notConfigured);
        }
      }
    } on MerchantApiException catch (e) {
      return GoogleAuthResult(GoogleAuthOutcome.failed, detail: 'config_${e.code}');
    }

    String result;
    try {
      result = await FlutterWebAuth2.authenticate(
        url: api.googleStartUri().toString(),
        callbackUrlScheme: callbackScheme,
        options: const FlutterWebAuth2Options(preferEphemeral: false, preferAuthTabs: false),
      );
    } on PlatformException catch (e) {
      final code = e.code.toUpperCase();
      if (code == 'CANCELED' || code == 'CANCELLED' || code == 'USER_CANCELED') {
        return const GoogleAuthResult(GoogleAuthOutcome.cancelled);
      }
      debugPrint('[merchant-google] browser sign-in failed: ${e.code} ${e.message ?? ''}');
      return GoogleAuthResult(GoogleAuthOutcome.failed, detail: e.code);
    } catch (e) {
      debugPrint('[merchant-google] browser sign-in error: $e');
      return const GoogleAuthResult(GoogleAuthOutcome.failed, detail: 'unexpected');
    }
    final uri = Uri.tryParse(result);
    final err = uri?.queryParameters['error'];
    if (uri == null || err != null) {
      return GoogleAuthResult(GoogleAuthOutcome.failed, detail: err ?? 'bad_callback');
    }
    final ticket = uri.queryParameters['ticket'];
    if (ticket == null || ticket.isEmpty) {
      return const GoogleAuthResult(GoogleAuthOutcome.failed, detail: 'missing_ticket');
    }
    try {
      final res = await api.partnerGoogleLogin(ticket);
      return GoogleAuthResult(GoogleAuthOutcome.success, payload: res);
    } on MerchantApiException catch (e) {
      if (e.code == 'no_application' || e.code == 'not_found') {
        return GoogleAuthResult(GoogleAuthOutcome.noAccount, detail: e.code);
      }
      debugPrint('[merchant-google] ticket exchange failed: ${e.code} (${e.status})');
      return GoogleAuthResult(GoogleAuthOutcome.failed, detail: 'exchange_${e.code}');
    }
  }
}
