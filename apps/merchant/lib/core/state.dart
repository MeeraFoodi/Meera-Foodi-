import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'app_release.dart';
import 'models.dart';
import 'strings.dart';
import 'updater.dart';

/// App-wide observable state for Meera Foodi Merchant: preferences, partner
/// session, application approval status, fees and the in-app update check.
///
/// The partner login payload is returned for every application status, so the
/// approval gate lives here: the root shell only opens when the stored
/// application is `approved`; pending / needs_info / rejected applications
/// stay on the status screen (with refresh + resubmit).
class MerchantState extends ChangeNotifier {
  MerchantState({required SharedPreferences prefs, required this.api}) : _prefs = prefs;

  final SharedPreferences _prefs;
  final MerchantApi api;

  bool _disposed = false;

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  static const _kLang = 'mm.lang';
  static const _kTheme = 'mm.theme';
  static const _kToken = 'mm.token';
  static const _kApplication = 'mm.application';
  static const _kFees = 'mm.fees';

  // ----------------------------- preferences -----------------------------
  String get langCode => _prefs.getString(_kLang) ?? MfStrings.bnCode;
  bool get isBn => langCode == MfStrings.bnCode;
  MfStrings get strings => MfStrings(isBn);
  String t(String key, {Map<String, String>? args}) => strings(key, args: args);
  String get themeCode => _prefs.getString(_kTheme) ?? 'system';

  Future<void> setLang(String code) async {
    await _prefs.setString(_kLang, code == MfStrings.enCode ? MfStrings.enCode : MfStrings.bnCode);
    _notify();
  }

  Future<void> toggleLang() => setLang(isBn ? MfStrings.enCode : MfStrings.bnCode);

  Future<void> setTheme(String code) async {
    await _prefs.setString(_kTheme, switch (code) { 'dark' => 'dark', 'light' => 'light', _ => 'system' });
    _notify();
  }

  // ------------------------------- session -------------------------------
  String? _token;
  MfApplication? _application;
  MfMerchantFees _fees = MfMerchantFees.defaults;
  bool _feesLoaded = false;
  int _ledgerBalance = 0;
  int _ledgerCount = 0;
  bool _sessionChecked = false;

  String? get token => _token;
  MfApplication? get application => _application;
  MfMerchantFees get fees => _fees;
  bool get feesLoaded => _feesLoaded;
  int get ledgerBalance => _ledgerBalance;
  int get ledgerCount => _ledgerCount;

  bool get hasSession => _token != null && _token!.isNotEmpty;
  bool get isApproved => _application?.isApproved ?? false;

  /// True after at least one `GET /v1/partner/me` succeeded in this run.
  bool get sessionChecked => _sessionChecked;

  /// Loads the cached session from disk (called once before `runApp`).
  void restore() {
    _token = _prefs.getString(_kToken);
    if (_token != null && _token!.isEmpty) _token = null;
    final rawApp = _prefs.getString(_kApplication);
    if (rawApp != null && rawApp.isNotEmpty) {
      try {
        _application = MfApplication.tryParse(jsonDecode(rawApp));
      } catch (_) {
        _application = null;
      }
    }
    final rawFees = _prefs.getString(_kFees);
    if (rawFees != null && rawFees.isNotEmpty) {
      try {
        final decoded = jsonDecode(rawFees);
        if (decoded is Map) {
          _fees = _feesFromJson(mfMap(decoded));
          _feesLoaded = true;
        }
      } catch (_) {
        // Corrupt cache — keep defaults.
      }
    }
  }

  static MfMerchantFees _feesFromJson(Map<String, dynamic> j) {
    // Accept either the full `/v1/partner/fees` body (`{fees: {merchant:…}}`)
    // or just the merchant block.
    if (j['merchant'] is Map) return MfMerchantFees.fromFees(j);
    if (j['fees'] is Map) return MfMerchantFees.fromFees(mfMap(j['fees']));
    return MfMerchantFees.fromFees({'merchant': j});
  }

  Future<void> _persistSession() async {
    final tok = _token;
    if (tok == null || tok.isEmpty) {
      await _prefs.remove(_kToken);
    } else {
      await _prefs.setString(_kToken, tok);
    }
    final app = _application;
    if (app == null) {
      await _prefs.remove(_kApplication);
    } else {
      await _prefs.setString(_kApplication, jsonEncode(app.toJson()));
    }
  }

  Future<void> _persistFees() async {
    await _prefs.setString(
      _kFees,
      jsonEncode({
        'payoutFeeBdt': _fees.payoutFeeBdt,
        'payoutFeePct': _fees.payoutFeePct,
        'minPayoutBdt': _fees.minPayoutBdt,
        'payoutScheduleBn': _fees.payoutScheduleBn,
        'payoutScheduleEn': _fees.payoutScheduleEn,
        'noteBn': _fees.noteBn,
        'noteEn': _fees.noteEn,
        'categories': [
          for (final c in _fees.categories) {'id': c.id, 'nameBn': c.nameBn, 'nameEn': c.nameEn, 'pct': c.pct},
        ],
      }),
    );
  }

  /// Public fee schedule (`GET /v1/partner/fees`) for the registration form.
  Future<void> loadFees() async {
    try {
      final res = await api.fees();
      if (res['fees'] is Map) {
        _fees = MfMerchantFees.fromFees(mfMap(res['fees']));
        _feesLoaded = true;
        await _persistFees();
        _notify();
      }
    } catch (_) {
      // Offline: keep bundled defaults; the form still works.
    }
  }

  // ------------------------------ app update -----------------------------
  MfAppRelease? _availableUpdate;
  bool _updateInFlight = false;
  bool _updatePrompted = false;
  String? _currentVersion;

  MfAppRelease? get availableUpdate => _availableUpdate;
  String get currentVersion => _currentVersion ?? kAppVersion;
  bool get updatePrompted => _updatePrompted;

  void markUpdatePrompted() {
    _updatePrompted = true;
  }

  Future<MfAppRelease?> refreshUpdate() async {
    if (_updateInFlight) return _availableUpdate;
    _updateInFlight = true;
    try {
      _currentVersion ??= await MfUpdater.currentVersion();
      final json = await api.latestMerchantRelease();
      final release = json == null ? null : MfAppRelease.fromJson(json);
      final newer = release != null && release.hasApk && mfIsNewerVersion(release.version, currentVersion);
      _availableUpdate = newer ? release : null;
      _notify();
      return release != null && release.hasApk ? release : null;
    } finally {
      _updateInFlight = false;
    }
  }

  // -------------------------------- login --------------------------------
  Future<void> requestOtp(String phone) async {
    await api.partnerOtpRequest(phone);
  }

  /// Stores the partner login payload (`{application, token}`) after a
  /// successful OTP verify or Google ticket exchange. Works for every
  /// application status; the root gate decides where to route.
  Future<void> adoptLoginPayload(Map<String, dynamic> payload) async {
    final token = mfStr(payload['token']);
    final app = MfApplication.tryParse(payload['application']);
    if (token.isEmpty || app == null) {
      throw MerchantApiException('server_error');
    }
    _token = token;
    _application = app;
    _sessionChecked = true;
    await _persistSession();
    _notify();
  }

  Future<void> verifyOtp(String phone, String code) async {
    final res = await api.partnerOtpVerify(phone, code);
    await adoptLoginPayload(res);
  }

  Future<void> googleLogin(String ticket) async {
    final res = await api.partnerGoogleLogin(ticket);
    await adoptLoginPayload(res);
  }

  // ----------------------------- application -----------------------------
  /// Submits a new application (no token yet) or resubmits the current one
  /// (with the stored partner token). Returns the server application, which
  /// is also stored as the active session.
  Future<MfApplication> submitApplication(Map<String, dynamic> data) async {
    final useToken = hasSession ? _token : null;
    final res = await api.apply(data, token: useToken);
    final token = mfStr(res['token']);
    final app = MfApplication.tryParse(res['application']);
    if (token.isEmpty || app == null) {
      throw MerchantApiException('server_error');
    }
    _token = token;
    _application = app;
    _sessionChecked = false;
    await _persistSession();
    _notify();
    return app;
  }

  /// Refreshes application status, fees and ledger summary from
  /// `GET /v1/partner/me`. Returns false when the session is no longer valid.
  Future<bool> refreshMe({bool silent = false}) async {
    final tok = _token;
    if (tok == null || tok.isEmpty) return false;
    try {
      final res = await api.me(tok);
      final app = MfApplication.tryParse(res['application']);
      if (app != null) _application = app;
      if (res['fees'] is Map) {
        _fees = MfMerchantFees.fromFees(mfMap(res['fees']));
        _feesLoaded = true;
      }
      _ledgerBalance = mfInt(res['ledgerBalance']);
      _ledgerCount = mfInt(res['ledgerCount']);
      _sessionChecked = true;
      await _persistSession();
      await _persistFees();
      _notify();
      return true;
    } on MerchantApiException catch (e) {
      if (e.isAuthError) {
        await sessionExpired();
        return false;
      }
      rethrow;
    }
  }

  /// Re-checks the application (used by pull-to-refresh / the refresh button
  /// on the status screen). Throws [MerchantApiException] on network failure.
  Future<bool> refreshStatus() => refreshMe();

  Future<MfApplication> updateAccount(Map<String, dynamic> account) async {
    final tok = _token;
    if (tok == null || tok.isEmpty) throw MerchantApiException('invalid_token', status: 401);
    final res = await api.updateAccount(tok, account);
    final app = MfApplication.tryParse(res['application']);
    if (app != null) {
      _application = app;
      await _persistSession();
      _notify();
    }
    return app ?? _application!;
  }

  /// Submits a shop profile change request. The approved application stays
  /// unchanged until an admin approves the request; the pending request is
  /// stored on the application and survives restarts.
  Future<void> submitProfileChanges(Map<String, String> changes) async {
    final tok = _token;
    if (tok == null || tok.isEmpty) throw MerchantApiException('invalid_token', status: 401);
    try {
      final res = await api.requestProfile(tok, changes);
      final app = MfApplication.tryParse(res['application']);
      if (app != null) {
        _application = app;
        await _persistSession();
        _notify();
      }
    } on MerchantApiException catch (e) {
      if (e.isAuthError) await sessionExpired();
      rethrow;
    }
  }

  // -------------------------------- logout -------------------------------
  Future<void> sessionExpired() async {
    _token = null;
    _application = null;
    _sessionChecked = false;
    _ledgerBalance = 0;
    _ledgerCount = 0;
    await _persistSession();
    _notify();
  }

  Future<void> logout() => sessionExpired();

  // -------------------------- guard helper for API ------------------------
  /// Runs an authenticated call, expiring the session automatically when the
  /// Worker rejects the token. Rethrows other errors.
  Future<T> guarded<T>(Future<T> Function(String token) call) async {
    final tok = _token;
    if (tok == null || tok.isEmpty) throw MerchantApiException('invalid_token', status: 401);
    try {
      return await call(tok);
    } on MerchantApiException catch (e) {
      if (e.isAuthError) {
        await sessionExpired();
      }
      rethrow;
    }
  }
}
