import 'dart:async';

import 'package:flutter/foundation.dart';

import 'api.dart';
import 'models.dart';
import 'state.dart';

/// Live merchant workspace data loaded from the Worker: store availability,
/// orders, products, earnings ledger and payouts. Shared by the Home, Orders,
/// Products and Earnings tabs so an action in one tab is reflected everywhere.
class MerchantWorkspace extends ChangeNotifier {
  MerchantWorkspace(this.state);

  final MerchantState state;
  bool _disposed = false;

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  // --------------------------------- data ---------------------------------
  MfStoreState? _store;
  List<MfOrder> _orders = const <MfOrder>[];
  MfOrderStats _orderStats = const MfOrderStats();
  bool _ordersLimited = false;
  List<MfProduct> _products = const <MfProduct>[];
  int _productLimit = 40;
  ({int balance, List<MfLedgerEntry> entries})? _earnings;
  MfPayoutSummary? _payouts;

  // -------------------------------- status --------------------------------
  bool _homeLoading = false;
  bool _ordersLoading = false;
  bool _productsLoading = false;
  bool _earningsLoading = false;
  bool _homeLoaded = false;
  bool _ordersLoaded = false;
  bool _productsLoaded = false;
  bool _earningsLoaded = false;
  Object? _homeError;
  Object? _ordersError;
  Object? _productsError;
  Object? _earningsError;

  MfStoreState? get store => _store;
  List<MfOrder> get orders => _orders;
  MfOrderStats get orderStats => _orderStats;
  bool get ordersLimited => _ordersLimited;
  List<MfProduct> get products => _products;
  int get productLimit => _productLimit;
  int get pendingProducts => _products.where((p) => p.status == 'pending').length;
  ({int balance, List<MfLedgerEntry> entries})? get earnings => _earnings;
  MfPayoutSummary? get payouts => _payouts;

  bool get homeLoading => _homeLoading;
  bool get ordersLoading => _ordersLoading;
  bool get productsLoading => _productsLoading;
  bool get earningsLoading => _earningsLoading;
  bool get homeLoaded => _homeLoaded;
  bool get ordersLoaded => _ordersLoaded;
  bool get productsLoaded => _productsLoaded;
  bool get earningsLoaded => _earningsLoaded;
  Object? get homeError => _homeError;
  Object? get ordersError => _ordersError;
  Object? get productsError => _productsError;
  Object? get earningsError => _earningsError;

  /// Forgets every cached server record (used when the workspace is rebuilt
  /// for a new session).
  void reset() {
    _store = null;
    _orders = const <MfOrder>[];
    _orderStats = const MfOrderStats();
    _ordersLimited = false;
    _products = const <MfProduct>[];
    _productLimit = 40;
    _earnings = null;
    _payouts = null;
    _homeLoading = false;
    _ordersLoading = false;
    _productsLoading = false;
    _earningsLoading = false;
    _homeLoaded = false;
    _ordersLoaded = false;
    _productsLoaded = false;
    _earningsLoaded = false;
    _homeError = null;
    _ordersError = null;
    _productsError = null;
    _earningsError = null;
    _notify();
  }

  Future<void> _capture(Future<void> Function() run, void Function(Object e) onError) async {
    try {
      await run();
    } catch (e) {
      onError(e);
    }
  }

  bool _isAuth(Object e) => e is MerchantApiException && e.isAuthError;

  // --------------------------------- home ---------------------------------
  Future<void> refreshHome({bool silent = false}) async {
    if (_homeLoading) return;
    _homeLoading = true;
    _ordersLoading = true;
    _productsLoading = true;
    if (!silent) _homeError = null;
    _notify();
    Object? err;
    void onErr(Object e) {
      if (!_isAuth(e)) err ??= e;
    }

    await Future.wait([
      _capture(() async {
        final r = await state.guarded((t) => state.api.orders(t));
        _orders = r.orders;
        _orderStats = r.stats;
        _ordersLimited = r.limited;
        if (r.store != null) _store = r.store;
        _ordersLoaded = true;
        _ordersError = null;
      }, onErr),
      _capture(() async {
        _store = await state.guarded((t) => state.api.store(t));
      }, onErr),
      _capture(() async {
        final r = await state.guarded((t) => state.api.products(t));
        _products = r.products;
        _productLimit = r.limit;
        _productsLoaded = true;
        _productsError = null;
      }, onErr),
      _capture(() async {
        _payouts ??= await state.guarded((t) => state.api.payouts(t));
      }, onErr),
    ]);
    _homeLoading = false;
    _ordersLoading = false;
    _productsLoading = false;
    if (!state.hasSession) {
      _notify();
      return;
    }
    _homeError = err;
    _homeLoaded = true;
    _notify();
  }

  // -------------------------------- orders --------------------------------
  Future<void> refreshOrders({bool silent = false}) async {
    if (_ordersLoading) return;
    _ordersLoading = true;
    if (!silent) _ordersError = null;
    _notify();
    Object? err;
    try {
      final r = await state.guarded((t) => state.api.orders(t));
      _orders = r.orders;
      _orderStats = r.stats;
      _ordersLimited = r.limited;
      if (r.store != null) _store = r.store;
      _ordersLoaded = true;
      _ordersError = null;
    } catch (e) {
      if (!_isAuth(e)) err = e;
    }
    _ordersLoading = false;
    if (state.hasSession) _ordersError = err;
    _notify();
  }

  Future<MfOrder> orderAction(String id, String action, {String reason = ''}) async {
    final updated = await state.guarded((t) => state.api.orderAction(t, id, action, reason: reason));
    final idx = _orders.indexWhere((o) => o.id == id);
    if (idx >= 0) {
      final next = List<MfOrder>.of(_orders);
      next[idx] = updated;
      _orders = next;
    }
    _notify();
    unawaited(refreshOrders(silent: true).catchError((_) {}));
    unawaited(refreshHome(silent: true).catchError((_) {}));
    return updated;
  }

  // --------------------------------- store --------------------------------
  Future<MfStoreState> updateStore(Map<String, dynamic> body) async {
    final next = await state.guarded((t) => state.api.updateStore(t, body));
    _store = next;
    _notify();
    return next;
  }

  // ------------------------------- products -------------------------------
  Future<void> refreshProducts({bool silent = false}) async {
    if (_productsLoading) return;
    _productsLoading = true;
    if (!silent) _productsError = null;
    _notify();
    Object? err;
    try {
      final r = await state.guarded((t) => state.api.products(t));
      _products = r.products;
      _productLimit = r.limit;
      _productsLoaded = true;
      _productsError = null;
    } catch (e) {
      if (!_isAuth(e)) err = e;
    }
    _productsLoading = false;
    if (state.hasSession) _productsError = err;
    _notify();
  }

  Future<MfProduct> createProduct(Map<String, dynamic> body) async {
    final created = await state.guarded((t) => state.api.createProduct(t, body));
    _products = [created, ..._products.where((p) => p.id != created.id)];
    _notify();
    unawaited(refreshProducts(silent: true).catchError((_) {}));
    return created;
  }

  Future<MfProduct> updateProduct(String id, Map<String, dynamic> body) async {
    final updated = await state.guarded((t) => state.api.updateProduct(t, id, body));
    _products = [updated, ..._products.where((p) => p.id != updated.id)];
    _notify();
    unawaited(refreshProducts(silent: true).catchError((_) {}));
    return updated;
  }

  Future<void> deleteProduct(String id) async {
    await state.guarded((t) => state.api.deleteProduct(t, id));
    _products = _products.where((p) => p.id != id).toList(growable: false);
    _notify();
  }

  // ------------------------------- earnings -------------------------------
  Future<void> refreshEarnings({bool silent = false}) async {
    if (_earningsLoading) return;
    _earningsLoading = true;
    if (!silent) _earningsError = null;
    _notify();
    Object? err;
    void onErr(Object e) {
      if (!_isAuth(e)) err ??= e;
    }

    await Future.wait([
      _capture(() async {
        _earnings = await state.guarded((t) => state.api.earnings(t));
      }, onErr),
      _capture(() async {
        _payouts = await state.guarded((t) => state.api.payouts(t));
      }, onErr),
    ]);
    _earningsLoading = false;
    if (state.hasSession) {
      _earningsError = err;
      _earningsLoaded = true;
    }
    _notify();
  }

  Future<MfPayoutSummary> requestPayout(int amount) async {
    final summary = await state.guarded((t) => state.api.requestPayout(t, amount));
    _payouts = summary;
    _notify();
    unawaited(refreshEarnings(silent: true).catchError((_) {}));
    return summary;
  }

  Future<void> savePayoutAccount(Map<String, dynamic> account) async {
    await state.updateAccount(account);
    unawaited(refreshEarnings(silent: true).catchError((_) {}));
  }

  // ------------------------------- insights -------------------------------
  Future<MfInsights> loadInsights(int days) => state.guarded((t) => state.api.insights(t, days: days));
}
