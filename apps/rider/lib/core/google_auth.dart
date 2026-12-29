import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';

import 'api.dart';

enum GoogleAuthOutcome { success, cancelled, failed, notConfigured }

class GoogleAuthResult {
  const GoogleAuthResult(this.outcome, {this.loginToken = '', this.email = '', this.name = '', this.detail = ''});

  final GoogleAuthOutcome outcome;

  /// Verified Worker login token (kind `google`) to exchange at `/v1/rider/login`.
  final String loginToken;
  final String email;
  final String name;

  /// Short machine-readable reason for a failure (for logs only).
  final String detail;
}

/// Google sign-in for Meera Foodi Rider through the Worker's OAuth flow in a
/// Chrome Custom Tab (`flutter_web_auth_2`). The Worker start URL carries
/// `app=rider`, so the callback returns to `meerafoodirider://oauth` and never
/// collides with the customer app's `meerafoodi://oauth` scheme. No native
/// Google SDK is used, so no Android OAuth client registration is needed.
class RiderGoogleAuth {
  RiderGoogleAuth(this.api);

  final RiderApi api;

  static const String callbackScheme = 'meerafoodirider';

  Future<GoogleAuthResult> signIn() async {
    try {
      final cfg = await api.config();
      final google = cfg['google'];
      final caps = cfg['capabilities'];
      final enabled = (google is Map && google['enabled'] == true) || (caps is Map && caps['google'] == true);
      if (!enabled) {
        // Older Worker versions may not report capabilities; still try the flow
        // only when the server explicitly says Google is disabled.
        final g = cfg['google'];
        if (g is Map && g['enabled'] == false) {
          return const GoogleAuthResult(GoogleAuthOutcome.notConfigured);
        }
      }
    } on RiderApiException catch (e) {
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
      debugPrint('[rider-google] browser sign-in failed: ${e.code} ${e.message ?? ''}');
      return GoogleAuthResult(GoogleAuthOutcome.failed, detail: e.code);
    } catch (e) {
      debugPrint('[rider-google] browser sign-in error: $e');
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
      final res = await api.exchangeGoogleTicket(ticket);
      final profile = res['profile'] is Map ? (res['profile'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
      final token = (res['token'] ?? '').toString();
      if (token.isEmpty) return const GoogleAuthResult(GoogleAuthOutcome.failed, detail: 'missing_token');
      return GoogleAuthResult(
        GoogleAuthOutcome.success,
        loginToken: token,
        email: (profile['email'] ?? '').toString(),
        name: (profile['name'] ?? '').toString(),
      );
    } on RiderApiException catch (e) {
      debugPrint('[rider-google] ticket exchange failed: ${e.code} (${e.status})');
      return GoogleAuthResult(GoogleAuthOutcome.failed, detail: 'exchange_${e.code}');
    }
  }
}
