import 'dart:async';

import 'package:flutter/material.dart';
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

/// Live custom order tracking: rider card with call button, status stepper,
/// item list with photos, estimated bill (items + service charge + delivery +
/// any extra charge added by the rider), delivery PIN, cancel before pickup
/// and post-delivery rating.
///
/// Polls `GET /v1/orders/<id>` every 5 s while the order is active so an
/// extra charge added by the rider updates the customer's total live.
class CustomOrderTrackScreen extends StatefulWidget {
  const CustomOrderTrackScreen({super.key, required this.orderId});

  final String orderId;

  @override
  State<CustomOrderTrackScreen> createState() => _CustomOrderTrackScreenState();
}

class _CustomOrderTrackScreenState extends State<CustomOrderTrackScreen> {
  static const Duration _pollEvery = Duration(seconds: 5);

  final MfMapController _map = MfMapController();
  List<List<double>> _route = const <List<double>>[];
  String _routeKey = '';
  int _routeToken = 0;
  bool _routeLoading = false;
  double? _routeDistanceM;
  double? _routeDurationS;
  double? _routeOriginLat;
  double? _routeOriginLng;
  DateTime? _routeFetchedAt;
  MfOrder? _order;
  bool _loading = true;
  String? _error;
  bool _busy = false;
  bool _started = false;
  bool _mapReady = false;
  int _pollFails = 0;
  int? _ratingChoice;
  Timer? _poll;
  Timer? _tick;
  String _fitKey = '';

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
    _map.dispose();
    super.dispose();
  }

  Color get _accent => MfColors.custom;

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
    final o = _order;
    final loc = o?.riderLocation;
    if (o == null || loc == null || !o.isActive) return null;
    if (loc.lat == 0 && loc.lng == 0) return null;
    return LatLng(loc.lat, loc.lng);
  }

  void _syncRoute(MfOrder o) {
    final rider = _riderPoint;
    if (rider == null || !o.isActive) {
      if (_routeKey.isNotEmpty) {
        _routeKey = '';
        _routeToken++;
        setState(() {
          _route = const <List<double>>[];
          _routeDistanceM = null;
          _routeDurationS = null;
          _routeLoading = false;
          _routeOriginLat = null;
          _routeOriginLng = null;
          _routeFetchedAt = null;
        });
      }
      return;
    }
    final drop = LatLng(o.drop.lat, o.drop.lng);
    final key = '${o.id}:toDrop';
    if (key != _routeKey) {
      _routeKey = key;
      _routeToken++;
      _route = const <List<double>>[];
      _routeDistanceM = null;
      _routeDurationS = null;
      _routeLoading = false;
      _routeOriginLat = null;
      _routeOriginLng = null;
      _routeFetchedAt = null;
    }
    final refresh = trackShouldRefreshRoute(
      lastLat: _routeOriginLat,
      lastLng: _routeOriginLng,
      lat: rider.latitude,
      lng: rider.longitude,
      lastAt: _routeFetchedAt,
      now: DateTime.now(),
    );
    if (refresh && !_routeLoading) _fetchRoute(key, rider, drop);
  }

  Future<void> _fetchRoute(String key, LatLng from, LatLng to) async {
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
        service: 'custom',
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
  }

  void _fitIfNeeded(MfOrder o) {
    if (!_mapReady || !mounted) return;
    final rider = _riderPoint;
    final key = '${o.id}:${rider?.latitude}:${rider?.longitude}';
    if (key == _fitKey) return;
    _fitKey = key;
    _fitCamera(o);
  }

  void _fitCamera(MfOrder o) {
    if (!_mapReady || !mounted) return;
    final drop = LatLng(o.drop.lat, o.drop.lng);
    final rider = _riderPoint;
    final pts = <LatLng>[drop];
    if (rider != null) {
      final d = trackHaversineMeters(rider.latitude, rider.longitude, drop.latitude, drop.longitude);
      if (d < 50000) pts.add(rider);
    }
    if (pts.length < 2) {
      _map.move(drop, 14);
      return;
    }
    _map.fitPoints(
      pts,
      padding: const EdgeInsets.fromLTRB(46, 46, 46, 46),
      maxZoom: 15.5,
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
      showMfToast(
        context,
        e.code == 'order_picked_up' ? state.t('customCancelPickedUp') : mfOrderErrorText(state, e),
        tone: MfToastTone.error,
      );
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
            title: state.t('customTrackTitle'),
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
            icon: Icons.edit_note_rounded,
            iconColor: accent,
            title: state.t('customOrderNotFound'),
            message: _error ?? state.t('customOrderFailed'),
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
        _billCard(context, state, o, accent),
        if (o.isCompleted && o.ratingStars == null) ...[
          const SizedBox(height: 12),
          _ratingCard(context, state, o, accent),
        ] else if (o.isCompleted && o.ratingStars != null) ...[
          const SizedBox(height: 12),
          _ratedRow(context, state, o),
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

  String _statusHint(AppState state, MfOrder o) => switch (o.status) {
        'searching' => state.t('customSearchingHint'),
        'accepted' => state.t('customAcceptedHint'),
        'arrived' => state.t('customArrivedHint'),
        'picked_up' => state.t('customPickedUpHint'),
        'delivered' => state.t('customDeliveredHint'),
        'expired' => state.t('customExpiredHint'),
        _ => '',
      };

  Widget _mapCard(BuildContext context, AppState state, MfOrder o, Color accent) {
    final rider = _riderPoint;
    final drop = LatLng(o.drop.lat, o.drop.lng);
    final line = _route.map((p) => LatLng(p[0], p[1])).toList(growable: false);
    String? eta;
    if (rider != null && o.isActive) {
      final dist = _routeDistanceM;
      final dur = _routeDurationS;
      eta = dist == null || dur == null
          ? state.t('trackRouteUpdating')
          : state
              .t('orderToCustomerEta')
              .replaceAll('{km}', kmFor(state.isBn, dist / 1000))
              .replaceAll('{min}', minFor(state.isBn, (dur / 60).round().clamp(1, 999)));
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(MfRadii.xl),
      child: SizedBox(
        height: 220,
        child: Stack(
          children: [
            Positioned.fill(
              child: MfMapView(
                initialCenter: drop,
                initialZoom: 14,
                minZoom: 9,
                maxZoom: 19,
                controller: _map,
                lines: [
                  if (line.length >= 2) MfMapLine(points: line, color: accent, width: 4),
                ],
                markers: [
                  MfMapMarker(point: drop, color: MfColors.danger, icon: Icons.location_on_rounded, size: 38),
                  if (rider != null)
                    MfMapMarker(point: rider, color: accent, icon: Icons.two_wheeler_rounded, size: 40, isRider: true),
                ],
                onReady: () {
                  _mapReady = true;
                  if (_order != null) _fitIfNeeded(_order!);
                },
              ),
            ),
            if (eta != null)
              Positioned(
                left: 8,
                top: 8,
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 230),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                  decoration: BoxDecoration(
                    color: context.mfSurface,
                    borderRadius: BorderRadius.circular(MfRadii.pill),
                    border: Border.all(color: accent.withValues(alpha: 0.35)),
                  ),
                  child: Text(
                    eta,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.labelMedium?.copyWith(fontSize: 12, color: context.mfInk),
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
            'accepted' || 'arrived' => Icons.shopping_bag_rounded,
            'searching' => Icons.radar_rounded,
            _ => Icons.info_rounded,
          };
    final hint = _statusHint(state, o);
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
      state.t('customStepBuy'),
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
                              Flexible(
                                child: Text(
                                  digitsFor(state.isBn, rider.phone),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: context.mfText.labelSmall?.copyWith(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: MfColors.success,
                                  ),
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

  Widget _billCard(BuildContext context, AppState state, MfOrder o, Color accent) {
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
                child: Text(
                  o.store.label(isBn),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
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
          const SizedBox(height: 6),
          for (final item in o.items)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _itemThumb(context, item, accent),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.name(isBn),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: context.mfText.titleSmall?.copyWith(fontSize: 13, fontWeight: FontWeight.w700),
                        ),
                        if (item.variant(isBn).isNotEmpty)
                          Text(
                            item.variant(isBn),
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfInkSoft, height: 1.3),
                          ),
                        const SizedBox(height: 2),
                        Text(
                          '${digitsFor(isBn, item.qty)} × ${moneyFor(isBn, item.unitPrice)}',
                          style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted, fontWeight: FontWeight.w600),
                        ),
                      ],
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
          _billRow(context, state.t('customEstimatedItems'), moneyFor(isBn, o.subtotal), strong: false),
          if (o.serviceCharge > 0)
            _billRow(context, state.t('customServiceCharge'), moneyFor(isBn, o.serviceCharge), strong: false),
          _billRow(context, state.t('customDeliveryCharge'), moneyFor(isBn, o.deliveryFee), strong: false),
          if (o.extraCharge > 0)
            _billRow(
              context,
              state.t('customBillExtra'),
              '+${moneyFor(isBn, o.extraCharge)}',
              strong: false,
              color: MfColors.amber,
            ),
          const SizedBox(height: 2),
          _billRow(context, state.t('cartTotal'), moneyFor(isBn, o.total), strong: true, color: accent),
          if (o.extraCharge > 0) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: MfColors.amber.withValues(alpha: context.isDark ? 0.18 : 0.12),
                borderRadius: BorderRadius.circular(MfRadii.m),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.info_outline_rounded, size: 16, color: MfColors.amber),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      state.t('customExtraNote'),
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfInkSoft, height: 1.35),
                    ),
                  ),
                ],
              ),
            ),
          ],
          const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Divider(height: 1)),
          _tripLine(
            context,
            icon: Icons.location_on_rounded,
            color: MfColors.danger,
            label: state.t('orderDeliverTo'),
            title: o.drop.name,
            sub: o.drop.label,
          ),
          if (o.note.isNotEmpty) ...[
            const SizedBox(height: 8),
            _tripLine(
              context,
              icon: Icons.sticky_note_2_rounded,
              color: MfColors.muted,
              label: state.t('noteLabel'),
              title: o.note,
              sub: '',
            ),
          ],
          if (o.distanceM > 0 || o.km > 0) ...[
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

  Widget _itemThumb(BuildContext context, MfOrderItem item, Color accent) {
    final fallback = Container(
      width: 46,
      height: 46,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: accent.withValues(alpha: context.isDark ? 0.22 : 0.1),
        borderRadius: BorderRadius.circular(MfRadii.m),
      ),
      child: Icon(Icons.shopping_bag_rounded, size: 22, color: accent),
    );
    if (item.imageUrl.isEmpty) return fallback;
    return ClipRRect(
      borderRadius: BorderRadius.circular(MfRadii.m),
      child: Image.network(
        item.imageUrl,
        width: 46,
        height: 46,
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => fallback,
      ),
    );
  }

  Widget _billRow(BuildContext context, String label, String value, {bool strong = false, Color? color}) {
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
              color: color,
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
            state.t('customRatingTitle'),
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
