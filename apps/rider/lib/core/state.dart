import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'app_release.dart';
import 'location_tracker.dart';
import 'models.dart';
import 'permissions.dart';
import 'push.dart';
import 'strings.dart';
import 'updater.dart';

/// App-wide observable state for Meera Foodi Rider: preferences, rider session,
/// online state, active trip and incoming trip requests.
class RiderState extends ChangeNotifier {
  RiderState({required SharedPreferences prefs, required this.api})
      : _prefs = prefs,
        tracker = LocationTracker(api) {
    tracker.onChanged = () {
      if (!_disposed) notifyListeners();
    };
    tracker.tokenProvider = () => _token;
    tracker.notificationTitle = () => t('bgLocationNotifTitle');
    tracker.notificationText = () => t('bgLocationNotifText');
  }

  final SharedPreferences _prefs;
  final RiderApi api;
  final LocationTracker tracker;

  bool _disposed = false;

  @override
  void dispose() {
    _disposed = true;
    tracker.stop();
    super.dispose();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  static const _kLang = 'mr.lang';
  static const _kTheme = 'mr.theme';
  static const _kToken = 'mr.token';
  static const _kProfile = 'mr.profile';
  static const _kFees = 'mr.fees';
  static const _kLoginToken = 'mr.loginToken';
  static const _kBlockCode = 'mr.blockCode';
  static const _kApplication = 'mr.application';
  static const _kPortalUrl = 'mr.portalUrl';
  static const _kBgLocAsked = 'mr.bgLocAsked';
  static const _kNotifAsked = 'mr.notifAsked';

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

  Future<void> setTheme(String code) async {
    await _prefs.setString(_kTheme, switch (code) { 'dark' => 'dark', 'light' => 'light', _ => 'system' });
    _notify();
  }

  // ------------------------------- session -------------------------------
  String? _token;
  MfRiderProfile? _profile;
  MfRiderFees _fees = MfRiderFees.defaults;
  bool _online = false;
  MfRideBooking? _active;
  List<MfRideBooking> _requests = const <MfRideBooking>[];
  int _lastPollMs = 4000;
  int _dataVersion = 0;
  bool _busy = false;
  String? _blockCode;
  MfApplication? _application;
  String _portalUrl = 'https://meerafoodi.xyz/rider';

  String? get token => _token;
  MfRiderProfile? get profile => _profile;
  MfRiderFees get fees => _fees;
  bool get feesLoaded => _prefs.containsKey(_kFees);
  bool get online => _online;
  MfRideBooking? get active => _active;
  List<MfRideBooking> get requests => _requests;
  int get pollMs => _lastPollMs;

  /// Bumped whenever the ledger / trip list changes (trip completed or given
  /// up) so the Trips and Earnings tabs know to refetch.
  int get dataVersion => _dataVersion;
  bool get busy => _busy;

  /// Set when the rider is signed in but the account is not an approved rider.
  String? get blockCode => _blockCode;
  MfApplication? get application => _application;
  String get portalUrl => _portalUrl;

  bool get hasSession => _token != null && _token!.isNotEmpty;
  bool get hasPendingLogin => _prefs.getString(_kLoginToken) != null && _prefs.getString(_kLoginToken)!.isNotEmpty;

  void _setBusy(bool v) {
    _busy = v;
    _notify();
  }

  bool _pushInitStarted = false;

  /// Initialises Firebase push (best-effort) and registers this phone's FCM
  /// token for the signed-in rider; refreshes the registration on token change.
  Future<void> initPush() async {
    if (_pushInitStarted) return;
    _pushInitStarted = true;
    final ok = await MfRiderPush.init();
    if (!ok) return;
    await registerPush();
    MfRiderPush.onTokenRefresh((_) => registerPush());
  }

  /// First launch: asks Android 13+ for notification permission once so a
  /// fresh install prompts automatically for push offer alerts. Denying never
  /// blocks the rider app; foreground polling and the in-app ringtone remain.
  Future<void> ensureNotificationPermissionOnLaunch() async {
    if (_prefs.getBool(_kNotifAsked) ?? false) return;
    await _prefs.setBool(_kNotifAsked, true);
    final st = await RiderPermissions.status();
    if (st.notifications) return;
    await RiderPermissions.requestNotifications();
    _notify();
  }

  /// Registers the current FCM token for the signed-in rider. Safe to call
  /// repeatedly (login, startup, token refresh); failures are ignored.
  Future<void> registerPush() async {
    final tok = _token;
    if (tok == null || tok.isEmpty) return;
    final fcm = await MfRiderPush.token();
    if (fcm == null || fcm.isEmpty) return;
    try {
      await api.registerPushToken(tok, fcm);
    } catch (_) {
      // Push registration must never disturb the rider session.
    }
  }

  /// Loads the cached session from disk (called once before `runApp`).
  void restore() {
    _token = _prefs.getString(_kToken);
    if (_token != null && _token!.isEmpty) _token = null;
    _profile = _decode(_prefs.getString(_kProfile), MfRiderProfile.tryParse);
    final rawFees = _prefs.getString(_kFees);
    if (rawFees != null && rawFees.isNotEmpty) {
      try {
        final decoded = jsonDecode(rawFees);
        if (decoded is Map) _fees = MfRiderFees.fromJson(decoded.cast<String, dynamic>());
      } catch (_) {
        // Corrupt cache — keep defaults.
      }
    }
    _blockCode = _prefs.getString(_kBlockCode);
    _portalUrl = _prefs.getString(_kPortalUrl) ?? _portalUrl;
    _application = _decode(_prefs.getString(_kApplication), MfApplication.tryParse);
    _online = _profile?.online ?? false;
    _active = _profile?.activeBooking;
  }

  static T? _decode<T>(String? raw, T? Function(Object?) parse) {
    if (raw == null || raw.isEmpty) return null;
    try {
      return parse(jsonDecode(raw));
    } catch (_) {
      return null;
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
      final json = await api.latestRiderRelease();
      final release = json == null ? null : MfAppRelease.fromJson(json);
      final newer = release != null && release.hasApk && mfIsNewerVersion(release.version, currentVersion);
      _availableUpdate = newer ? release : null;
      _notify();
      return release != null && release.hasApk ? release : null;
    } finally {
      _updateInFlight = false;
    }
  }

  // ------------------------------- login ---------------------------------
  static const _blockCodes = {
    'application_pending',
    'application_needs_info',
    'application_rejected',
    'not_approved',
    'not_applied',
  };

  /// Exchanges a verified Worker login token (SMS / email / Google) for a rider
  /// session. Returns an empty string on success, or the block code when the
  /// account is not an approved rider (the application summary is stored for
  /// the status screen). Network / server errors are rethrown.
  Future<String> riderLogin(String loginToken) async {
    _setBusy(true);
    try {
      final res = await api.riderLogin(loginToken);
      final token = (res['token'] ?? '').toString();
      final profile = MfRiderProfile.tryParse(res['rider']);
      if (token.isEmpty || profile == null) {
        throw RiderApiException('login_failed');
      }
      _token = token;
      _profile = profile;
      _online = profile.online;
      _active = profile.activeBooking;
      _requests = const <MfRideBooking>[];
      _blockCode = null;
      _application = null;
      if (res['fees'] is Map) _fees = MfRiderFees.fromJson((res['fees'] as Map).cast<String, dynamic>());
      if (res['portalUrl'] != null && res['portalUrl'].toString().isNotEmpty) {
        _portalUrl = res['portalUrl'].toString();
      }
      await _prefs.setString(_kToken, token);
      await _prefs.setString(_kProfile, jsonEncode(profile.toJson()));
      await _prefs.setString(_kFees, jsonEncode(_fees.toJson()));
      await _prefs.setString(_kPortalUrl, _portalUrl);
      await _prefs.remove(_kLoginToken);
      await _prefs.remove(_kBlockCode);
      await _prefs.remove(_kApplication);
      unawaited(registerPush());
      _setBusy(false);
      return '';
    } on RiderApiException catch (e) {
      if (_blockCodes.contains(e.code)) {
        _blockCode = e.code;
        _application = MfApplication.tryParse(e.data['application']);
        if (e.data['portalUrl'] != null && e.data['portalUrl'].toString().isNotEmpty) {
          _portalUrl = e.data['portalUrl'].toString();
        }
        await _prefs.setString(_kLoginToken, loginToken);
        await _prefs.setString(_kBlockCode, e.code);
        await _prefs.setString(_kPortalUrl, _portalUrl);
        if (_application != null) {
          await _prefs.setString(_kApplication, jsonEncode(_application!.toJson()));
        } else {
          await _prefs.remove(_kApplication);
        }
        _setBusy(false);
        return e.code;
      }
      _setBusy(false);
      rethrow;
    } catch (e) {
      _setBusy(false);
      rethrow;
    }
  }

  /// Re-checks the pending application after the rider has been approved.
  Future<String> refreshStatus() async {
    final loginToken = _prefs.getString(_kLoginToken);
    if (loginToken == null || loginToken.isEmpty) return _blockCode ?? 'not_applied';
    return riderLogin(loginToken);
  }

  /// Forgets the pending login / application so another number can be used.
  Future<void> clearBlock() async {
    _blockCode = null;
    _application = null;
    await _prefs.remove(_kLoginToken);
    await _prefs.remove(_kBlockCode);
    await _prefs.remove(_kApplication);
    _notify();
  }

  /// Called when the Worker rejects the stored rider token.
  Future<void> sessionExpired() async {
    await _clearSession(notify: true);
  }

  Future<void> logout() async {
    if (_token != null) {
      try {
        await api.setStatus(_token!, online: false);
      } catch (_) {
        // Best effort: the online heartbeat expires by itself in 2 minutes.
      }
    }
    await _clearSession(notify: true);
  }

  Future<void> _clearSession({required bool notify}) async {
    tracker.stop();
    _token = null;
    _profile = null;
    _online = false;
    _active = null;
    _requests = const <MfRideBooking>[];
    await _prefs.remove(_kToken);
    await _prefs.remove(_kProfile);
    if (notify) _notify();
  }

  // --------------------------- server sync -------------------------------
  void _applyProfile(MfRiderProfile p) {
    _profile = p;
    _online = p.online;
    _active = p.activeBooking;
    unawaited(_prefs.setString(_kProfile, jsonEncode(p.toJson())));
  }

  /// Refreshes profile, fees and active booking from `GET /v1/rider/me`.
  /// Returns false when the session is no longer valid (logged out).
  Future<bool> refreshMe({bool silent = false}) async {
    final tok = _token;
    if (tok == null) return false;
    try {
      final res = await api.me(tok);
      final p = MfRiderProfile.tryParse(res['rider']);
      if (p == null) return true;
      if (res['fees'] is Map) {
        _fees = MfRiderFees.fromJson((res['fees'] as Map).cast<String, dynamic>());
        await _prefs.setString(_kFees, jsonEncode(_fees.toJson()));
      }
      _applyProfile(p);
      if (!silent) _notify();
      return true;
    } on RiderApiException catch (e) {
      if (e.isAuthError || e.code == 'not_approved') {
        await sessionExpired();
        return false;
      }
      rethrow;
    }
  }

  /// Submits a rider profile change request. The approved profile stays
  /// unchanged until an admin approves it; the pending request is stored on
  /// the rider record and survives restarts.
  Future<void> submitProfileChanges(Map<String, String> changes) async {
    final tok = _token;
    if (tok == null || tok.isEmpty) throw RiderApiException('invalid_token', status: 401);
    try {
      final res = await api.requestProfile(tok, changes);
      final p = MfRiderProfile.tryParse(res['rider']);
      if (p != null) {
        _applyProfile(p);
        _notify();
      }
    } on RiderApiException catch (e) {
      if (e.isAuthError) await sessionExpired();
      rethrow;
    }
  }

  /// Whether the one-time background-location explanation dialog was shown.
  bool get bgLocPromptSeen => _prefs.getBool(_kBgLocAsked) ?? false;

  Future<void> markBgLocPromptSeen() => _prefs.setBool(_kBgLocAsked, true);

  /// Current Android runtime permission state (foreground location, background
  /// location, notifications). Safe no-op on hosts without the native channel.
  Future<RiderPermissionStatus> permissionStatus() => RiderPermissions.status();

  /// Re-reads background location permission state without prompting.
  Future<bool> refreshBackgroundPermission() async {
    await tracker.refreshBackgroundPermission();
    _notify();
    return tracker.backgroundGranted;
  }

  /// Asks Android for "Allow all the time" location (Android 10 dialog,
  /// Android 11+ opens the app settings page — the UI re-checks on resume).
  Future<String> requestBackgroundLocation() async {
    final result = await tracker.requestBackgroundPermission();
    _notify();
    return result;
  }

  /// Re-checks permissions/GPS after returning from Android settings.
  Future<void> recheckLocationPermissions() => tracker.recheckOnResume();

  /// Turns the rider online / offline. Going online needs a GPS fix and the
  /// location permission; throws [RiderApiException] when the server call fails.
  Future<void> setOnline(bool value) async {
    final tok = _token;
    if (tok == null) return;
    _setBusy(true);
    try {
      if (value) {
        final ok = await tracker.start();
        if (!ok) {
          _setBusy(false);
          return;
        }
      }
      await api.setStatus(tok, online: value);
      _online = value;
      if (!value) {
        if (_active == null) tracker.stop();
        _requests = const <MfRideBooking>[];
      }
      _setBusy(false);
    } on RiderApiException {
      if (value) tracker.stop();
      _setBusy(false);
      rethrow;
    }
  }

  /// Polls `GET /v1/rider/requests` (also refreshes the online heartbeat).
  /// Returns false when the session became invalid.
  Future<bool> pollRequests() async {
    final tok = _token;
    if (tok == null) return false;
    try {
      final snap = await api.requests(tok);
      final hadActive = _active?.id;
      _lastPollMs = snap.pollMs.clamp(2000, 15000);
      _active = snap.booking;
      _requests = snap.requests;
      if (_online && !snap.online && snap.booking == null) {
        // Heartbeat lapsed (e.g. after a network gap): re-arm it once.
        try {
          await api.setStatus(tok, online: true);
        } catch (_) {
          // Ignore; the next poll retries.
        }
      }
      if (_profile != null && _profile!.online != snap.online) {
        _profile = MfRiderProfile(
          id: _profile!.id,
          status: _profile!.status,
          fullName: _profile!.fullName,
          phone: _profile!.phone,
          email: _profile!.email,
          vehicleType: _profile!.vehicleType,
          vehicleModel: _profile!.vehicleModel,
          vehicleReg: _profile!.vehicleReg,
          licenceNumber: _profile!.licenceNumber,
          payoutAccount: _profile!.payoutAccount,
          approvedAt: _profile!.approvedAt,
          rating: _profile!.rating,
          ratingCount: _profile!.ratingCount,
          trips: _profile!.trips,
          online: snap.online,
          activeBooking: snap.booking,
          profileRequest: _profile!.profileRequest,
        );
      }
      _notify();
      // Keep GPS (foreground service) alive while online or on an active trip,
      // including after an app restart or a dropped stream; stop when offline
      // with no active trip.
      final hasActive = snap.booking != null && snap.booking!.isActive;
      final shouldTrack = hasActive || _online || snap.online;
      if (shouldTrack && !tracker.running) {
        unawaited(tracker.start());
      } else if (snap.booking == null && !shouldTrack && tracker.running) {
        tracker.stop();
      }
      if (hadActive != _active?.id && _active == null) unawaited(refreshMe(silent: true));
      return true;
    } on RiderApiException catch (e) {
      if (e.isAuthError) {
        await sessionExpired();
        return false;
      }
      rethrow;
    }
  }

  Future<MfRideBooking> accept(String id) async {
    final tok = _token;
    if (tok == null) throw RiderApiException('invalid_token', status: 401);
    final b = await api.accept(tok, id);
    _active = b;
    _requests = const <MfRideBooking>[];
    unawaited(tracker.start());
    _notify();
    return b;
  }

  Future<void> decline(String id) async {
    final tok = _token;
    if (tok == null) return;
    await api.decline(tok, id);
    _requests = _requests.where((r) => r.id != id).toList(growable: false);
    _notify();
  }

  void _setActive(MfRideBooking b) {
    _active = b;
    _notify();
  }

  Future<MfRideBooking> arrive() async {
    final tok = _token;
    final id = _active?.id;
    if (tok == null || id == null) throw RiderApiException('no_active_booking');
    final b = await api.arrive(tok, id);
    _setActive(b);
    return b;
  }

  Future<MfRideBooking> startTrip(String otp) async {
    final tok = _token;
    final id = _active?.id;
    if (tok == null || id == null) throw RiderApiException('no_active_booking');
    final b = await api.start(tok, id, otp);
    _setActive(b);
    return b;
  }

  /// Order arrived at store -> picked up (items collected, heading to customer).
  Future<MfRideBooking> pickupOrder() async {
    final tok = _token;
    final id = _active?.id;
    if (tok == null || id == null) throw RiderApiException('no_active_booking');
    final b = await api.pickupOrder(tok, id);
    _setActive(b);
    return b;
  }

  /// Custom order: updates the extra amount added because the real shop price
  /// was higher. The returned booking already carries the recalculated total,
  /// which becomes the new cash-to-collect amount.
  Future<MfRideBooking> addExtraPrice(int extra) async {
    final tok = _token;
    final id = _active?.id;
    if (tok == null || id == null) throw RiderApiException('no_active_booking');
    final b = await api.extraPrice(tok, id, extra);
    _setActive(b);
    return b;
  }

  /// Order delivery handoff: verifies the customer's 4-digit PIN, logs the
  /// delivery + commission ledger entries and clears the active trip.
  Future<MfRideBooking> deliverOrder(String otp) async {
    final tok = _token;
    final id = _active?.id;
    if (tok == null || id == null) throw RiderApiException('no_active_booking');
    final b = await api.deliverOrder(tok, id, otp);
    _active = null;
    _requests = const <MfRideBooking>[];
    _dataVersion++;
    if (!_online) tracker.stop();
    _notify();
    unawaited(refreshMe(silent: true));
    return b;
  }

  Future<MfRideBooking> completeTrip() async {
    final tok = _token;
    final id = _active?.id;
    if (tok == null || id == null) throw RiderApiException('no_active_booking');
    final b = await api.complete(tok, id);
    _active = null;
    _requests = const <MfRideBooking>[];
    _dataVersion++;
    if (!_online) tracker.stop();
    _notify();
    unawaited(refreshMe(silent: true));
    return b;
  }

  Future<void> cancelTrip() async {
    final tok = _token;
    final id = _active?.id;
    if (tok == null || id == null) return;
    await api.cancelTrip(tok, id);
    _active = null;
    _requests = const <MfRideBooking>[];
    _dataVersion++;
    if (!_online) tracker.stop();
    _notify();
  }
}
