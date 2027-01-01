import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'app_release.dart';
import 'booking.dart';
import 'catalog.dart';
import 'engagement.dart';
import 'order.dart';
import 'place.dart';
import 'profile.dart';

/// Error raised for any failed Worker call. [code] is the Worker error string
/// (e.g. `invalid_phone`, `sms_not_configured`, `network`, `route_failed`).
class ApiException implements Exception {
  ApiException(this.code, {this.status = 0, this.message});

  final String code;
  final int status;
  final String? message;

  bool get isNotConfigured => code.endsWith('_not_configured');

  @override
  String toString() => 'ApiException($status $code)';
}

/// One approved public product review returned by `GET /v1/reviews`.
class MfProductReview {
  const MfProductReview({
    required this.id,
    required this.customerName,
    required this.stars,
    required this.text,
    required this.createdAt,
    this.variantEn = '',
    this.variantBn = '',
  });

  final String id;
  final String customerName;
  final int stars;
  final String text;
  final int createdAt;
  final String variantEn;
  final String variantBn;

  String variant(bool isBn) => isBn ? (variantBn.isEmpty ? variantEn : variantBn) : (variantEn.isEmpty ? variantBn : variantEn);

  factory MfProductReview.fromJson(Map<String, dynamic> j) => MfProductReview(
        id: (j['id'] ?? '').toString(),
        customerName: (j['customerName'] ?? '').toString(),
        stars: (j['stars'] as num?)?.toInt() ?? 0,
        text: (j['text'] ?? '').toString(),
        createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
        variantEn: (j['variantEn'] ?? '').toString(),
        variantBn: (j['variantBn'] ?? '').toString(),
      );
}

/// Approved reviews + rating aggregate for one product.
class MfProductReviews {
  const MfProductReviews({required this.reviews, required this.average, required this.count});

  final List<MfProductReview> reviews;
  final double average;
  final int count;

  static const empty = MfProductReviews(reviews: <MfProductReview>[], average: 0, count: 0);
}

/// Result of a road-route query from the Worker (`/v1/route`).
class RouteEstimate {
  const RouteEstimate({
    required this.distanceM,
    required this.durationS,
    required this.provider,
    this.geometry = const <List<double>>[],
  });

  final double distanceM;
  final double durationS;
  final String provider;

  /// Road geometry as `[lat, lng]` pairs (may be empty when the provider did
  /// not return a shape).
  final List<List<double>> geometry;

  double get km => distanceM / 1000;
  int get minutes => (durationS / 60).round();
}

/// Uploaded media record returned by `POST /v1/partner/media` (24-hex id plus
/// the public `/v1/media/<id>` URL).
class MfUploadedMedia {
  const MfUploadedMedia({required this.id, required this.url});

  final String id;
  final String url;
}

/// Thin HTTP client for the Meera Foodi Cloudflare Worker (`api.meerafoodi.xyz`).
///
/// Implements the live endpoints used by the customer app: config, SMS/email
/// OTP, Google sign-in exchange, geocoding, route estimates, ride/parcel
/// bookings, cash orders, public approved-merchant catalogue, device
/// notification inbox, support tickets and the app release lookup.
class MeeraApi {
  MeeraApi({http.Client? client, this.baseUrl = 'https://api.meerafoodi.xyz'}) : _client = client ?? http.Client();

  final http.Client _client;
  final String baseUrl;

  static const Duration _timeout = Duration(seconds: 20);

  Future<Map<String, dynamic>> _send(Future<http.Response> Function() run) async {
    http.Response res;
    try {
      res = await run().timeout(_timeout);
    } on TimeoutException {
      throw ApiException('network');
    } catch (_) {
      throw ApiException('network');
    }
    Map<String, dynamic> json = const <String, dynamic>{};
    try {
      final decoded = jsonDecode(res.body);
      if (decoded is Map) json = decoded.cast<String, dynamic>();
    } catch (_) {
      // Non-JSON body (e.g. HTML error page) is treated as a generic failure.
    }
    if (res.statusCode >= 200 && res.statusCode < 300 && json['ok'] != false) {
      return json;
    }
    final code = (json['error'] ?? 'http_${res.statusCode}').toString();
    throw ApiException(code, status: res.statusCode, message: json['message']?.toString());
  }

  Future<Map<String, dynamic>> _get(String path) =>
      _send(() => _client.get(Uri.parse('$baseUrl$path'), headers: const {'Accept': 'application/json'}));

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> body) => _send(
        () => _client.post(
          Uri.parse('$baseUrl$path'),
          headers: const {'Content-Type': 'application/json', 'Accept': 'application/json'},
          body: jsonEncode(body),
        ),
      );

  Future<Map<String, dynamic>> config() => _get('/v1/config');

  /// Latest published Android release (version, APK URL, size, SHA-256) used
  /// by the in-app updater.
  Future<MfAppRelease?> latestAppRelease() async {
    final json = await _get('/v1/app/latest');
    final release = MfAppRelease.fromJson(json);
    return release.hasApk ? release : null;
  }

  Future<Map<String, dynamic>> sendOtp(String phone) => _post('/v1/otp/send', {'phone': phone, 'purpose': 'login'});

  Future<Map<String, dynamic>> verifyOtp(String phone, String code) =>
      _post('/v1/otp/verify', {'phone': phone, 'code': code});

  Future<Map<String, dynamic>> sendEmailCode(String email) =>
      _post('/v1/email/send', {'email': email, 'purpose': 'login'});

  Future<Map<String, dynamic>> verifyEmailCode(String email, String code) =>
      _post('/v1/email/verify', {'email': email, 'code': code});

  Uri googleStartUri() => Uri.parse('$baseUrl/v1/auth/google/start');

  /// Approved customer profile + latest change request (needs the login token
  /// returned by OTP/email/Google verification).
  Future<MfCustomerProfile> customerProfile(String token) async {
    final json = await _send(() => _client.get(
          Uri.parse('$baseUrl/v1/customer/profile'),
          headers: {'Accept': 'application/json', 'Authorization': 'Bearer $token'},
        ));
    return MfCustomerProfile.fromJson(json);
  }

  /// Submits a profile change request; it stays pending until an admin
  /// approves it in the private console.
  Future<MfCustomerProfile> requestCustomerProfile(String token, Map<String, String> changes) async {
    final json = await _send(() => _client.post(
          Uri.parse('$baseUrl/v1/customer/profile/request'),
          headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'Authorization': 'Bearer $token'},
          body: jsonEncode({'changes': changes}),
        ));
    return MfCustomerProfile.fromJson(json);
  }

  Future<Map<String, dynamic>> exchangeGoogleTicket(String ticket) =>
      _post('/v1/auth/google/exchange', {'ticket': ticket});

  /// Place search anywhere in Bangladesh (Worker proxies Photon / Nominatim
  /// on OpenStreetMap data). [nearLat]/[nearLng] bias results to the user.
  Future<List<MfPlace>> geocode(String query, {double? nearLat, double? nearLng, int limit = 10}) async {
    final q = query.trim();
    if (q.length < 2) return const <MfPlace>[];
    await _geoThrottle(reverse: false);
    var path = '/v1/geocode?q=${Uri.encodeQueryComponent(q)}&limit=$limit';
    if (nearLat != null && nearLng != null) {
      path += '&near=${nearLat.toStringAsFixed(4)},${nearLng.toStringAsFixed(4)}';
    }
    final json = await _get(path);
    return parsePlaces(json['results']);
  }

  /// Address text for a map pin / GPS fix; null when nothing is known there.
  Future<MfPlace?> reverseGeocode(double lat, double lng) async {
    try {
      await _geoThrottle(reverse: true);
      final json = await _get('/v1/geocode/reverse?at=${lat.toStringAsFixed(6)},${lng.toStringAsFixed(6)}');
      final raw = json['place'];
      if (raw is! Map) return null;
      final p = MfPlace.fromJson(raw.cast<String, dynamic>());
      if (p.label.isEmpty) return null;
      return MfPlace(
        name: p.name,
        label: p.label,
        lat: lat,
        lng: lng,
        kind: p.kind,
        source: 'map',
        road: p.road,
        area: p.area,
        city: p.city,
      );
    } on ApiException {
      return null;
    }
  }

  /// Serialises geocoding calls so the Worker / OpenStreetMap services never
  /// receive more than one search or reverse lookup per second.
  DateTime? _lastGeocodeAt;
  DateTime? _lastReverseAt;

  Future<void> _geoThrottle({required bool reverse}) async {
    final last = reverse ? _lastReverseAt : _lastGeocodeAt;
    if (last != null) {
      final wait = const Duration(seconds: 1) - DateTime.now().difference(last);
      if (wait > Duration.zero) await Future<void>.delayed(wait);
    }
    final now = DateTime.now();
    if (reverse) {
      _lastReverseAt = now;
    } else {
      _lastGeocodeAt = now;
    }
  }

  static List<MfPlace> parsePlaces(Object? raw) {
    if (raw is! List) return const <MfPlace>[];
    final out = <MfPlace>[];
    for (final item in raw) {
      if (item is! Map) continue;
      final p = MfPlace.fromJson(item.cast<String, dynamic>());
      if (p.label.isEmpty || p.lat == 0 && p.lng == 0) continue;
      out.add(p);
    }
    return out;
  }

  /// Native Google Sign-In: the Worker verifies the on-device ID token.
  Future<Map<String, dynamic>> verifyGoogleIdToken(String idToken) =>
      _post('/v1/auth/google/token', {'idToken': idToken});

  Future<RouteEstimate> route({
    required double fromLat,
    required double fromLng,
    required double toLat,
    required double toLng,
    String profile = 'driving-car',
  }) async {
    final query = 'from=${fromLat.toStringAsFixed(6)},${fromLng.toStringAsFixed(6)}'
        '&to=${toLat.toStringAsFixed(6)},${toLng.toStringAsFixed(6)}&profile=$profile';
    final json = await _get('/v1/route?$query');
    final distance = (json['distanceM'] as num?)?.toDouble();
    final duration = (json['durationS'] as num?)?.toDouble();
    if (distance == null || duration == null) {
      throw ApiException('route_failed');
    }
    return RouteEstimate(
      distanceM: distance,
      durationS: duration,
      provider: (json['provider'] ?? 'osrm').toString(),
      geometry: parseGeometry(json['geometry']),
    );
  }

  /// Creates a live ride or parcel booking. The Worker computes the fare
  /// server-side from the same catalog; [distanceM]/[durationS] come from the
  /// `/v1/route` estimate shown to the customer.
  Future<MfBooking> createBooking({
    required String kind,
    required String service,
    required MfPlace pickup,
    required MfPlace drop,
    required double distanceM,
    required double durationS,
    required String customerName,
    required String customerPhone,
    String note = '',
    String notifyKey = '',
  }) async {
    final json = await _post('/v1/bookings', {
      'kind': kind,
      'service': service,
      'pickup': {'name': pickup.name, 'label': pickup.label, 'lat': pickup.lat, 'lng': pickup.lng},
      'drop': {'name': drop.name, 'label': drop.label, 'lat': drop.lat, 'lng': drop.lng},
      'distanceM': distanceM.round(),
      'durationS': durationS.round(),
      'customer': {'name': customerName, 'phone': customerPhone},
      'note': note,
      if (notifyKey.isNotEmpty) 'notifyKey': notifyKey,
    });
    final booking = MfBooking.tryParse(json['booking']);
    if (booking == null) throw ApiException('booking_failed');
    return booking;
  }

  /// Live booking view (status, rider info, rider GPS, pickup PIN).
  Future<MfBooking> getBooking(String id) async {
    final json = await _get('/v1/bookings/${Uri.encodeComponent(id)}');
    final booking = MfBooking.tryParse(json['booking']);
    if (booking == null) throw ApiException('booking_failed');
    return booking;
  }

  Future<MfBooking> cancelBooking(String id) async {
    final json = await _post('/v1/bookings/${Uri.encodeComponent(id)}/cancel', const {});
    final booking = MfBooking.tryParse(json['booking']);
    if (booking == null) throw ApiException('booking_failed');
    return booking;
  }

  Future<MfBooking> rateBooking(String id, int stars) async {
    final json = await _post('/v1/bookings/${Uri.encodeComponent(id)}/rate', {'stars': stars});
    final booking = MfBooking.tryParse(json['booking']);
    if (booking == null) throw ApiException('booking_failed');
    return booking;
  }

  /// Places a cash-on-delivery order for one store. Prices, delivery fee and
  /// variant deltas are computed by the Worker from the same bundled catalog;
  /// the returned order starts in `searching` until a rider accepts it.
  Future<MfOrder> createOrder({
    required String storeId,
    required List<Map<String, Object>> items,
    required MfBookingPoint drop,
    required String customerName,
    required String customerPhone,
    String note = '',
    String couponCode = '',
    String notifyKey = '',
  }) async {
    final json = await _post('/v1/orders', {
      'storeId': storeId,
      'items': items,
      'delivery': {'name': drop.name, 'label': drop.label, 'lat': drop.lat, 'lng': drop.lng},
      'customer': {'name': customerName, 'phone': customerPhone},
      'note': note,
      if (couponCode.trim().isNotEmpty) 'couponCode': couponCode.trim(),
      if (notifyKey.isNotEmpty) 'notifyKey': notifyKey,
    });
    final order = MfOrder.tryParse(json['order']);
    if (order == null) throw ApiException('order_failed');
    return order;
  }

  /// Places a multi-store cash-on-delivery checkout. Each store becomes its
  /// own order with its own delivery fee, rider, delivery PIN and coupon
  /// eligibility (`POST /v1/orders/multi`).
  Future<List<MfOrder>> createOrders({
    required List<Map<String, Object>> stores,
    required MfBookingPoint drop,
    required String customerName,
    required String customerPhone,
    String note = '',
    String couponCode = '',
    String notifyKey = '',
  }) async {
    final json = await _post('/v1/orders/multi', {
      'stores': stores,
      'delivery': {'name': drop.name, 'label': drop.label, 'lat': drop.lat, 'lng': drop.lng},
      'customer': {'name': customerName, 'phone': customerPhone},
      'note': note,
      if (couponCode.trim().isNotEmpty) 'couponCode': couponCode.trim(),
      if (notifyKey.isNotEmpty) 'notifyKey': notifyKey,
    });
    final raw = json['orders'];
    final out = <MfOrder>[];
    if (raw is List) {
      for (final item in raw) {
        final o = MfOrder.tryParse(item);
        if (o != null) out.add(o);
      }
    }
    if (out.isEmpty) throw ApiException('order_failed');
    return out;
  }

  /// Uploads a compressed item photo (data URL) for a custom order.
  Future<MfUploadedMedia> uploadItemMedia(String dataUrl) async {
    final json = await _post('/v1/partner/media', {'dataUrl': dataUrl});
    final id = (json['id'] ?? '').toString();
    final url = (json['url'] ?? '').toString();
    if (id.isEmpty) throw ApiException('upload_failed');
    return MfUploadedMedia(id: id, url: url);
  }

  /// Places a custom order: the customer lists items, expected per-piece
  /// prices and an optional photo, and the request goes to riders (never a
  /// store). Fixed service + delivery charges and the total are computed by
  /// the Worker; the rider can add an extra item charge later if the shop
  /// price is higher.
  Future<MfOrder> createCustomOrder({
    required List<Map<String, dynamic>> items,
    required MfBookingPoint drop,
    required String customerName,
    required String customerPhone,
    String note = '',
    String notifyKey = '',
  }) async {
    final json = await _post('/v1/custom-orders', {
      'items': items,
      'delivery': {'name': drop.name, 'label': drop.label, 'lat': drop.lat, 'lng': drop.lng},
      'customer': {'name': customerName, 'phone': customerPhone},
      'note': note,
      if (notifyKey.isNotEmpty) 'notifyKey': notifyKey,
    });
    final order = MfOrder.tryParse(json['order']);
    if (order == null) throw ApiException('order_failed');
    return order;
  }

  /// Live order view (status, rider info, rider GPS, delivery PIN).
  Future<MfOrder> getOrder(String id) async {
    final json = await _get('/v1/orders/${Uri.encodeComponent(id)}');
    final order = MfOrder.tryParse(json['order']);
    if (order == null) throw ApiException('order_failed');
    return order;
  }

  /// Refreshes a batch of device-known order ids from the Worker.
  Future<List<MfOrder>> listOrders(List<String> ids) async {
    final json = await _post('/v1/orders/list', {'ids': ids});
    final raw = json['orders'];
    final out = <MfOrder>[];
    if (raw is List) {
      for (final item in raw) {
        final o = MfOrder.tryParse(item);
        if (o != null) out.add(o);
      }
    }
    return out;
  }

  Future<MfOrder> cancelOrder(String id, {String reason = 'customer_cancelled'}) async {
    final json = await _post('/v1/orders/${Uri.encodeComponent(id)}/cancel', {'reason': reason});
    final order = MfOrder.tryParse(json['order']);
    if (order == null) throw ApiException('order_failed');
    return order;
  }

  Future<MfOrder> rateOrder(String id, int stars) async {
    final json = await _post('/v1/orders/${Uri.encodeComponent(id)}/rate', {'stars': stars});
    final order = MfOrder.tryParse(json['order']);
    if (order == null) throw ApiException('order_failed');
    return order;
  }

  /// Submits one product review for a delivered order line. The review is
  /// stored pending moderation and returned on the refreshed order snapshot.
  Future<MfOrder> submitOrderReview(
    String id, {
    required String productId,
    required int variant,
    required int stars,
    required String text,
  }) async {
    final json = await _post('/v1/orders/${Uri.encodeComponent(id)}/reviews', {
      'productId': productId,
      'variant': variant,
      'stars': stars,
      'text': text,
    });
    final order = MfOrder.tryParse(json['order']);
    if (order == null) throw ApiException('order_failed');
    return order;
  }

  /// Approved public reviews + rating aggregate for one product.
  Future<MfProductReviews> productReviews(String productId) async {
    final json = await _get('/v1/reviews?productId=${Uri.encodeQueryComponent(productId)}');
    final raw = json['reviews'];
    final list = <MfProductReview>[];
    if (raw is List) {
      for (final item in raw) {
        if (item is Map) list.add(MfProductReview.fromJson(item.cast<String, dynamic>()));
      }
    }
    final rating = json['rating'];
    final avg = rating is Map ? (rating['average'] as num?)?.toDouble() ?? 0 : 0.0;
    final count = rating is Map ? (rating['count'] as num?)?.toInt() ?? list.length : list.length;
    return MfProductReviews(reviews: list, average: avg, count: count);
  }


  /* ---------------------- public merchant catalogue ---------------------- */

  /// Approved merchant storefronts + products from `/v1/catalog/products`.
  Future<Map<String, dynamic>> publicCatalog() => _get('/v1/catalog/products?limit=120');

  /// Live coupon codes managed by the admin console (`GET /v1/coupons`).
  Future<List<MfOffer>> publicCoupons() async {
    final json = await _get('/v1/coupons');
    final raw = json['coupons'];
    final out = <MfOffer>[];
    if (raw is List) {
      for (final item in raw) {
        if (item is Map) out.add(MfOffer.fromJson(item.cast<String, dynamic>()));
      }
    }
    return out;
  }

  /* ------------------- notifications + support tickets ------------------- */

  /// Registers this phone's FCM token under the random device notify key so
  /// the Worker can deliver order/ride/parcel/support push notifications.
  Future<void> registerPush(String key, String token, {String platform = 'customer'}) async {
    await _post('/v1/notifications/register', {'key': key, 'token': token, 'platform': platform});
  }

  Future<List<MfAppNotification>> listNotifications(String key) async {
    final json = await _post('/v1/notifications/list', {'key': key});
    final raw = json['notifications'];
    final out = <MfAppNotification>[];
    if (raw is List) {
      for (final item in raw) {
        if (item is Map) out.add(MfAppNotification.fromJson(item.cast<String, dynamic>()));
      }
    }
    return out;
  }

  Future<MfSupportTicket> createSupportTicket({
    required String name,
    required String phone,
    required String subject,
    required String message,
    String orderId = '',
    String notifyKey = '',
  }) async {
    final json = await _post('/v1/support/tickets', {
      'name': name,
      'phone': phone,
      'subject': subject,
      'message': message,
      if (orderId.trim().isNotEmpty) 'orderId': orderId.trim(),
      if (notifyKey.isNotEmpty) 'notifyKey': notifyKey,
    });
    final ticket = _ticketFrom(json);
    if (ticket == null) throw ApiException('ticket_failed');
    return ticket;
  }

  Future<MfSupportTicket> getSupportTicket(String id) async {
    final json = await _get('/v1/support/tickets/${Uri.encodeComponent(id)}');
    final ticket = _ticketFrom(json);
    if (ticket == null) throw ApiException('ticket_failed');
    return ticket;
  }

  Future<MfSupportTicket> replySupportTicket(String id, String message) async {
    final json = await _post('/v1/support/tickets/${Uri.encodeComponent(id)}/reply', {'message': message});
    final ticket = _ticketFrom(json);
    if (ticket == null) throw ApiException('ticket_failed');
    return ticket;
  }

  static MfSupportTicket? _ticketFrom(Map<String, dynamic> json) {
    final raw = json['ticket'];
    if (raw is! Map) return null;
    try {
      final t = MfSupportTicket.fromJson(raw.cast<String, dynamic>());
      return t.id.isEmpty ? null : t;
    } catch (_) {
      return null;
    }
  }

  /// Converts the Worker `geometry` array into `[lat, lng]` doubles, dropping
  /// malformed entries.
  static List<List<double>> parseGeometry(Object? raw) {
    if (raw is! List) return const <List<double>>[];
    final out = <List<double>>[];
    for (final item in raw) {
      if (item is List && item.length >= 2) {
        final a = item[0];
        final b = item[1];
        if (a is! num || b is! num) continue;
        final lat = a.toDouble();
        final lng = b.toDouble();
        if (lat.abs() <= 90 && lng.abs() <= 180) out.add([lat, lng]);
      }
    }
    return out;
  }
}
