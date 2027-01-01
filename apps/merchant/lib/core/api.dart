import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'models.dart';

/// Error raised for any failed Worker call. [code] is the Worker error string
/// (`not_found`, `invalid_token`, `network`, …) and [data] carries the full
/// JSON body so callers can read `issues`, `application` or `available`.
class MerchantApiException implements Exception {
  MerchantApiException(this.code, {this.status = 0, this.message, this.data = const <String, dynamic>{}});

  final String code;
  final int status;
  final String? message;
  final Map<String, dynamic> data;

  bool get isAuthError => status == 401 && (code == 'invalid_token' || code == 'invalid_login_token');

  @override
  String toString() => 'MerchantApiException($status $code)';
}

/// HTTP client for the Meera Foodi Partner API used by the Merchant app:
/// partner auth (`/v1/partner/auth/*`), application, store, orders, products,
/// earnings, payouts and the in-app update release endpoint.
class MerchantApi {
  MerchantApi({http.Client? client, this.baseUrl = 'https://api.meerafoodi.xyz'}) : _client = client ?? http.Client();

  final http.Client _client;
  final String baseUrl;

  static const Duration _timeout = Duration(seconds: 20);
  static const Duration _uploadTimeout = Duration(seconds: 45);

  Future<Map<String, dynamic>> _send(
    Future<http.Response> Function() run, {
    Duration timeout = _timeout,
  }) async {
    http.Response res;
    try {
      res = await run().timeout(timeout);
    } on TimeoutException {
      throw MerchantApiException('timeout');
    } catch (_) {
      throw MerchantApiException('network');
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
    throw MerchantApiException(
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
      _send(() => _client.get(Uri.parse('$baseUrl$path'), headers: _headers(token: token)));

  Future<Map<String, dynamic>> _post(String path, Map<String, dynamic> body, {String? token, Duration? timeout}) => _send(
        () => _client.post(
          Uri.parse('$baseUrl$path'),
          headers: _headers(token: token, json: true),
          body: jsonEncode(body),
        ),
        timeout: timeout ?? _timeout,
      );

  Future<Map<String, dynamic>> _put(String path, Map<String, dynamic> body, {String? token}) => _send(
        () => _client.put(
          Uri.parse('$baseUrl$path'),
          headers: _headers(token: token, json: true),
          body: jsonEncode(body),
        ),
      );

  Future<Map<String, dynamic>> _delete(String path, {String? token}) =>
      _send(() => _client.delete(Uri.parse('$baseUrl$path'), headers: _headers(token: token)));

  Future<Map<String, dynamic>> config() => _get('/v1/config');

  /// Latest Meera Foodi Merchant release (`GET /v1/app/latest/merchant`).
  Future<Map<String, dynamic>?> latestMerchantRelease() async {
    final json = await _get('/v1/app/latest/merchant');
    return json;
  }

  // ------------------------------ partner auth ------------------------------
  Future<Map<String, dynamic>> partnerOtpRequest(String phone) =>
      _post('/v1/partner/auth/otp/request', {'phone': phone}, timeout: const Duration(seconds: 25));

  Future<Map<String, dynamic>> partnerOtpVerify(String phone, String code) =>
      _post('/v1/partner/auth/otp/verify', {'phone': phone, 'code': code});

  Future<Map<String, dynamic>> partnerGoogleLogin(String ticket) =>
      _post('/v1/partner/auth/google', {'ticket': ticket});

  /// Google OAuth start URL for the Merchant app (`app=merchant` makes the
  /// Worker redirect back to `meerafoodimerchant://oauth`).
  Uri googleStartUri() => Uri.parse('$baseUrl/v1/auth/google/start?app=merchant');

  // ------------------------------ application -------------------------------
  Future<Map<String, dynamic>> fees() => _get('/v1/partner/fees');

  Future<Map<String, dynamic>> apply(Map<String, dynamic> data, {String? token}) =>
      _post('/v1/partner/apply', {'type': 'merchant', 'data': data}, token: token, timeout: const Duration(seconds: 25));

  Future<Map<String, dynamic>> me(String token) => _get('/v1/partner/me', token: token);

  Future<Map<String, dynamic>> updateAccount(String token, Map<String, dynamic> account) =>
      _put('/v1/partner/account', {'account': account}, token: token);

  /// Submits a shop profile change request; it stays pending until an admin
  /// approves it in the private console.
  Future<Map<String, dynamic>> requestProfile(String token, Map<String, String> changes) =>
      _post('/v1/partner/profile', {'changes': changes}, token: token);

  /// Uploads a compressed JPEG data URL to KV-backed media storage and returns
  /// the media id used in application and product records.
  Future<String> uploadMedia(String dataUrl) async {
    final json = await _post('/v1/partner/media', {'dataUrl': dataUrl}, timeout: _uploadTimeout);
    final id = mfStr(json['id']);
    if (id.isEmpty) throw MerchantApiException('invalid_image');
    return id;
  }

  // ------------------------------ store & orders ----------------------------
  Future<MfStoreState> store(String token) async {
    final json = await _get('/v1/partner/store', token: token);
    final raw = json['store'];
    if (raw is! Map) throw MerchantApiException('server_error');
    return MfStoreState.fromJson(mfMap(raw));
  }

  Future<MfStoreState> updateStore(String token, Map<String, dynamic> body) async {
    final json = await _put('/v1/partner/store', body, token: token);
    final raw = json['store'];
    if (raw is! Map) throw MerchantApiException('server_error');
    return MfStoreState.fromJson(mfMap(raw));
  }

  Future<({List<MfOrder> orders, MfOrderStats stats, MfStoreState? store, bool limited})> orders(
    String token, {
    String status = '',
  }) async {
    final json = await _get('/v1/partner/orders${status.isEmpty ? '' : '?status=${Uri.encodeQueryComponent(status)}'}', token: token);
    final orders = [
      if (json['orders'] is List)
        for (final o in json['orders'] as List)
          if (o is Map) MfOrder.fromJson(mfMap(o)),
    ];
    return (
      orders: orders,
      stats: MfOrderStats.fromJson(mfMap(json['stats'])),
      store: json['store'] is Map ? MfStoreState.fromJson(mfMap(json['store'])) : null,
      limited: json['limited'] == true,
    );
  }

  Future<MfOrder> orderAction(String token, String id, String action, {String reason = ''}) async {
    final json = await _post(
      '/v1/partner/orders/${Uri.encodeComponent(id)}/action',
      {'action': action, if (action == 'reject') 'reason': reason},
      token: token,
    );
    final raw = json['order'];
    if (raw is! Map) throw MerchantApiException('server_error');
    return MfOrder.fromJson(mfMap(raw));
  }

  Future<MfInsights> insights(String token, {int days = 7}) async {
    final json = await _get('/v1/partner/insights?days=$days', token: token);
    return MfInsights.fromJson(json);
  }

  // -------------------------------- products --------------------------------
  Future<({List<MfProduct> products, int limit})> products(String token) async {
    final json = await _get('/v1/partner/products', token: token);
    return (
      products: [
        if (json['products'] is List)
          for (final p in json['products'] as List)
            if (p is Map) MfProduct.fromJson(mfMap(p)),
      ],
      limit: mfInt(json['limit'], 40),
    );
  }

  Future<MfProduct> createProduct(String token, Map<String, dynamic> body) async {
    final json = await _post('/v1/partner/products', body, token: token);
    final raw = json['product'];
    if (raw is! Map) throw MerchantApiException('server_error');
    return MfProduct.fromJson(mfMap(raw));
  }

  Future<MfProduct> updateProduct(String token, String id, Map<String, dynamic> body) async {
    final json = await _put('/v1/partner/products/${Uri.encodeComponent(id)}', body, token: token);
    final raw = json['product'];
    if (raw is! Map) throw MerchantApiException('server_error');
    return MfProduct.fromJson(mfMap(raw));
  }

  Future<void> deleteProduct(String token, String id) async {
    await _delete('/v1/partner/products/${Uri.encodeComponent(id)}', token: token);
  }

  // --------------------------- earnings & payouts ---------------------------
  Future<({int balance, List<MfLedgerEntry> entries})> earnings(String token) async {
    final json = await _get('/v1/partner/earnings', token: token);
    return (
      balance: mfInt(json['balance']),
      entries: [
        if (json['entries'] is List)
          for (final e in json['entries'] as List)
            if (e is Map) MfLedgerEntry.fromJson(mfMap(e)),
      ],
    );
  }

  Future<MfPayoutSummary> payouts(String token) async =>
      MfPayoutSummary.fromJson(await _get('/v1/partner/payouts', token: token));

  Future<MfPayoutSummary> requestPayout(String token, int amount) async =>
      MfPayoutSummary.fromJson(await _post('/v1/partner/payouts', {'amount': amount}, token: token));
}
