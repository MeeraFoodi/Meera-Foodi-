import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/order.dart';
import '../core/track_route.dart';
import '../core/ui.dart';
import '../widgets/mf_map.dart';
import '../widgets/order_parts.dart';
import '../widgets/page_header.dart';
import '../widgets/route_parts.dart';

/// Live food / grocery / shop order tracking: store -> customer map with the
/// rider's GPS, status stepper, delivery PIN, bill, rider card with call
/// button, cancel (before pickup) and post-delivery rating.
///
/// Polls `GET /v1/orders/<id>` every 3.6 s while the order is active and stops
/// as soon as it is delivered, cancelled or expired.
class OrderTrackScreen extends StatefulWidget {
  const OrderTrackScreen({super.key, required this.orderId});

  final String orderId;

  @override
  State<OrderTrackScreen> createState() => _OrderTrackScreenState();
}

class _OrderTrackScreenState extends State<OrderTrackScreen> {
  static const Duration _pollEvery = Duration(milliseconds: 3600);

  final MapController _map = MapController();
  MfOrder? _order;
  bool _loading = true;
  String? _error;
  bool _busy = false;
  bool _started = false;
  bool _mapReady = false;
  int _pollFails = 0;
  int? _ratingChoice;
  final Map<String, int> _reviewStars = <String, int>{};
  final Map<String, TextEditingController> _reviewCtl = <String, TextEditingController>{};
  final Map<String, String> _reviewErr = <String, String>{};
  String _reviewBusy = '';
  Timer? _poll;
  Timer? _tick;
  List<List<double>> _route = const <List<double>>[];
  String? _fitKey;
  String _routeKey = '';
  int _routeToken = 0;
  bool _routeLoading = false;
  double? _routeDistanceM;
  double? _routeDurationS;
  double? _routeOriginLat;
  double? _routeOriginLng;
  DateTime? _routeFetchedAt;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    final state = AppScope.read(context);
    for (final o in state.orderHistory) {
      if (o.id == widget.orderId) {
        _order = o;
        _ratingChoice = o.ratingStars;
        _loading = false;
        break;
      }
    }
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && _order?.isSearching == true) setState(() {});
    });
    _load();
  }

  @override
  void dispose() {
    _poll?.cancel();
    _tick?.cancel();
    for (final c in _reviewCtl.values) {
      c.dispose();
    }
    _map.dispose();
    super.dispose();
  }

  Color get _accent => mfOrderAccent(_order?.service ?? 'food');

  void _syncPolling(MfOrder o) {
    if (o.isActive) {
      _poll ??= Timer.periodic(_pollEvery, (_) => _load());
    } else {
      _poll?.cancel();
      _poll = null;
    }
  }

  Future<void> _load() async {
    final state = AppScope.read(context);
    try {
      final o = await state.api.getOrder(widget.orderId);
      if (!mounted) return;
      await state.saveOrder(o);
      if (!mounted) return;
      setState(() {
        _order = o;
        _loading = false;
        _error = null;
        _pollFails = 0;
        if (o.ratingStars != null) _ratingChoice = o.ratingStars;
      });
      _syncPolling(o);
      _syncRoute(o);
      _fitIfNeeded(o);
    } on ApiException catch (e) {
      if (!mounted) return;
      _pollFails++;
      if (_order == null) {
        setState(() {
          _loading = false;
          _error = mfOrderErrorText(state, e);
        });
      } else {
        setState(() {});
      }
    }
  }

  LatLng? get _riderPoint {
    final loc = _order?.riderLocation;
    if (loc == null || !_order!.isActive) return null;
    if (loc.lat == 0 && loc.lng == 0) return null;
    return LatLng(loc.lat, loc.lng);
  }

  CustomerRouteStage _stageFor(MfOrder o) =>
      customerOrderRouteStage(status: o.status, hasRiderPoint: _riderPoint != null);

  void _resetRoute() {
    _routeKey = '';
    _routeToken++;
    _route = const <List<double>>[];
    _routeDistanceM = null;
    _routeDurationS = null;
    _routeLoading = false;
    _routeOriginLat = null;
    _routeOriginLng = null;
    _routeFetchedAt = null;
  }

  /// Keeps the road route in sync with the order stage:
  ///  - accepted + rider GPS: rider -> store, refetched as the rider moves;
  ///  - every other stage: store -> customer.
  void _syncRoute(MfOrder o) {
    final rider = _riderPoint;
    final stage = _stageFor(o);
    final key = '${o.id}:${stage.name}';
    if (key != _routeKey) {
      _resetRoute();
      _routeKey = key;
    }
    final LatLng from;
    final LatLng to;
    if (stage == CustomerRouteStage.toPickup) {
      from = rider!;
      to = LatLng(o.pickup.lat, o.pickup.lng);
    } else {
      from = LatLng(o.pickup.lat, o.pickup.lng);
      to = LatLng(o.drop.lat, o.drop.lng);
    }
    final refresh = stage == CustomerRouteStage.toPickup
        ? trackShouldRefreshRoute(
            lastLat: _routeOriginLat,
            lastLng: _routeOriginLng,
            lat: from.latitude,
            lng: from.longitude,
            lastAt: _routeFetchedAt,
            now: DateTime.now(),
          )
        : _routeFetchedAt == null;
    if (refresh && !_routeLoading) {
      _fetchRoute(key, o, from, to);
    }
  }

  Future<void> _fetchRoute(String key, MfOrder o, LatLng from, LatLng to) async {
    final api = AppScope.read(context).api;
    final token = ++_routeToken;
    final startedAt = DateTime.now();
    setState(() => _routeLoading = true);
    RouteEstimate? r;
    try {
      r = await api.route(
        fromLat: from.latitude,
        fromLng: from.longitude,
        toLat: to.latitude,
        toLng: to.longitude,
      );
    } catch (_) {
      r = null;
    }
    if (!mounted || _routeKey != key || _routeToken != token) return;
    final double distanceM;
    final double durationS;
    final List<List<double>> geometry;
    if (r != null && r.geometry.length >= 2) {
      geometry = r.geometry;
      distanceM = r.distanceM;
      durationS = r.durationS;
    } else {
      final fb = trackFallbackEstimate(
        straightM: trackHaversineMeters(from.latitude, from.longitude, to.latitude, to.longitude),
        kind: 'order',
        service: o.service,
      );
      geometry = [
        [from.latitude, from.longitude],
        [to.latitude, to.longitude],
      ];
      distanceM = fb.distanceM;
      durationS = fb.durationS;
    }
    setState(() {
      _route = geometry;
      _routeDistanceM = distanceM;
      _routeDurationS = durationS;
      _routeLoading = false;
      _routeOriginLat = from.latitude;
      _routeOriginLng = from.longitude;
      _routeFetchedAt = startedAt;
    });
    _fitIfNeeded(o, force: false);
  }

  void _fitIfNeeded(MfOrder o, {bool force = false}) {
    if (!_mapReady || !mounted) return;
    final key = '${o.status}:${o.rider != null}:${_stageFor(o).name}';
    if (!force && key == _fitKey) return;
    _fitKey = key;
    _fitCamera(o);
  }

  void _fitCamera(MfOrder o) {
    if (!_mapReady || !mounted) return;
    final rider = _riderPoint;
    final pickup = LatLng(o.pickup.lat, o.pickup.lng);
    final drop = LatLng(o.drop.lat, o.drop.lng);
    final pts = <LatLng>[];
    if (_stageFor(o) == CustomerRouteStage.toPickup && rider != null) {
      pts.addAll([pickup, rider]);
    } else {
      pts.addAll([pickup, drop]);
      if (rider != null) {
        final d = trackHaversineMeters(rider.latitude, rider.longitude, drop.latitude, drop.longitude);
        if (d < 40000) pts.add(rider);
      }
    }
    _map.fitCamera(
      CameraFit.bounds(
        bounds: LatLngBounds.fromPoints(pts),
        padding: const EdgeInsets.fromLTRB(46, 46, 46, 46),
        maxZoom: 15.5,
      ),
    );
  }

  Future<void> _cancel() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final ok = await showMfCancelOrderConfirm(context, accent: _accent);
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      final o = await state.api.cancelOrder(widget.orderId);
      if (!mounted) return;
      await state.saveOrder(o);
      if (!mounted) return;
      setState(() {
        _order = o;
        _busy = false;
      });
      _syncPolling(o);
      showMfToast(context, state.t('orderCancelledToast'), tone: MfToastTone.info);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      showMfToast(context, mfOrderErrorText(state, e), tone: MfToastTone.error);
      _load();
    }
  }

  Future<void> _rate(int stars) async {
    if (_busy) return;
    final state = AppScope.read(context);
    setState(() => _busy = true);
    try {
      final o = await state.api.rateOrder(widget.orderId, stars);
      if (!mounted) return;
      await state.saveOrder(o);
      if (!mounted) return;
      setState(() {
        _order = o;
        _ratingChoice = stars;
        _busy = false;
      });
      showMfToast(context, state.t('orderRatedToast'), tone: MfToastTone.success);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      showMfToast(context, mfOrderErrorText(state, e), tone: MfToastTone.error);
    }
  }

  TextEditingController _reviewController(String key) =>
      _reviewCtl.putIfAbsent(key, () => TextEditingController());

  Future<void> _submitReview(String key, String productId, int variantIndex) async {
    if (_reviewBusy.isNotEmpty) return;
    final state = AppScope.read(context);
    final stars = _reviewStars[key] ?? 0;
    final text = _reviewController(key).text.trim();
    if (stars < 1) {
      setState(() => _reviewErr[key] = state.t('orderReviewStarsRequired'));
      return;
    }
    if (text.length < 2) {
      setState(() => _reviewErr[key] = state.t('orderReviewTextRequired'));
      return;
    }
    setState(() {
      _reviewBusy = key;
      _reviewErr.remove(key);
    });
    try {
      final o = await state.api.submitOrderReview(
        widget.orderId,
        productId: productId,
        variant: variantIndex,
        stars: stars,
        text: text,
      );
      if (!mounted) return;
      await state.saveOrder(o);
      if (!mounted) return;
      setState(() {
        _order = o;
        _reviewBusy = '';
      });
      showMfToast(context, state.t('orderReviewSubmittedToast'), tone: MfToastTone.success);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _reviewBusy = '';
        _reviewErr[key] = mfOrderErrorText(state, e);
      });
      showMfToast(context, mfOrderErrorText(state, e), tone: MfToastTone.error);
    }
  }

  Future<void> _call(String phone) async {
    final uri = trackTelUri(phone);
    if (uri == null) return;
    var ok = false;
    try {
      ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      ok = false;
    }
    if (!ok) {
      try {
        ok = await launchUrl(uri);
      } catch (_) {
        ok = false;
      }
    }
    if (!mounted) return;
    if (!ok) {
      showMfToast(context, AppScope.read(context).t('openFailed'), tone: MfToastTone.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final o = _order;
    final accent = _accent;
    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('orderTrackTitle'),
            subtitle: digitsFor(state.isBn, widget.orderId),
            accent: accent,
            trailing: MfIconButton(
              icon: Icons.refresh_rounded,
              foreground: Colors.white,
              background: Colors.white.withValues(alpha: 0.16),
              tooltip: state.t('retry'),
              size: 42,
              onPressed: () => _load(),
            ),
          ),
          Expanded(
            child: _loading && o == null
                ? Center(child: CircularProgressIndicator(color: accent))
                : o == null
                    ? _errorView(state, accent)
                    : _content(context, state, o, accent),
          ),
        ],
      ),
    );
  }

  Widget _errorView(AppState state, Color accent) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          MfEmptyState(
            icon: Icons.receipt_long_rounded,
            iconColor: accent,
            title: state.t('orderNotFound'),
            message: _error ?? state.t('orderFailed'),
          ),
          const SizedBox(height: 10),
          MfButton(
            label: state.t('retry'),
            icon: Icons.refresh_rounded,
            color: accent,
            expanded: false,
            onPressed: () {
              setState(() {
                _loading = true;
                _error = null;
              });
              _load();
            },
          ),
        ],
      ),
    );
  }

  Widget _content(BuildContext context, AppState state, MfOrder o, Color accent) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
      children: [
        if (_pollFails >= 2)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: MfNoticeBanner(
              message: state.t('networkError'),
              icon: Icons.wifi_off_rounded,
              color: MfColors.danger,
              actionLabel: state.t('retry'),
              onAction: _load,
            ),
          ),
        _mapCard(context, state, o, accent),
        const SizedBox(height: 12),
        _statusCard(context, state, o, accent),
        if (o.isActive && o.isSearching) ...[
          const SizedBox(height: 10),
          _searchProgress(context, state, o, accent),
        ],
        if (o.isActive) ...[
          const SizedBox(height: 12),
          _stepper(context, state, o, accent),
        ],
        if (o.showDeliveryOtp) ...[
          const SizedBox(height: 12),
          _otpCard(context, state, o, accent),
        ],
        if (o.rider != null) ...[
          const SizedBox(height: 12),
          _riderCard(context, state, o, accent),
        ],
        const SizedBox(height: 12),
        _orderCard(context, state, o, accent),
        if (o.isCompleted && o.ratingStars == null) ...[
          const SizedBox(height: 12),
          _ratingCard(context, state, o, accent),
        ] else if (o.isCompleted && o.ratingStars != null) ...[
          const SizedBox(height: 12),
          _ratedRow(context, state, o),
        ],
        if (o.isCompleted) ...[
          const SizedBox(height: 12),
          _reviewsCard(context, state, o, accent),
        ],
        if (o.canCancel) ...[
          const SizedBox(height: 16),
          MfButton(
            label: state.t('orderCancelAction'),
            icon: Icons.close_rounded,
            color: MfColors.danger,
            loading: _busy,
            onPressed: _busy ? null : _cancel,
          ),
        ],
      ],
    );
  }

  String? _routeEtaText(AppState state, MfOrder o, Color accent) {
    if (!o.isActive) return null;
    final stage = _stageFor(o);
    final isBn = state.isBn;
    if (stage == CustomerRouteStage.toPickup) {
      final dist = _routeDistanceM;
      final dur = _routeDurationS;
      if (dist == null || dur == null) return state.t('trackRouteUpdating');
      return state
          .t('orderRiderToStoreEta')
          .replaceAll('{km}', kmFor(isBn, dist / 1000))
          .replaceAll('{min}', minFor(isBn, (dur / 60).round().clamp(1, 999)));
    }
    if (o.status == 'arrived' || o.status == 'picked_up') {
      final dist = _routeDistanceM ?? o.distanceM;
      final dur = _routeDurationS ?? o.durationS;
      return state
          .t('orderToCustomerEta')
          .replaceAll('{km}', kmFor(isBn, dist / 1000))
          .replaceAll('{min}', minFor(isBn, (dur / 60).round().clamp(1, 999)));
    }
    return null;
  }

  Widget _mapCard(BuildContext context, AppState state, MfOrder o, Color accent) {
    final rider = _riderPoint;
    final store = LatLng(o.pickup.lat, o.pickup.lng);
    final drop = LatLng(o.drop.lat, o.drop.lng);
    final line = _route.map((p) => LatLng(p[0], p[1])).toList(growable: false);
    final eta = _routeEtaText(state, o, accent);
    return ClipRRect(
      borderRadius: BorderRadius.circular(MfRadii.xl),
      child: SizedBox(
        height: 270,
        child: Stack(
          children: [
            Positioned.fill(
              child: FlutterMap(
                mapController: _map,
                options: MapOptions(
                  initialCenter: store,
                  initialZoom: 14,
                  minZoom: 9,
                  maxZoom: 19,
                  backgroundColor: context.mfSurface2,
                  interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
                  onMapReady: () {
                    _mapReady = true;
                    if (_order != null) _fitIfNeeded(_order!, force: true);
                  },
                ),
                children: [
                  const MfTileLayer(),
                  if (line.length >= 2)
                    PolylineLayer(
                      polylines: [
                        Polyline(points: line, strokeWidth: 7, color: Colors.white.withValues(alpha: 0.9)),
                        Polyline(points: line, strokeWidth: 4, color: accent),
                      ],
                    ),
                  MarkerLayer(
                    markers: [
                      Marker(
                        point: store,
                        width: 36,
                        height: 36,
                        child: MfMapPin(color: accent, icon: mfOrderIcon(o.service)),
                      ),
                      Marker(
                        point: drop,
                        width: 36,
                        height: 36,
                        child: const MfMapPin(color: MfColors.danger, icon: Icons.location_on_rounded),
                      ),
                      if (rider != null)
                        Marker(
                          point: rider,
                          width: 40,
                          height: 40,
                          child: const MfMapPin(color: MfColors.brand, icon: Icons.two_wheeler_rounded, size: 40),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            if (eta != null)
              Positioned(
                left: 8,
                top: 8,
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 240),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                  decoration: BoxDecoration(
                    color: context.mfSurface,
                    borderRadius: BorderRadius.circular(MfRadii.pill),
                    border: Border.all(color: accent.withValues(alpha: 0.35)),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: context.isDark ? 0.35 : 0.12),
                        blurRadius: 10,
                        offset: const Offset(0, 3),
                      ),
                    ],
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (_routeLoading)
                        SizedBox(
                          width: 13,
                          height: 13,
                          child: CircularProgressIndicator(strokeWidth: 2, color: accent),
                        )
                      else
                        Icon(
                          _stageFor(o) == CustomerRouteStage.toPickup ? Icons.near_me_rounded : Icons.route_rounded,
                          size: 15,
                          color: accent,
                        ),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(
                          eta,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: context.mfText.labelSmall?.copyWith(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w700,
                            color: context.mfInk,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            Positioned(
              right: 8,
              top: 8,
              child: Material(
                color: context.mfSurface,
                shape: const CircleBorder(),
                elevation: 2,
                child: IconButton(
                  tooltip: state.t('onMap'),
                  icon: Icon(Icons.center_focus_strong_rounded, color: accent),
                  onPressed: () => _fitCamera(o),
                ),
              ),
            ),
            const Positioned(left: 8, bottom: 8, child: MfOsmCredit()),
          ],
        ),
      ),
    );
  }

  Widget _statusCard(BuildContext context, AppState state, MfOrder o, Color accent) {
    final color = o.isCompleted
        ? MfColors.success
        : (o.isActive ? accent : (o.status == 'expired' ? MfColors.parcel : MfColors.danger));
    final icon = o.isCompleted
        ? Icons.check_circle_rounded
        : switch (o.status) {
            'picked_up' => Icons.delivery_dining_rounded,
            'accepted' || 'arrived' => Icons.directions_run_rounded,
            'searching' => Icons.radar_rounded,
            _ => Icons.info_rounded,
          };
    final hint = switch (o.status) {
      'searching' => state.t('orderSearchingHint'),
      'accepted' => state.t('orderAcceptedHint'),
      'arrived' => state.t('orderArrivedHint'),
      'picked_up' => state.t('orderPickedUpHint'),
      'delivered' => state.t('orderDeliveredHint'),
      'expired' => state.t('orderExpiredHint'),
      _ => '',
    };
    final merchantHint = mfOrderMerchantHint(state, o);
    final rejectNote = !o.isCustom && o.isMerchantRejected && o.merchantRejectReason.isNotEmpty
        ? '${state.t('merchantRejectReasonLabel')}: ${o.merchantRejectReason}'
        : '';
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: color.withValues(alpha: context.isDark ? 0.18 : 0.08),
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            child: Icon(icon, color: Colors.white, size: 20),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  mfOrderStatusText(state, o),
                  style: context.mfText.titleMedium?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w800),
                ),
                if (hint.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    hint,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.35, color: context.mfInkSoft),
                  ),
                ],
                if (merchantHint.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(Icons.storefront_rounded, size: 14, color: color),
                      const SizedBox(width: 5),
                      Expanded(
                        child: Text(
                          merchantHint,
                          style: context.mfText.bodySmall?.copyWith(
                            fontSize: 12.5,
                            height: 1.35,
                            fontWeight: FontWeight.w600,
                            color: color,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                if (rejectNote.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    rejectNote,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.35, color: MfColors.danger),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _searchProgress(BuildContext context, AppState state, MfOrder o, Color accent) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final remainingMs = o.expiresAt <= 0 ? 0 : (o.expiresAt - now).clamp(0, 120000);
    final totalMs = 120000.0;
    final left = (remainingMs / 1000).ceil();
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.timer_outlined, size: 16, color: accent),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  state.t('searchingExpiresIn'),
                  style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w600, color: context.mfInkSoft),
                ),
              ),
              Text(
                '${digitsFor(state.isBn, left)} ${state.isBn ? 'সেকেন্ড' : 's'}',
                style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700, color: accent),
              ),
            ],
          ),
          const SizedBox(height: 7),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: LinearProgressIndicator(
              value: (remainingMs / totalMs).clamp(0.0, 1.0),
              minHeight: 6,
              backgroundColor: accent.withValues(alpha: 0.15),
              valueColor: AlwaysStoppedAnimation<Color>(accent),
            ),
          ),
        ],
      ),
    );
  }

  int _stepIndex(String status) {
    switch (status) {
      case 'searching':
        return 0;
      case 'accepted':
      case 'arrived':
        return 1;
      case 'picked_up':
        return 2;
      default:
        return 3;
    }
  }

  Widget _stepper(BuildContext context, AppState state, MfOrder o, Color accent) {
    final labels = [
      state.t('orderStepPlaced'),
      state.t('orderStepRider'),
      state.t('orderStepPickedUp'),
      state.t('orderStepDelivered'),
    ];
    final current = _stepIndex(o.status);
    final doneAll = o.isCompleted;
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 12, 10, 10),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var i = 0; i < labels.length; i++)
            Expanded(
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Container(
                          height: 3,
                          color: i == 0
                              ? Colors.transparent
                              : ((doneAll || i <= current) ? accent : context.mfLine),
                        ),
                      ),
                      Container(
                        width: 24,
                        height: 24,
                        decoration: BoxDecoration(
                          color: (doneAll || i <= current) ? accent : context.mfSurface2,
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: (doneAll || i <= current) ? accent : context.mfLine,
                            width: 1.5,
                          ),
                        ),
                        child: Icon(
                          (doneAll || i < current)
                              ? Icons.check_rounded
                              : (i == current ? Icons.circle : Icons.circle_outlined),
                          size: (doneAll || i < current) ? 14 : 8,
                          color: (doneAll || i <= current) ? Colors.white : context.mfMuted,
                        ),
                      ),
                      Expanded(
                        child: Container(
                          height: 3,
                          color: i == labels.length - 1
                              ? Colors.transparent
                              : ((doneAll || i < current) ? accent : context.mfLine),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 5),
                  Text(
                    labels[i],
                    maxLines: 2,
                    textAlign: TextAlign.center,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.labelSmall?.copyWith(
                      fontSize: 10.5,
                      height: 1.2,
                      fontWeight: (doneAll || i == current) ? FontWeight.w700 : FontWeight.w500,
                      color: (doneAll || i <= current) ? context.mfInk : context.mfMuted,
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _otpCard(BuildContext context, AppState state, MfOrder o, Color accent) {
    final digits = digitsFor(state.isBn, o.deliveryOtp).split('');
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: context.isDark ? 0.18 : 0.07),
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: accent.withValues(alpha: 0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.lock_rounded, size: 18, color: accent),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  state.t('orderDeliveryPinLabel'),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 3),
          Text(
            state.t('orderDeliveryPinHint'),
            style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft, height: 1.35),
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < digits.length; i++) ...[
                if (i > 0) const SizedBox(width: 8),
                Container(
                  width: 42,
                  height: 48,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: context.mfSurface,
                    borderRadius: BorderRadius.circular(MfRadii.m),
                    border: Border.all(color: accent, width: 1.5),
                  ),
                  child: Text(
                    digits[i],
                    style: context.mfText.headlineSmall?.copyWith(fontSize: 24, fontWeight: FontWeight.w800, color: accent),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Widget _riderCard(BuildContext context, AppState state, MfOrder o, Color accent) {
    final rider = o.rider!;
    final name = rider.name.trim().isEmpty ? state.t('riderFallbackName') : rider.name.trim();
    final vehicle = [rider.vehicleModel.trim(), rider.vehicleReg.trim()].where((s) => s.isNotEmpty).join(' · ');
    final loc = o.riderLocation;
    final locNote = loc == null
        ? (o.isActive ? state.t('riderLocationWaiting') : '')
        : (loc.stale ? state.t('riderLocationStale') : '');
    final eta = _routeEtaText(state, o, accent);
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 12, 8, 12),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              CircleAvatar(
                radius: 22,
                backgroundColor: accent.withValues(alpha: context.isDark ? 0.3 : 0.14),
                child: Text(
                  name.isEmpty ? '?' : name.characters.first,
                  style: context.mfText.titleLarge?.copyWith(fontWeight: FontWeight.w800, color: accent),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 1),
                    Row(
                      children: [
                        const Icon(Icons.star_rounded, size: 15, color: MfColors.amber),
                        const SizedBox(width: 2),
                        Text(
                          ratingFor(state.isBn, rider.rating),
                          style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            vehicle.isEmpty ? state.t('yourRider') : vehicle,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfInkSoft),
                          ),
                        ),
                      ],
                    ),
                    if (rider.phone.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      InkWell(
                        borderRadius: BorderRadius.circular(MfRadii.s),
                        onTap: () => _call(rider.phone),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 2),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.phone_rounded, size: 13, color: MfColors.success),
                              const SizedBox(width: 4),
                              Text(
                                digitsFor(state.isBn, rider.phone),
                                style: context.mfText.labelSmall?.copyWith(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: MfColors.success,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 6),
              MfIconButton(
                icon: Icons.call_rounded,
                tooltip: state.t('callRider'),
                background: MfColors.success,
                foreground: Colors.white,
                size: 42,
                iconSize: 20,
                onPressed: rider.phone.isEmpty ? null : () => _call(rider.phone),
              ),
            ],
          ),
          if (o.isActive && eta != null) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: accent.withValues(alpha: context.isDark ? 0.2 : 0.08),
                borderRadius: BorderRadius.circular(MfRadii.m),
              ),
              child: Row(
                children: [
                  Icon(
                    _stageFor(o) == CustomerRouteStage.toPickup ? Icons.near_me_rounded : Icons.route_rounded,
                    size: 16,
                    color: accent,
                  ),
                  const SizedBox(width: 7),
                  Expanded(
                    child: Text(
                      eta,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
            ),
          ],
          if (locNote.isNotEmpty) ...[
            const SizedBox(height: 8),
            Row(
              children: [
                Icon(loc != null && loc.stale ? Icons.gps_not_fixed_rounded : Icons.gps_fixed_rounded,
                    size: 14, color: context.mfMuted),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    locNote,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _orderCard(BuildContext context, AppState state, MfOrder o, Color accent) {
    final isBn = state.isBn;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Text(o.store.emoji, style: const TextStyle(fontSize: 22, height: 1.1)),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      o.store.label(isBn),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
                    ),
                    if (o.store.area(isBn).isNotEmpty)
                      Text(
                        o.store.area(isBn),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: MfColors.success.withValues(alpha: context.isDark ? 0.24 : 0.1),
                  borderRadius: BorderRadius.circular(MfRadii.pill),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.payments_rounded, size: 13, color: MfColors.success),
                    const SizedBox(width: 4),
                    Text(
                      state.t('bookingCashTag'),
                      style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: MfColors.success),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const Padding(padding: EdgeInsets.symmetric(vertical: 10), child: Divider(height: 1)),
          Text(
            state.t('orderItemsTitle'),
            style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          for (final item in o.items)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${digitsFor(isBn, item.qty)} × ',
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w700, color: accent),
                  ),
                  Expanded(
                    child: Text(
                      '${item.name(isBn)}${item.variant(isBn).isEmpty ? '' : ' (${item.variant(isBn)})'}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    moneyFor(isBn, item.lineTotal),
                    style: context.mfText.labelLarge?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w700),
                  ),
                ],
              ),
            ),
          const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Divider(height: 1)),
          _billRow(context, state.t('cartSubtotal'), moneyFor(isBn, o.subtotal), isBn),
          _billRow(context, state.t('cartDelivery'), o.deliveryFee == 0 ? state.t('freeDelivery') : moneyFor(isBn, o.deliveryFee), isBn),
          if (o.discount > 0)
            _billRow(
              context,
              o.couponCode.isNotEmpty ? state.t('discountWithCode').replaceAll('{code}', o.couponCode) : state.t('discountLabel'),
              '−${moneyFor(isBn, o.discount)}',
              isBn,
              color: MfColors.grocery,
            ),
          const SizedBox(height: 2),
          _billRow(context, state.t('cartTotal'), moneyFor(isBn, o.total), isBn, strong: true, color: accent),
          const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Divider(height: 1)),
          _tripLine(context, icon: Icons.storefront_rounded, color: accent, label: state.t('orderStoreLabel'), title: o.pickup.name, sub: o.pickup.label),
          const SizedBox(height: 8),
          _tripLine(context, icon: Icons.location_on_rounded, color: MfColors.danger, label: state.t('orderDeliverTo'), title: o.drop.name, sub: o.drop.label),
          if (o.note.isNotEmpty) ...[
            const SizedBox(height: 8),
            _tripLine(context, icon: Icons.sticky_note_2_rounded, color: MfColors.muted, label: state.t('noteLabel'), title: o.note, sub: ''),
          ],
          if (o.km > 0) ...[
            const SizedBox(height: 8),
            Text(
              '${kmFor(isBn, o.km)} · ${minFor(isBn, (o.durationS / 60).round())}',
              style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
            ),
          ],
        ],
      ),
    );
  }

  Widget _billRow(BuildContext context, String label, String value, bool isBn, {bool strong = false, Color? color}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              style: context.mfText.bodySmall?.copyWith(
                fontSize: strong ? 13.5 : 12.5,
                fontWeight: strong ? FontWeight.w700 : FontWeight.w400,
                color: strong ? context.mfInk : context.mfInkSoft,
              ),
            ),
          ),
          Text(
            value,
            style: context.mfText.titleSmall?.copyWith(
              fontSize: strong ? 17 : 13.5,
              fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
              color: strong ? color : null,
            ),
          ),
        ],
      ),
    );
  }

  Widget _ratingCard(BuildContext context, AppState state, MfOrder o, Color accent) {
    final choice = _ratingChoice ?? 0;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: MfColors.amber.withValues(alpha: 0.5)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            state.t('orderRateTitle'),
            style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 2),
          Text(
            state.t('bookingRateHint'),
            style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft),
          ),
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 1; i <= 5; i++)
                IconButton(
                  tooltip: '$i',
                  visualDensity: VisualDensity.compact,
                  iconSize: 32,
                  onPressed: _busy ? null : () => setState(() => _ratingChoice = i),
                  icon: Icon(
                    i <= choice ? Icons.star_rounded : Icons.star_border_rounded,
                    color: MfColors.amber,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 6),
          MfButton(
            label: state.t('bookingSubmitRating'),
            icon: Icons.star_rounded,
            color: accent,
            loading: _busy,
            onPressed: choice < 1 || _busy ? null : () => _rate(choice),
          ),
        ],
      ),
    );
  }

  Widget _ratedRow(BuildContext context, AppState state, MfOrder o) {
    final stars = o.ratingStars ?? 0;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: MfColors.success.withValues(alpha: context.isDark ? 0.18 : 0.08),
        borderRadius: BorderRadius.circular(MfRadii.l),
      ),
      child: Row(
        children: [
          for (var i = 1; i <= 5; i++)
            Icon(i <= stars ? Icons.star_rounded : Icons.star_border_rounded, size: 20, color: MfColors.amber),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              state.t('bookingRated'),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }

  Widget _reviewsCard(BuildContext context, AppState state, MfOrder o, Color accent) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            state.t('orderReviewTitle'),
            style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 2),
          Text(
            state.t('orderReviewHint'),
            style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, height: 1.45),
          ),
          const SizedBox(height: 10),
          for (var idx = 0; idx < o.items.length; idx++) ...[
            if (idx > 0) const SizedBox(height: 10),
            _reviewItem(context, state, o, o.items[idx], idx, accent),
          ],
        ],
      ),
    );
  }

  Widget _reviewItem(BuildContext context, AppState state, MfOrder o, MfOrderItem item, int idx, Color accent) {
    final isBn = state.isBn;
    final key = '${item.productId}:${item.variantIndex}:$idx';
    final existing = o.reviewFor(item.productId, item.variantIndex);
    final stars = _reviewStars[key] ?? 0;
    final busy = _reviewBusy == key;
    final name = item.name(isBn);
    final variant = item.variant(isBn);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.mfSurface2,
        borderRadius: BorderRadius.circular(MfRadii.m),
        border: Border.all(color: context.mfLine),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(item.emoji, style: const TextStyle(fontSize: 22, height: 1.1)),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      variant.isEmpty ? name : '$name · $variant',
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    Text(
                      state.t('orderItemCount').replaceAll('{n}', '${item.qty}'),
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (existing != null) ...[
            const SizedBox(height: 8),
            MfPill(label: state.t('orderReviewSubmitted'), tone: MfTone.amber),
            const SizedBox(height: 6),
            Row(
              children: [
                for (var i = 1; i <= 5; i++)
                  Icon(i <= existing.stars ? Icons.star_rounded : Icons.star_border_rounded, size: 17, color: MfColors.amber),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              existing.text,
              style: context.mfText.bodyMedium?.copyWith(fontSize: 13.5, height: 1.5),
            ),
          ] else ...[
            const SizedBox(height: 8),
            Row(
              children: [
                for (var i = 1; i <= 5; i++)
                  IconButton(
                    tooltip: '$i',
                    visualDensity: VisualDensity.compact,
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(minWidth: 30, minHeight: 32),
                    iconSize: 26,
                    onPressed: _reviewBusy.isNotEmpty
                        ? null
                        : () => setState(() {
                              _reviewStars[key] = i;
                              _reviewErr.remove(key);
                            }),
                    icon: Icon(
                      i <= stars ? Icons.star_rounded : Icons.star_border_rounded,
                      color: MfColors.amber,
                    ),
                  ),
                const SizedBox(width: 4),
                Expanded(
                  child: Text(
                    stars > 0 ? '$stars/5' : state.t('orderReviewTapStar'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            MfTextField(
              controller: _reviewController(key),
              hint: state.t('orderReviewTextHint'),
              maxLines: 3,
              maxLength: 600,
              enabled: _reviewBusy.isEmpty || busy,
              onChanged: (_) {
                if (_reviewErr.containsKey(key)) setState(() => _reviewErr.remove(key));
              },
            ),
            if (_reviewErr[key] != null) ...[
              const SizedBox(height: 4),
              Text(
                _reviewErr[key]!,
                style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: MfColors.danger, fontWeight: FontWeight.w600),
              ),
            ],
            const SizedBox(height: 6),
            MfButton(
              label: busy ? state.t('orderReviewSubmitting') : state.t('orderReviewSubmit'),
              icon: Icons.rate_review_rounded,
              color: accent,
              loading: busy,
              onPressed: _reviewBusy.isNotEmpty ? null : () => _submitReview(key, item.productId, item.variantIndex),
            ),
          ],
        ],
      ),
    );
  }

  Widget _tripLine(
    BuildContext context, {
    required IconData icon,
    required Color color,
    required String label,
    required String title,
    required String sub,
  }) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Icon(icon, size: 17, color: color),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted, fontWeight: FontWeight.w600),
              ),
              Text(
                title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
              ),
              if (sub.isNotEmpty && sub != title)
                Text(
                  sub,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfInkSoft),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
