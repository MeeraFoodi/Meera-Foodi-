import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'models.dart';

/// Error raised for any failed Worker call. [code] is the Worker error string
/// (`invalid_otp`, `not_available`, `invalid_token`, `network`, …) and [data]
/// carries the full JSON body so callers can read `application`, `portalUrl`
/// or `bookingId` when the Worker sends them with an error.
class RiderApiException implements Exception {
  RiderApiException(this.code, {this.status = 0, this.message, this.data = const <String, dynamic>{}});

  final String code;
  final int status;
  final String? message;
  final Map<String, dynamic> data;

  bool get isNotConfigured => code.endsWith('_not_configured');
  bool get isAuthError => status == 401 && (code == 'invalid_token' || code == 'invalid_login_token');

  @override
  String toString() => 'RiderApiException($status $code)';
}

/// One turn-by-turn manoeuvre from the Worker (`/v1/route`).
class RiderRouteStep {
  const RiderRouteStep({
    required this.type,
    this.modifier = '',
    this.name = '',
    this.instruction = '',
    this.distanceM = 0,
    this.durationS = 0,
    this.point,
  });

  /// Provider-neutral OSRM-style type (`depart`, `turn`, `continue`, `merge`,
  /// `fork`, `roundabout`, `arrive`, …).
  final String type;

  /// `left`, `right`, `slight left`, `sharp right`, `uturn`, `straight`, …
  final String modifier;
  final String name;

  /// English fallback instruction from the provider (used only when the
  /// structured type/modifier is not recognised).
  final String instruction;
  final double distanceM;
  final double durationS;

  /// `[lat, lng]` where the manoeuvre happens, when provided.
  final List<double>? point;

  static List<double>? _point(Object? raw) {
    if (raw is! List || raw.length < 2) return null;
    final a = raw[0], b = raw[1];
    if (a is! num || b is! num) return null;
    final lat = a.toDouble(), lng = b.toDouble();
    if (lat.abs() > 90 || lng.abs() > 180) return null;
    return [lat, lng];
  }

  factory RiderRouteStep.fromJson(Map<String, dynamic> j) => RiderRouteStep(
        type: (j['type'] ?? 'continue').toString(),
        modifier: (j['modifier'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        instruction: (j['instruction'] ?? '').toString(),
        distanceM: (j['distanceM'] as num?)?.toDouble() ?? 0,
        durationS: (j['durationS'] as num?)?.toDouble() ?? 0,
        point: _point(j['point']),
      );
}

/// Road route result from the Worker (`/v1/route`).
class RiderRoute {
  const RiderRoute({
    required this.distanceM,
    required this.durationS,
    this.geometry = const <List<double>>[],
    this.steps = const <RiderRouteStep>[],
  });

  final double distanceM;
  final double durationS;
  final List<List<double>> geometry;
  final List<RiderRouteStep> steps;
}

/// HTTP client for the Meera Foodi Worker rider endpoints
/// (`services/cloudflare-worker/src/bookings.mjs`) plus the shared OTP, Google
/// and route endpoints used during login and navigation.
class RiderApi {
  RiderApi({http.Client? client, this.baseUrl = 'https://api.meerafoodi.xyz'}) : _client = client ?? http.Client();

  final http.Client _client;
  final String baseUrl;

  static const Duration _timeout = Duration(seconds: 20);

  Future<Map<String, dynamic>> _send(
    Future<http.Response> Function() run, {
    String? token,
  }) async {
    http.Response res;
    try {
      res = await run().timeout(_timeout);
    } on TimeoutException {
      throw RiderApiException('network');
    } catch (_) {
      throw RiderApiException('network');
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
    throw RiderApiException(
      code,
      status: res.statusCode,
      message: json['message']?.toString(),
      data: json,
    );
  }

  Map<String, String> _headers({String? token, bool json = false}) => {
        'Accept': 'application/json',
        if (json) 'Content-Type': 'application/json',
        if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
      };

  Future<Map<String, dynamic>> _get(String path, {String? token}) =>
      _send(() => _client.get(Uri.parse('$baseUrl$path'), headers: _headers(token: token)), token: token);

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> body, {String? token}) => _send(
        () => _client.post(
          Uri.parse('$baseUrl$path'),
          headers: _headers(token: token, json: true),
          body: jsonEncode(body),
        ),
        token: token,
      );

  Future<Map<String, dynamic>> config() => _get('/v1/config');

  /// Latest Meera Foodi Rider release (`GET /v1/app/latest/rider`).
  Future<Map<String, dynamic>?> latestRiderRelease() async {
    final json = await _get('/v1/app/latest/rider');
    return json;
  }

  Future<Map<String, dynamic>> sendOtp(String phone) => _post('/v1/otp/send', {'phone': phone, 'purpose': 'login'});

  Future<Map<String, dynamic>> verifyOtp(String phone, String code) =>
      _post('/v1/otp/verify', {'phone': phone, 'code': code});

  Future<Map<String, dynamic>> sendEmailCode(String email) =>
      _post('/v1/email/send', {'email': email, 'purpose': 'login'});

  Future<Map<String, dynamic>> verifyEmailCode(String email, String code) =>
      _post('/v1/email/verify', {'email': email, 'code': code});

  /// Google OAuth start URL for the Rider app (`app=rider` makes the Worker
  /// redirect back to `meerafoodirider://oauth`).
  Uri googleStartUri() => Uri.parse('$baseUrl/v1/auth/google/start?app=rider');

  Future<Map<String, dynamic>> exchangeGoogleTicket(String ticket) =>
      _post('/v1/auth/google/exchange', {'ticket': ticket});

  /// Exchanges a verified Worker login token (SMS / email / Google) for a rider
  /// session. Throws [RiderApiException] with code `not_applied`,
  /// `application_pending`, `application_needs_info`, `application_rejected`
  /// or `not_approved` when the account is not an approved rider.
  Future<Map<String, dynamic>> riderLogin(String loginToken) =>
      _post('/v1/rider/login', {'loginToken': loginToken});

  Future<Map<String, dynamic>> me(String token) => _get('/v1/rider/me', token: token);

  /// Submits a rider profile change request; it stays pending until an admin
  /// approves it in the private console.
  Future<Map<String, dynamic>> requestProfile(String token, Map<String, String> changes) =>
      _post('/v1/rider/profile', {'changes': changes}, token: token);

  Future<Map<String, dynamic>> setStatus(String token, {required bool online}) =>
      _post('/v1/rider/status', {'online': online}, token: token);

  Future<Map<String, dynamic>> sendLocation(
    String token, {
    required double lat,
    required double lng,
    double? heading,
    double? speed,
    double? accuracy,
  }) =>
      _post('/v1/rider/location', {
        'lat': lat,
        'lng': lng,
        if (heading != null && heading.isFinite && heading >= 0) 'heading': heading,
        if (speed != null && speed.isFinite && speed >= 0) 'speed': speed,
        if (accuracy != null && accuracy.isFinite && accuracy >= 0) 'accuracy': accuracy,
      }, token: token);

  /// Registers this phone's FCM token for the signed-in rider so new offers
  /// can be pushed while the app is in the background.
  Future<void> registerPushToken(String token, String fcmToken) async {
    await _post('/v1/rider/push-token', {'token': fcmToken}, token: token);
  }

  Future<MfRequestsSnapshot> requests(String token) async =>
      MfRequestsSnapshot.fromJson(await _get('/v1/rider/requests', token: token));

  /// Order ids are `OD-...` (catalog orders) or `CO-...` (custom orders);
  /// ride / parcel bookings use `RD-...`. The rider endpoints mirror each other
  /// so the UI can route by id prefix.
  static bool isOrderId(String id) => id.startsWith('OD-') || id.startsWith('CO-');

  String _jobBase(String id) => isOrderId(id) ? '/v1/rider/orders' : '/v1/rider/bookings';

  Future<MfRideBooking> accept(String token, String id) async {
    final json = await _post('${_jobBase(id)}/${Uri.encodeComponent(id)}/accept', const {}, token: token);
    final b = MfRideBooking.tryParse(json['booking']);
    if (b == null) throw RiderApiException('booking_failed');
    return b;
  }

  Future<void> decline(String token, String id) async {
    await _post('${_jobBase(id)}/${Uri.encodeComponent(id)}/decline', const {}, token: token);
  }

  Future<MfRideBooking> arrive(String token, String id) async {
    final json = await _post('${_jobBase(id)}/${Uri.encodeComponent(id)}/arrive', const {}, token: token);
    final b = MfRideBooking.tryParse(json['booking']);
    if (b == null) throw RiderApiException('booking_failed');
    return b;
  }

  Future<MfRideBooking> start(String token, String id, String otp) async {
    final json = await _post('/v1/rider/bookings/${Uri.encodeComponent(id)}/start', {'otp': otp}, token: token);
    final b = MfRideBooking.tryParse(json['booking']);
    if (b == null) throw RiderApiException('booking_failed');
    return b;
  }

  /// Marks an order as picked up at the store (`arrived` -> `picked_up`).
  Future<MfRideBooking> pickupOrder(String token, String id) async {
    final json = await _post('/v1/rider/orders/${Uri.encodeComponent(id)}/pickup', const {}, token: token);
    final b = MfRideBooking.tryParse(json['booking']);
    if (b == null) throw RiderApiException('booking_failed');
    return b;
  }

  /// Custom orders only: sets the extra amount added when the actual shop
  /// price is higher than the customer's quoted price. The Worker recomputes
  /// the cash total (`fare`) and pushes the customer's app.
  Future<MfRideBooking> extraPrice(String token, String id, int extra) async {
    final json = await _post(
      '/v1/rider/orders/${Uri.encodeComponent(id)}/extra',
      {'extra': extra},
      token: token,
    );
    final b = MfRideBooking.tryParse(json['booking']);
    if (b == null) throw RiderApiException('booking_failed');
    return b;
  }

  /// Completes an order delivery after verifying the customer's 4-digit PIN.
  Future<MfRideBooking> deliverOrder(String token, String id, String otp) async {
    final json = await _post('/v1/rider/orders/${Uri.encodeComponent(id)}/deliver', {'otp': otp}, token: token);
    final b = MfRideBooking.tryParse(json['booking']);
    if (b == null) throw RiderApiException('booking_failed');
    return b;
  }

  Future<MfRideBooking> complete(String token, String id) async {
    final json = await _post('/v1/rider/bookings/${Uri.encodeComponent(id)}/complete', const {}, token: token);
    final b = MfRideBooking.tryParse(json['booking']);
    if (b == null) throw RiderApiException('booking_failed');
    return b;
  }

  Future<void> cancelTrip(String token, String id) async {
    await _post('${_jobBase(id)}/${Uri.encodeComponent(id)}/cancel', const {}, token: token);
  }

  Future<List<MfRideBooking>> trips(String token) async {
    final json = await _get('/v1/rider/trips', token: token);
    final raw = json['trips'];
    return [
      if (raw is List)
        for (final t in raw)
          if (MfRideBooking.tryParse(t) != null) MfRideBooking.tryParse(t)!,
    ];
  }

  Future<MfEarnings> earnings(String token) async => MfEarnings.fromJson(await _get('/v1/rider/earnings', token: token));

  /// Road route between two points (same Worker `/v1/route` as the customer app).
  Future<RiderRoute> route({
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
    if (distance == null || duration == null) throw RiderApiException('route_failed');
    return RiderRoute(
      distanceM: distance,
      durationS: duration,
      geometry: parseGeometry(json['geometry']),
      steps: parseSteps(json['steps']),
    );
  }

  static List<RiderRouteStep> parseSteps(Object? raw) {
    if (raw is! List) return const <RiderRouteStep>[];
    final out = <RiderRouteStep>[];
    for (final item in raw) {
      if (item is Map) out.add(RiderRouteStep.fromJson(item.cast<String, dynamic>()));
    }
    return out;
  }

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
