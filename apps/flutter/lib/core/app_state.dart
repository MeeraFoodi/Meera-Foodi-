import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'app_release.dart';
import 'booking.dart';
import 'catalog.dart';
import 'images.dart';
import 'place.dart';
import 'strings.dart';
import 'updater.dart';

/// Signed-in (or guest) session stored on the device.
class MfSession {
  const MfSession({required this.name, required this.contact, required this.provider, this.guest = false});

  final String name;
  final String contact;
  final String provider;
  final bool guest;

  Map<String, dynamic> toJson() => {'name': name, 'contact': contact, 'provider': provider, 'guest': guest};

  factory MfSession.fromJson(Map<String, dynamic> j) => MfSession(
        name: (j['name'] ?? '').toString(),
        contact: (j['contact'] ?? '').toString(),
        provider: (j['provider'] ?? '').toString(),
        guest: j['guest'] == true,
      );

  static const guestSession = MfSession(name: '', contact: '', provider: 'guest', guest: true);
}

/// App-wide observable state: preferences, session, cart and favourites.
///
/// Everything is persisted locally with [SharedPreferences]; nothing here
/// pretends to be synced to a server that does not exist yet.
class AppState extends ChangeNotifier {
  AppState({
    required SharedPreferences prefs,
    required this.catalog,
    required this.api,
    this.images = MfImages.blank,
  }) : _prefs = prefs;

  final SharedPreferences _prefs;
  final MfCatalog catalog;
  final MeeraApi api;
  final MfImages images;

  // Selected bottom-navigation tab. Kept in memory only; the shell listens to
  // changes so any pushed route can jump back to a tab.
  int _tabIndex = 0;
  int get tabIndex => _tabIndex;

  void selectTab(int index) {
    if (index < 0 || index > 4 || index == _tabIndex) return;
    _tabIndex = index;
    notifyListeners();
  }

  // In-app update state (checked against the Worker `/v1/app/latest`).
  MfAppRelease? _availableUpdate;
  bool _updateInFlight = false;
  bool _updatePrompted = false;
  String? _currentVersion;

  /// Newer release advertised by the server, if any (null when up to date or
  /// not checked yet).
  MfAppRelease? get availableUpdate => _availableUpdate;

  /// Installed version (falls back to [kAppVersion] before the first check).
  String get currentVersion => _currentVersion ?? kAppVersion;

  bool get updatePrompted => _updatePrompted;

  void markUpdatePrompted() {
    _updatePrompted = true;
  }

  /// Asks the Worker for the latest release and compares it with the installed
  /// version. Throws [ApiException] when the check fails so callers can show an
  /// error; silent callers catch it.
  Future<MfAppRelease?> refreshUpdate() async {
    if (_updateInFlight) return _availableUpdate;
    _updateInFlight = true;
    try {
      _currentVersion ??= await MfUpdater.currentVersion();
      final release = await api.latestAppRelease();
      final newer = release != null && mfIsNewerVersion(release.version, currentVersion);
      _availableUpdate = newer ? release : null;
      notifyListeners();
      return release;
    } finally {
      _updateInFlight = false;
    }
  }

  static const _kOnboarded = 'mf.onboarded';
  static const _kLang = 'mf.lang';
  static const _kTheme = 'mf.theme';
  static const _kArea = 'mf.area';
  static const _kAddress = 'mf.address';
  static const _kLat = 'mf.lat';
  static const _kLng = 'mf.lng';
  static const _kPlace = 'mf.place';
  static const _kSession = 'mf.session';
  static const _kCart = 'mf.cart';
  static const _kFavs = 'mf.favs';
  static const _kBookingActivePrefix = 'mf.booking.active.';
  static const _kBookingHistory = 'mf.bookings';

  bool get onboarded => _prefs.getBool(_kOnboarded) ?? false;

  String get langCode => _prefs.getString(_kLang) ?? MfStrings.bnCode;

  bool get isBn => langCode == MfStrings.bnCode;

  MfStrings get strings => MfStrings(isBn);

  String t(String key) => strings(key);

  String get themeCode => _prefs.getString(_kTheme) ?? 'system';

  String? get areaId => _prefs.getString(_kArea);

  String get address => _prefs.getString(_kAddress) ?? '';

  MfArea? get area {
    final id = areaId;
    if (id == null || id.isEmpty) return null;
    return catalog.area(id);
  }

  /// Header label for the chosen location: the picked place's name when the
  /// user chose a searched / map / GPS place, otherwise the bundled area name.
  String get areaLabel {
    final p = homePlace;
    if (p != null && !p.isArea) return p.title(catalog, isBn: isBn);
    return area?.label(isBn) ?? '';
  }

  /// Searched / map / GPS place saved with the area (null when the user only
  /// picked an area from the list).
  MfPlace? get homePlace {
    final raw = _prefs.getString(_kPlace);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        final p = MfPlace.fromJson(decoded.cast<String, dynamic>());
        if (p.label.isNotEmpty) return p;
      }
    } catch (_) {
      // Corrupt entry is ignored.
    }
    return null;
  }

  /// Best point to start a Ride / Parcel from: the exact saved place, else the
  /// chosen area centre.
  MfPlace? get startPlace {
    final p = homePlace;
    if (p != null) return p;
    final a = area;
    return a == null ? null : MfPlace.fromArea(a, isBn: isBn);
  }

  String get displayAddress {
    final place = homePlace;
    final parts = <String>[
      if (place != null && !place.isArea) place.label else if (area != null) area!.label(isBn),
      if (address.trim().isNotEmpty) address.trim(),
    ];
    return parts.join(', ');
  }

  MfSession? get session {
    final raw = _prefs.getString(_kSession);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) return MfSession.fromJson(decoded.cast<String, dynamic>());
    } catch (_) {
      // Corrupt session is treated as logged out.
    }
    return null;
  }

  bool get isLoggedIn => session != null && !session!.guest;

  Future<void> completeOnboarding() async {
    await _prefs.setBool(_kOnboarded, true);
    notifyListeners();
  }

  Future<void> setLang(String code) async {
    await _prefs.setString(_kLang, code == MfStrings.enCode ? MfStrings.enCode : MfStrings.bnCode);
    notifyListeners();
  }

  Future<void> toggleLang() => setLang(isBn ? MfStrings.enCode : MfStrings.bnCode);

  Future<void> setTheme(String code) async {
    await _prefs.setString(_kTheme, const ['system', 'light', 'dark'].contains(code) ? code : 'system');
    notifyListeners();
  }

  /// Exact point chosen on the map or from GPS (null when the user only
  /// picked an area from the list).
  double? get pinLat => _prefs.getDouble(_kLat);
  double? get pinLng => _prefs.getDouble(_kLng);
  bool get hasPin => pinLat != null && pinLng != null;

  Future<void> setArea(String id, String addressLine, {double? lat, double? lng, MfPlace? place}) async {
    await _prefs.setString(_kArea, id);
    await _prefs.setString(_kAddress, addressLine.trim());
    final pLat = lat ?? place?.lat;
    final pLng = lng ?? place?.lng;
    if (pLat != null && pLng != null) {
      await _prefs.setDouble(_kLat, pLat);
      await _prefs.setDouble(_kLng, pLng);
    } else {
      await _prefs.remove(_kLat);
      await _prefs.remove(_kLng);
    }
    if (place != null && !place.isArea) {
      await _prefs.setString(_kPlace, jsonEncode(place.copyWith(areaId: id).toJson()));
    } else {
      await _prefs.remove(_kPlace);
    }
    notifyListeners();
  }

  Future<void> setSession(MfSession session) async {
    await _prefs.setString(_kSession, jsonEncode(session.toJson()));
    notifyListeners();
  }

  Future<void> logout() async {
    await _prefs.remove(_kSession);
    notifyListeners();
  }


  // --------------------------- Bookings (v2.2) ---------------------------

  /// Id of the unfinished ride / parcel booking for [kind] (`ride` or
  /// `parcel`), kept on this device so the screen can resume live tracking
  /// after the app is reopened.
  String? activeBookingId(String kind) {
    final id = _prefs.getString('$_kBookingActivePrefix$kind');
    return (id == null || id.isEmpty) ? null : id;
  }

  /// Device-local booking history (newest first, capped at 30), shared by the
  /// Ride and Parcel history sheets.
  List<MfBooking> get bookingHistory {
    final raw = _prefs.getString(_kBookingHistory);
    if (raw == null || raw.isEmpty) return const <MfBooking>[];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const <MfBooking>[];
      final out = <MfBooking>[];
      for (final item in decoded) {
        final b = MfBooking.tryParse(item);
        if (b != null) out.add(b);
      }
      out.sort((a, b) => b.createdAt.compareTo(a.createdAt));
      return out;
    } catch (_) {
      return const <MfBooking>[];
    }
  }

  List<MfBooking> historyOf(String kind) => bookingHistory.where((b) => b.kind == kind).toList(growable: false);

  /// Saves the latest server view of [booking] locally. Active bookings also
  /// become the resume pointer for their kind; finished ones clear it (when
  /// the pointer still matches).
  Future<void> saveBooking(MfBooking booking) async {
    final list = bookingHistory.toList();
    list.removeWhere((b) => b.id == booking.id);
    if (booking.id.isNotEmpty) list.insert(0, booking);
    await _prefs.setString(
      _kBookingHistory,
      jsonEncode(list.take(30).map((b) => b.toJson()).toList()),
    );
    final key = '$_kBookingActivePrefix${booking.kind}';
    if (booking.isActive) {
      await _prefs.setString(key, booking.id);
    } else if (_prefs.getString(key) == booking.id) {
      await _prefs.remove(key);
    }
    notifyListeners();
  }

  Future<void> clearActiveBooking(String kind) async {
    await _prefs.remove('$_kBookingActivePrefix$kind');
    notifyListeners();
  }

  // ----------------------------- Cart -----------------------------

  Map<String, int> get cart {
    final raw = _prefs.getString(_kCart);
    if (raw == null || raw.isEmpty) return const {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map) {
        final out = <String, int>{};
        decoded.forEach((k, v) {
          final qty = v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0;
          if (qty > 0) out[k.toString()] = qty;
        });
        return out;
      }
    } catch (_) {
      // ignore malformed cart
    }
    return const {};
  }

  int get cartCount => cart.values.fold(0, (sum, qty) => sum + qty);

  int qtyOf(String productId) => cart[productId] ?? 0;

  int get cartSubtotal {
    var total = 0;
    cart.forEach((id, qty) {
      final p = catalog.product(id);
      if (p != null) total += p.price * qty;
    });
    return total;
  }

  int get cartDelivery {
    final c = cart;
    if (c.isEmpty) return 0;
    var maxFee = 0;
    c.forEach((id, _) {
      final p = catalog.product(id);
      if (p == null) return;
      final s = catalog.store(p.storeId);
      if (s != null && s.fee > maxFee) maxFee = s.fee;
    });
    return maxFee;
  }

  Map<String, MfProduct> get cartProducts {
    final out = <String, MfProduct>{};
    for (final id in cart.keys) {
      final p = catalog.product(id);
      if (p != null) out[id] = p;
    }
    return out;
  }

  Future<void> _saveCart(Map<String, int> next) async {
    if (next.isEmpty) {
      await _prefs.remove(_kCart);
    } else {
      await _prefs.setString(_kCart, jsonEncode(next));
    }
    notifyListeners();
  }

  Future<void> addToCart(String productId) async {
    if (catalog.product(productId) == null) return;
    final next = Map<String, int>.from(cart);
    next[productId] = (next[productId] ?? 0) + 1;
    await _saveCart(next);
  }

  Future<void> removeFromCart(String productId) async {
    final next = Map<String, int>.from(cart);
    final qty = (next[productId] ?? 0) - 1;
    if (qty <= 0) {
      next.remove(productId);
    } else {
      next[productId] = qty;
    }
    await _saveCart(next);
  }

  Future<void> removeProductFromCart(String productId) async {
    final next = Map<String, int>.from(cart)..remove(productId);
    await _saveCart(next);
  }

  Future<void> clearCart() => _saveCart({});

  // --------------------------- Favourites ---------------------------

  List<String> get favourites {
    final list = _prefs.getStringList(_kFavs) ?? const <String>[];
    return list.where((id) => catalog.product(id) != null).toList(growable: false);
  }

  bool isFavourite(String productId) => favourites.contains(productId);

  Future<void> toggleFavourite(String productId) async {
    final list = favourites.toList();
    if (list.contains(productId)) {
      list.remove(productId);
    } else {
      list.add(productId);
    }
    await _prefs.setStringList(_kFavs, list);
    notifyListeners();
  }
}
