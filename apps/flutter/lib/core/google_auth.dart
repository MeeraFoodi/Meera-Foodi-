import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';
import 'package:google_sign_in/google_sign_in.dart';

import 'api.dart';

enum GoogleAuthOutcome { success, cancelled, failed, notConfigured, browserUnavailable }

class GoogleAuthResult {
  const GoogleAuthResult(this.outcome, {this.profile = const <String, dynamic>{}, this.method = ''});

  final GoogleAuthOutcome outcome;
  final Map<String, dynamic> profile;

  /// `native` (Credential Manager account picker) or `browser` (Chrome auth tab).
  final String method;

  String get email => (profile['email'] ?? '').toString();
  String get name => (profile['name'] ?? '').toString().trim();
}

/// Google Sign-In for the customer app.
///
/// 1. Native Android account picker (`google_sign_in`) using the Worker's public
///    web client id as `serverClientId`; the resulting ID token is verified by
///    `POST /v1/auth/google/token`.
/// 2. If the native flow is not available (Android OAuth client not registered
///    yet, no Play services, …) we fall back to the Worker's OAuth flow in a
///    Chrome auth tab, which shares the browser's signed-in Google accounts and
///    returns to the app through the `meerafoodi://oauth` callback.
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

    if (clientId.isNotEmpty && !kIsWeb && defaultTargetPlatform == TargetPlatform.android && !_nativeBroken) {
      final native = await _native(clientId);
      if (native != null) return native;
    }
    return _browser();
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
      if (idToken == null || idToken.isEmpty) return null;
      final res = await api.verifyGoogleIdToken(idToken);
      final profileRaw = res['profile'];
      return GoogleAuthResult(
        GoogleAuthOutcome.success,
        profile: profileRaw is Map ? profileRaw.cast<String, dynamic>() : {'email': account.email, 'name': account.displayName ?? ''},
        method: 'native',
      );
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled || e.code == GoogleSignInExceptionCode.interrupted) {
        return const GoogleAuthResult(GoogleAuthOutcome.cancelled);
      }
      if (e.code == GoogleSignInExceptionCode.clientConfigurationError ||
          e.code == GoogleSignInExceptionCode.providerConfigurationError) {
        _nativeBroken = true;
      }
      return null;
    } on ApiException {
      // Worker rejected the ID token; the browser flow still works independently.
      return null;
    } catch (_) {
      _nativeBroken = true;
      return null;
    }
  }

  Future<GoogleAuthResult> _browser() async {
    String result;
    try {
      result = await FlutterWebAuth2.authenticate(
        url: api.googleStartUri().toString(),
        callbackUrlScheme: callbackScheme,
      );
    } on PlatformException catch (e) {
      if (e.code == 'CANCELED') return const GoogleAuthResult(GoogleAuthOutcome.cancelled);
      return const GoogleAuthResult(GoogleAuthOutcome.browserUnavailable);
    } catch (_) {
      return const GoogleAuthResult(GoogleAuthOutcome.browserUnavailable);
    }
    final uri = Uri.tryParse(result);
    if (uri == null || uri.queryParameters['error'] != null) return const GoogleAuthResult(GoogleAuthOutcome.failed);
    final ticket = uri.queryParameters['ticket'];
    if (ticket == null || ticket.isEmpty) return const GoogleAuthResult(GoogleAuthOutcome.failed);
    try {
      final res = await api.exchangeGoogleTicket(ticket);
      final profileRaw = res['profile'];
      return GoogleAuthResult(
        GoogleAuthOutcome.success,
        profile: profileRaw is Map ? profileRaw.cast<String, dynamic>() : const <String, dynamic>{},
        method: 'browser',
      );
    } on ApiException {
      return const GoogleAuthResult(GoogleAuthOutcome.failed);
    }
  }
}
