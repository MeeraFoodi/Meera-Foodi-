import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';
import 'package:google_sign_in/google_sign_in.dart';

import 'api.dart';

enum GoogleAuthOutcome { success, cancelled, failed, notConfigured, browserUnavailable }

class GoogleAuthResult {
  const GoogleAuthResult(this.outcome, {this.profile = const <String, dynamic>{}, this.method = '', this.detail = '', this.token = ''});

  final GoogleAuthOutcome outcome;
  final Map<String, dynamic> profile;

  /// Verified login token issued by the Worker (empty on failure/cancel).
  final String token;

  /// `browser` (Chrome Custom Tab) or `native` (Credential Manager account picker).
  final String method;

  /// Short machine-readable reason for a failure (logged for diagnostics only).
  final String detail;

  String get email => (profile['email'] ?? '').toString();
  String get name => (profile['name'] ?? '').toString().trim();
}

/// Google Sign-In for the customer app.
///
/// Primary path: the Worker's OAuth flow in a Chrome Custom Tab
/// (`flutter_web_auth_2`). The tab is the real browser, so the Google account
/// chooser lists the accounts already on the phone; the callback comes back
/// through `meerafoodi://oauth` and the ticket is exchanged for a session.
/// This only needs the Web OAuth client that is already configured on the
/// Worker.
///
/// Fallback: the native Android account picker (`google_sign_in`). It is only
/// tried when no Custom Tab browser is available, because Credential Manager
/// reports a missing Android OAuth client (package + signing SHA-1) as a
/// "canceled" result after the user picks an account — indistinguishable from
/// a real cancel, which previously left the button doing nothing.
class GoogleAuthFlow {
  GoogleAuthFlow(this.api);

  final MeeraApi api;

  static const String callbackScheme = 'meerafoodi';
  static String? _initialisedClientId;
  static bool _nativeBroken = false;

  Future<GoogleAuthResult> signIn() async {
    final cfg = await api.config();
    final google = cfg['google'];
    final caps = cfg['capabilities'];
    final enabled = (google is Map && google['enabled'] == true) || (caps is Map && caps['google'] == true);
    if (!enabled) return const GoogleAuthResult(GoogleAuthOutcome.notConfigured);
    final clientId = google is Map ? (google['clientId'] ?? '').toString() : '';

    final browser = await _browser();
    if (browser.outcome != GoogleAuthOutcome.browserUnavailable) return browser;

    if (clientId.isNotEmpty && !kIsWeb && defaultTargetPlatform == TargetPlatform.android && !_nativeBroken) {
      final native = await _native(clientId);
      if (native != null) return native;
    }
    return browser;
  }

  Future<GoogleAuthResult?> _native(String clientId) async {
    try {
      if (_initialisedClientId == null) {
        await GoogleSignIn.instance.initialize(serverClientId: clientId);
        _initialisedClientId = clientId;
      } else if (_initialisedClientId != clientId) {
        // initialize() may only run once per process; a changed id falls back to the browser flow.
        return null;
      }
      final account = await GoogleSignIn.instance.authenticate();
      final idToken = account.authentication.idToken;
      if (idToken == null || idToken.isEmpty) {
        return const GoogleAuthResult(GoogleAuthOutcome.failed, method: 'native', detail: 'missing_id_token');
      }
      final res = await api.verifyGoogleIdToken(idToken);
      final profileRaw = res['profile'];
      return GoogleAuthResult(
        GoogleAuthOutcome.success,
        profile: profileRaw is Map ? profileRaw.cast<String, dynamic>() : {'email': account.email, 'name': account.displayName ?? ''},
        method: 'native',
        token: (res['token'] ?? '').toString(),
      );
    } on GoogleSignInException catch (e) {
      debugPrint('[google] native sign-in failed: ${e.code} ${e.description ?? ''}');
      if (e.code == GoogleSignInExceptionCode.canceled || e.code == GoogleSignInExceptionCode.interrupted) {
        // The native picker is only reached after the Custom Tab browser was
        // unavailable, and Credential Manager reports a missing Android OAuth
        // client (package + SHA-1) as `canceled` after an account is chosen.
        // Surface it as a failure instead of a silent cancel so the user never
        // ends up back on the same screen with no feedback.
        return GoogleAuthResult(GoogleAuthOutcome.failed, method: 'native', detail: 'native_${e.code.name}');
      }
      if (e.code == GoogleSignInExceptionCode.clientConfigurationError ||
          e.code == GoogleSignInExceptionCode.providerConfigurationError) {
        _nativeBroken = true;
      }
      return GoogleAuthResult(GoogleAuthOutcome.failed, method: 'native', detail: e.code.name);
    } on ApiException catch (e) {
      debugPrint('[google] worker rejected native ID token: ${e.code} (${e.status})');
      return GoogleAuthResult(GoogleAuthOutcome.failed, method: 'native', detail: 'worker_${e.code}');
    } catch (e) {
      debugPrint('[google] native sign-in error: $e');
      _nativeBroken = true;
      return GoogleAuthResult(GoogleAuthOutcome.failed, method: 'native', detail: 'unexpected');
    }
  }

  Future<GoogleAuthResult> _browser() async {
    String result;
    try {
      result = await FlutterWebAuth2.authenticate(
        url: api.googleStartUri().toString(),
        callbackUrlScheme: callbackScheme,
        // A regular Custom Tab (not Chrome Auth Tab) is the most widely
        // compatible path for a custom-scheme callback; non-ephemeral keeps the
        // browser's signed-in Google accounts so the chooser lists them.
        options: const FlutterWebAuth2Options(preferEphemeral: false, preferAuthTabs: false),
      );
    } on PlatformException catch (e) {
      final code = e.code.toUpperCase();
      if (code == 'CANCELED' || code == 'CANCELLED' || code == 'USER_CANCELED') {
        return const GoogleAuthResult(GoogleAuthOutcome.cancelled, method: 'browser');
      }
      debugPrint('[google] browser sign-in failed: ${e.code} ${e.message ?? ''}');
      return GoogleAuthResult(GoogleAuthOutcome.browserUnavailable, method: 'browser', detail: e.code);
    } catch (e) {
      debugPrint('[google] browser sign-in error: $e');
      return GoogleAuthResult(GoogleAuthOutcome.browserUnavailable, method: 'browser', detail: 'unexpected');
    }
    final uri = Uri.tryParse(result);
    final err = uri?.queryParameters['error'];
    if (uri == null || err != null) {
      return GoogleAuthResult(GoogleAuthOutcome.failed, method: 'browser', detail: err ?? 'bad_callback');
    }
    final ticket = uri.queryParameters['ticket'];
    if (ticket == null || ticket.isEmpty) {
      return const GoogleAuthResult(GoogleAuthOutcome.failed, method: 'browser', detail: 'missing_ticket');
    }
    try {
      final res = await api.exchangeGoogleTicket(ticket);
      final profileRaw = res['profile'];
      return GoogleAuthResult(
        GoogleAuthOutcome.success,
        profile: profileRaw is Map ? profileRaw.cast<String, dynamic>() : const <String, dynamic>{},
        method: 'browser',
        token: (res['token'] ?? '').toString(),
      );
    } on ApiException catch (e) {
      debugPrint('[google] ticket exchange failed: ${e.code} (${e.status})');
      return GoogleAuthResult(GoogleAuthOutcome.failed, method: 'browser', detail: 'exchange_${e.code}');
    }
  }
}
