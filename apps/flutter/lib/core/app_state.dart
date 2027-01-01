import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'app_release.dart';
import 'booking.dart';
import 'catalog.dart';
import 'images.dart';
import 'order.dart';
import 'profile.dart';
import 'permissions.dart';
import 'place.dart';
import 'push.dart';
import 'strings.dart';
import 'updater.dart';

/// Signed-in (or guest) session stored on the device.
class MfSession {
  const MfSession({
    required this.name,
    required this.contact,
    required this.provider,
    this.guest = false,
    this.token = '',
  });

  final String name;
  final String contact;
  final String provider;
  final bool guest;

  /// Verified login token (30-day) returned by OTP / email / Google. Required
  /// for server-side profile reads and change requests; older sessions saved
  /// before it was stored simply have an empty token.
  final String token;

  MfSession copyWith({String? name, String? token}) => MfSession(
        name: name ?? this.name,
        contact: contact,
        provider: provider,
        guest: guest,
        token: token ?? this.token,
      );

  Map<String, dynamic> toJson() => {
        'name': name,
        'contact': contact,
        'provider': provider,
        'guest': guest,
        if (token.isNotEmpty) 'token': token,
      };

  factory MfSession.fromJson(Map<String, dynamic> j) => MfSession(
        name: (j['name'] ?? '').toString(),
        contact: (j['contact'] ?? '').toString(),
        provider: (j['provider'] ?? '').toString(),
        guest: j['guest'] == true,
        token: (j['token'] ?? '').toString(),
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
    required MfCatalog catalog,
    required this.api,
    this.images = MfImages.blank,
  })  : _prefs = prefs,
        _catalog = catalog;

  final SharedPreferences _prefs;
  MfCatalog _catalog;
  final MeeraApi api;
  final MfImages images;

  /// Current catalogue: bundled products/stores plus the latest approved
  /// merchant storefronts fetched from the Worker.
  MfCatalog get catalog => _catalog;

  bool _catalogRefreshing = false;

  // Live coupons managed by the admin console (`GET /v1/coupons`). When the
  // fetch has succeeded the live list is authoritative (an empty list means
  // no offers); before that (or offline) the bundled catalogue list is shown.
  List<MfOffer> _liveOffers = const <MfOffer>[];
  bool _offersLoaded = false;
  bool _offersRefreshing = false;

  List<MfOffer> get offers => _offersLoaded ? _liveOffers : catalog.offers;
  bool get offersLoaded => _offersLoaded;

  Future<void> refreshOffers() async {
    if (_offersRefreshing) return;
    _offersRefreshing = true;
    try {
      final live = await api.publicCoupons();
      _liveOffers = live;
      _offersLoaded = true;
      notifyListeners();
    } catch (_) {
      // Offline or server issue: keep the bundled / previous offer list.
    } finally {
      _offersRefreshing = false;
    }
  }

  /// Pulls approved merchant stores and products (`/v1/catalog/products`) and
  /// merges them into [catalog]. Failures are silent: the bundled catalogue
  /// (and any earlier live result) keeps working offline.
  Future<void> refreshCatalog() async {
    if (_catalogRefreshing) return;
    _catalogRefreshing = true;
    try {
      final json = await api.publicCatalog();
      final stores = <MfStore>[];
      final rawStores = json['stores'];
      if (rawStores is List) {
        for (final item in rawStores) {
          if (item is Map) {
            final st = mfLiveStoreFromJson(item.cast<String, dynamic>());
            if (st != null) stores.add(st);
          }
        }
      }
      final products = <MfProduct>[];
      final rawProducts = json['products'];
      if (rawProducts is List) {
        for (final item in rawProducts) {
          if (item is Map) {
            final p = mfLiveProductFromJson(item.cast<String, dynamic>());
            if (p != null) products.add(p);
          }
        }
      }
      _catalog = _catalog.mergedWith(stores: stores, products: products);
      final currentCart = cart;
      final valid = <String, int>{};
      currentCart.forEach((key, qty) {
        if (_catalog.product(mfCartBaseId(key)) != null) valid[key] = qty;
      });
      if (valid.length != currentCart.length) {
        await _saveCart(valid);
      } else {
        notifyListeners();
      }
    } catch (_) {
      // Offline: keep the previous catalogue.
    } finally {
      _catalogRefreshing = false;
    }
  }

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
  static const _kOrders = 'mf.orders';
  static const _kOrderActive = 'mf.order.active';
  static const _kNotifyKey = 'mf.notifyKey';
  static const _kNotifsRead = 'mf.notifs.read';
  static const _kSupportIds = 'mf.support.ids';
  static const _kNotifAsked = 'mf.notifAsked';
  static const _kLocAsked = 'mf.locAsked';

  bool get onboarded => _prefs.getBool(_kOnboarded) ?? false;

  /// Random device key attached to new orders/bookings so the Worker can file
  /// status updates into this phone's in-app inbox. Never derived from the
  /// phone number; generated once and kept in local preferences.
  String get notifyKey {
    var key = _prefs.getString(_kNotifyKey) ?? '';
    if (key.length >= 16) return key;
    final rnd = Random.secure();
    final bytes = List<int>.generate(18, (_) => rnd.nextInt(256));
    key = base64Url.encode(bytes).replaceAll('=', '');
    _prefs.setString(_kNotifyKey, key);
    return key;
  }

  /// Best-effort: registers this phone's FCM token with the Worker under
  /// [notifyKey]. Silently does nothing when Firebase/push is unavailable.
  Future<void> registerPush() async {
    try {
      final token = await MfPush.token();
      if (token == null || token.isEmpty) return;
      await api.registerPush(notifyKey, token, platform: 'customer');
    } catch (_) {
      // Push registration must never disturb the app.
    }
  }

  // ------------------------- runtime permissions -------------------------
  MfPermissionStatus _permissionStatus = MfPermissionStatus.allGranted;

  /// Latest known Android permission state (notifications, location, install).
  MfPermissionStatus get permissionStatus => _permissionStatus;

  /// Re-reads permission state without prompting (after returning from
  /// Android settings or resuming the app).
  Future<MfPermissionStatus> refreshPermissions() async {
    final next = await MfPermissions.status();
    if (next != _permissionStatus) {
      final wasNotifications = _permissionStatus.notifications;
      _permissionStatus = next;
      notifyListeners();
      if (!wasNotifications && next.notifications) unawaited(registerPush());
    }
    return _permissionStatus;
  }

  bool get notificationPromptAsked => _prefs.getBool(_kNotifAsked) ?? false;

  /// Asks Android for notification permission (first launch or Profile →
  /// Permissions). Returns whether notifications are enabled afterwards.
  Future<bool> requestNotifications() async {
    await _prefs.setBool(_kNotifAsked, true);
    await MfPermissions.requestNotifications();
    final status = await refreshPermissions();
    if (status.notifications) await registerPush();
    return status.notifications;
  }

  /// First launch: automatically asks the Android 13+ notification permission
  /// once. Never blocks the app if denied; everything else stays usable.
  Future<void> ensureNotificationPermissionOnLaunch() async {
    await refreshPermissions();
    if (notificationPromptAsked) return;
    await _prefs.setBool(_kNotifAsked, true);
    if (_permissionStatus.notifications) return;
    await MfPermissions.requestNotifications();
    await refreshPermissions();
  }

  /// Called whenever the app returns to the foreground so settings changes
  /// (permissions / installer access) are picked up without restarting.
  Future<void> handleAppResume() async {
    await refreshPermissions();
    unawaited(refreshProfile());
  }

  bool get locationPromptAsked => _prefs.getBool(_kLocAsked) ?? false;

  Future<void> markLocationPromptAsked() => _prefs.setBool(_kLocAsked, true);

  Set<String> get readNotificationIds => (_prefs.getStringList(_kNotifsRead) ?? const <String>[]).toSet();

  Future<void> markNotificationsRead(Iterable<String> ids) async {
    final merged = <String>{...readNotificationIds, ...ids};
    final list = merged.toList();
    if (list.length > 200) list.removeRange(0, list.length - 200);
    await _prefs.setStringList(_kNotifsRead, list);
    notifyListeners();
  }

  /// Ticket ids created on this device (newest first); the ticket id itself is
  /// the capability for reading/replaying the support thread.
  List<String> get supportTicketIds => _prefs.getStringList(_kSupportIds) ?? const <String>[];

  Future<void> rememberSupportTicket(String id) async {
    if (id.isEmpty) return;
    final list = supportTicketIds.toList()..remove(id)..insert(0, id);
    await _prefs.setStringList(_kSupportIds, list.take(30).toList());
    notifyListeners();
  }

  Future<void> forgetSupportTicket(String id) async {
    final list = supportTicketIds.toList()..remove(id);
    await _prefs.setStringList(_kSupportIds, list);
    notifyListeners();
  }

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
    _customerProfile = null;
    _profileError = '';
    _profileLoading = false;
    notifyListeners();
  }

  MfCustomerProfile? _customerProfile;
  bool _profileLoading = false;
  String _profileError = '';

  /// Latest approved profile + change request fetched from the Worker.
  MfCustomerProfile? get customerProfile => _customerProfile;
  bool get profileLoading => _profileLoading;
  String get profileError => _profileError;

  /// True when the saved session carries a verified login token, so the
  /// server-side profile can be read and a change request submitted.
  bool get canEditProfile => isLoggedIn && (session?.token.isNotEmpty ?? false);

  /// Refreshes the approved profile + latest request (no-op for guests and
  /// for old sessions without a login token, or while offline).
  Future<void> refreshProfile() async {
    final s = session;
    if (s == null || s.guest || s.token.isEmpty) return;
    if (_profileLoading) return;
    _profileLoading = true;
    notifyListeners();
    try {
      final profile = await api.customerProfile(s.token);
      if (session?.token != s.token) return;
      _customerProfile = profile;
      _profileError = '';
      // Reflect an admin-approved name in the stored session display name.
      if (profile.name.trim().isNotEmpty && profile.name.trim() != s.name) {
        await _prefs.setString(_kSession, jsonEncode(s.copyWith(name: profile.name.trim()).toJson()));
      }
    } on ApiException catch (e) {
      _profileError = e.code;
    } catch (_) {
      _profileError = 'network';
    } finally {
      _profileLoading = false;
      notifyListeners();
    }
  }

  /// Submits a profile change request. Returns true when the Worker accepted
  /// the request (it stays pending until an admin approves it).
  Future<void> submitProfileChanges(Map<String, String> changes) async {
    final s = session;
    if (s == null || s.guest || s.token.isEmpty) {
      throw ApiException('login_required', status: 401);
    }
    final profile = await api.requestCustomerProfile(s.token, changes);
    _customerProfile = profile;
    _profileError = '';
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

  // ----------------------- Orders (food / grocery / shop) -----------------------

  /// Device-local order history (newest first, capped at 30).
  List<MfOrder> get orderHistory {
    final raw = _prefs.getString(_kOrders);
    if (raw == null || raw.isEmpty) return const <MfOrder>[];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const <MfOrder>[];
      final out = <MfOrder>[];
      for (final item in decoded) {
        final o = MfOrder.tryParse(item);
        if (o != null) out.add(o);
      }
      out.sort((a, b) => b.createdAt.compareTo(a.createdAt));
      return out;
    } catch (_) {
      return const <MfOrder>[];
    }
  }

  /// Id of the unfinished order on this device, used by the Orders tab to
  /// resume live tracking after the app is reopened.
  String? get activeOrderId {
    final id = _prefs.getString(_kOrderActive);
    return (id == null || id.isEmpty) ? null : id;
  }

  /// Ids of every unfinished order on this device (a multi-store checkout can
  /// have several active at once, each with its own rider and PIN).
  List<String> get activeOrderIds {
    final out = <String>[];
    for (final o in orderHistory) {
      if (o.isActive) out.add(o.id);
    }
    if (out.isEmpty) {
      final pointer = activeOrderId;
      if (pointer != null) out.add(pointer);
    }
    return out;
  }

  /// Saves the latest server view of [order] locally. Active orders become the
  /// resume pointer; finished ones clear it (when it still matches).
  Future<void> saveOrder(MfOrder order) => saveOrders(<MfOrder>[order]);

  /// Saves one or more server order views together (multi-store checkout
  /// creates several independent orders in one request).
  Future<void> saveOrders(List<MfOrder> incoming) async {
    if (incoming.isEmpty) return;
    final list = orderHistory.toList();
    for (final order in incoming) {
      list.removeWhere((o) => o.id == order.id);
      if (order.id.isNotEmpty) list.insert(0, order);
    }
    await _prefs.setString(
      _kOrders,
      jsonEncode(list.take(30).map((o) => o.toJson()).toList()),
    );
    final active = orderHistory.where((o) => o.isActive).toList();
    final pointer = _prefs.getString(_kOrderActive);
    if (active.isNotEmpty) {
      // Prefer an incoming active order so the latest checkout resumes first.
      String? next;
      for (final o in incoming) {
        if (o.isActive) {
          next = o.id;
          break;
        }
      }
      next ??= active.first.id;
      if (pointer != next) await _prefs.setString(_kOrderActive, next);
    } else if (pointer != null && incoming.any((o) => o.id == pointer)) {
      await _prefs.remove(_kOrderActive);
    }
    notifyListeners();
  }

  Future<void> clearActiveOrder() async {
    await _prefs.remove(_kOrderActive);
    notifyListeners();
  }

  // ----------------------------- Cart -----------------------------

  /// Raw cart map of cart key ([mfCartKey]) → quantity.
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

  /// Resolved cart lines (product + variant + quantity), dropping entries whose
  /// product no longer exists in the bundled catalog.
  List<MfCartLine> get cartLines {
    final out = <MfCartLine>[];
    cart.forEach((key, qty) {
      final p = catalog.product(mfCartBaseId(key));
      if (p == null) return;
      final idx = p.variants.isEmpty ? 0 : mfCartVariantIndex(key).clamp(0, p.variants.length - 1);
      out.add(MfCartLine(key: key, product: p, variantIndex: idx, qty: qty));
    });
    return List<MfCartLine>.unmodifiable(out);
  }

  /// Quantity of a product variant currently in the cart (variant 0 default).
  int qtyOf(String productId, {int variant = 0}) => cart[mfCartKey(productId, variant)] ?? 0;

  /// Total quantity of [productId] across all its variants.
  int totalQtyOf(String productId) {
    var total = 0;
    cart.forEach((key, qty) {
      if (mfCartBaseId(key) == productId) total += qty;
    });
    return total;
  }

  int get cartSubtotal {
    var total = 0;
    for (final line in cartLines) {
      total += line.lineTotal;
    }
    return total;
  }

  /// Distinct store ids present in the cart (orders are single-store).
  List<String> get cartStoreIds {
    final ids = <String>[];
    for (final line in cartLines) {
      if (!ids.contains(line.product.storeId)) ids.add(line.product.storeId);
    }
    return ids;
  }

  /// Store service of the single store in the cart (`food`, `grocery`, `shop`
  /// or `pharmacy`), or null when the cart is empty.
  String? get cartService {
    final lines = cartLines;
    if (lines.isEmpty) return null;
    return catalog.store(lines.first.product.storeId)?.service ?? 'food';
  }

  /// Cart lines grouped by store in first-added order. Each store group is
  /// checked out as its own order with its own delivery fee.
  List<MfCartStoreGroup> get cartGroups {
    final out = <MfCartStoreGroup>[];
    for (final id in cartStoreIds) {
      final lines = cartLines.where((l) => l.product.storeId == id).toList(growable: false);
      if (lines.isEmpty) continue;
      final store = catalog.store(id);
      var subtotal = 0;
      for (final l in lines) {
        subtotal += l.lineTotal;
      }
      out.add(MfCartStoreGroup(
        storeId: id,
        lines: lines,
        subtotal: subtotal,
        deliveryFee: store?.fee ?? 0,
        service: store?.service ?? 'food',
      ));
    }
    return List<MfCartStoreGroup>.unmodifiable(out);
  }

  /// Total delivery fee across every store group in the cart.
  int get cartDelivery {
    var total = 0;
    for (final g in cartGroups) {
      total += g.deliveryFee;
    }
    return total;
  }

  /// Product lookup keyed by base product id (all variants collapse to one).
  Map<String, MfProduct> get cartProducts {
    final out = <String, MfProduct>{};
    for (final line in cartLines) {
      out[line.product.id] = line.product;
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

  Future<void> addToCart(String productId, {int variant = 0}) async {
    final p = catalog.product(productId);
    if (p == null) return;
    final idx = p.variants.isEmpty ? 0 : variant.clamp(0, p.variants.length - 1);
    final key = mfCartKey(productId, idx);
    final next = Map<String, int>.from(cart);
    next[key] = (next[key] ?? 0) + 1;
    await _saveCart(next);
  }

  Future<void> removeFromCart(String productId, {int variant = 0}) async {
    final p = catalog.product(productId);
    final idx = p != null && p.variants.isNotEmpty ? variant.clamp(0, p.variants.length - 1) : variant;
    final key = mfCartKey(productId, idx);
    final next = Map<String, int>.from(cart);
    final qty = (next[key] ?? 0) - 1;
    if (qty <= 0) {
      next.remove(key);
    } else {
      next[key] = qty;
    }
    await _saveCart(next);
  }

  Future<void> removeLineFromCart(String key) async {
    final next = Map<String, int>.from(cart)..remove(key);
    await _saveCart(next);
  }

  Future<void> removeProductFromCart(String productId) async {
    final next = Map<String, int>.from(cart)
      ..removeWhere((key, _) => mfCartBaseId(key) == productId);
    await _saveCart(next);
  }

  /// Removes every cart line that does not belong to [storeId] so the cart
  /// holds a single store before checkout.
  Future<void> keepOnlyCartStore(String storeId) async {
    final next = <String, int>{};
    for (final line in cartLines) {
      if (line.product.storeId == storeId) next[line.key] = line.qty;
    }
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

/// One store's portion of the cart: lines, subtotal and store delivery fee.
class MfCartStoreGroup {
  const MfCartStoreGroup({
    required this.storeId,
    required this.lines,
    required this.subtotal,
    required this.deliveryFee,
    required this.service,
  });

  final String storeId;
  final List<MfCartLine> lines;
  final int subtotal;
  final int deliveryFee;
  final String service;

  int get itemCount => lines.fold<int>(0, (sum, l) => sum + l.qty);

  int get total => subtotal + deliveryFee;
}

/// A resolved cart line: product + chosen variant + quantity.
class MfCartLine {
  const MfCartLine({required this.key, required this.product, required this.variantIndex, required this.qty});

  /// Cart map key (`productId` for the base variant, `productId#idx` otherwise).
  final String key;
  final MfProduct product;
  final int variantIndex;
  final int qty;

  int get unitPrice {
    final vars = product.variants;
    if (vars.isEmpty) return product.price;
    return product.price + vars[variantIndex.clamp(0, vars.length - 1)].delta;
  }

  int get lineTotal => unitPrice * qty;

  MfVariant? get variant {
    final vars = product.variants;
    if (vars.isEmpty) return null;
    return vars[variantIndex.clamp(0, vars.length - 1)];
  }

  String variantLabel(bool isBn) => variant?.label(isBn) ?? '';
}

/// Cart storage key for a product variant. The base variant keeps the plain
/// product id so carts saved by older app versions stay valid.
String mfCartKey(String productId, int variant) => variant <= 0 ? productId : '$productId#$variant';

String mfCartBaseId(String key) {
  final i = key.indexOf('#');
  return i < 0 ? key : key.substring(0, i);
}

int mfCartVariantIndex(String key) {
  final i = key.indexOf('#');
  if (i < 0) return 0;
  return int.tryParse(key.substring(i + 1)) ?? 0;
}
