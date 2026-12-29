import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/booking.dart';
import '../core/track_route.dart';
import '../core/ui.dart';
import '../widgets/booking_parts.dart';
import '../widgets/mf_map.dart';
import '../widgets/page_header.dart';
import '../widgets/route_parts.dart';

/// Live ride / parcel tracking: full map with the rider's GPS, status stepper,
/// pickup PIN, rider card with call button, cancel and post-trip rating.
///
/// Polls `GET /v1/bookings/<id>` every 3.6 s while the booking is searching or
/// on the road and stops as soon as it is completed, cancelled or expired.
class BookingTrackScreen extends StatefulWidget {
  const BookingTrackScreen({super.key, required this.bookingId, required this.kind});

  final String bookingId;
  final String kind;

  @override
  State<BookingTrackScreen> createState() => _BookingTrackScreenState();
}

class _BookingTrackScreenState extends State<BookingTrackScreen> {
  static const Duration _pollEvery = Duration(milliseconds: 3600);

  final MapController _map = MapController();
  MfBooking? _booking;
  bool _loading = true;
  String? _error;
  bool _busy = false;
  bool _started = false;
  bool _mapReady = false;
  int _pollFails = 0;
  int? _ratingChoice;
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
    for (final b in state.bookingHistory) {
      if (b.id == widget.bookingId) {
        _booking = b;
        _ratingChoice = b.ratingStars;
        _loading = false;
        break;
      }
    }
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && _booking?.isSearching == true) setState(() {});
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

  void _syncPolling(MfBooking b) {
    if (b.isActive) {
      _poll ??= Timer.periodic(_pollEvery, (_) => _load());
    } else {
      _poll?.cancel();
      _poll = null;
    }
  }

  Future<void> _load() async {
    final state = AppScope.read(context);
    try {
      final b = await state.api.getBooking(widget.bookingId);
      if (!mounted) return;
      await state.saveBooking(b);
      if (!mounted) return;
      setState(() {
        _booking = b;
        _loading = false;
        _error = null;
        _pollFails = 0;
        if (b.ratingStars != null) _ratingChoice = b.ratingStars;
      });
      _syncPolling(b);
      _syncRoute(b);
      _fitIfNeeded(b);
    } on ApiException catch (e) {
      if (!mounted) return;
      _pollFails++;
      if (_booking == null) {
        setState(() {
          _loading = false;
          _error = bookingErrorText(state, e);
        });
      } else {
        setState(() {});
      }
    }
  }

  LatLng? get _riderPoint {
    final loc = _booking?.riderLocation;
    if (loc == null || !_booking!.isActive) return null;
    if (loc.lat == 0 && loc.lng == 0) return null;
    return LatLng(loc.lat, loc.lng);
  }

  CustomerRouteStage _stageFor(MfBooking b) =>
      customerRouteStage(status: b.status, hasRiderPoint: _riderPoint != null);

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

  /// Keeps the road route in sync with the booking stage:
  ///  - accepted + rider GPS: rider -> pickup, refetched as the rider moves;
  ///  - every other stage: pickup -> drop.
  void _syncRoute(MfBooking b) {
    final rider = _riderPoint;
    final stage = _stageFor(b);
    final key = '${b.id}:${stage.name}';
    if (key != _routeKey) {
      _resetRoute();
      _routeKey = key;
    }
    final LatLng from;
    final LatLng to;
    if (stage == CustomerRouteStage.toPickup) {
      from = rider!;
      to = LatLng(b.pickup.lat, b.pickup.lng);
    } else {
      from = LatLng(b.pickup.lat, b.pickup.lng);
      to = LatLng(b.drop.lat, b.drop.lng);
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
      _fetchRoute(key, b, from, to);
    }
  }

  Future<void> _fetchRoute(String key, MfBooking b, LatLng from, LatLng to) async {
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
        kind: b.kind,
        service: b.service,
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
    _fitIfNeeded(b, force: false);
  }

  void _fitIfNeeded(MfBooking b, {bool force = false}) {
    if (!_mapReady || !mounted) return;
    final key = '${b.status}:${b.rider != null}:${_stageFor(b).name}';
    if (!force && key == _fitKey) return;
    _fitKey = key;
    _fitCamera(b);
  }

  void _fitCamera(MfBooking b) {
    if (!_mapReady || !mounted) return;
    final rider = _riderPoint;
    final pickup = LatLng(b.pickup.lat, b.pickup.lng);
    final drop = LatLng(b.drop.lat, b.drop.lng);
    final pts = <LatLng>[];
    if (_stageFor(b) == CustomerRouteStage.toPickup && rider != null) {
      // Rider is heading to the customer: frame rider + pickup.
      pts.addAll([pickup, rider]);
    } else {
      pts.addAll([pickup, drop]);
      if (rider != null) {
        final d = trackHaversineMeters(rider.latitude, rider.longitude, pickup.latitude, pickup.longitude);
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
    final ok = await showMfCancelBookingConfirm(context, accent: _accent(widget.kind));
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      final b = await state.api.cancelBooking(widget.bookingId);
      if (!mounted) return;
      await state.saveBooking(b);
      if (!mounted) return;
      setState(() {
        _booking = b;
        _busy = false;
      });
      _syncPolling(b);
      showMfToast(context, state.t('bookingCancelledToast'), tone: MfToastTone.info);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      showMfToast(context, bookingErrorText(state, e), tone: MfToastTone.error);
      _load();
    }
  }

  Future<void> _rate(int stars) async {
    if (_busy) return;
    final state = AppScope.read(context);
    setState(() => _busy = true);
    try {
      final b = await state.api.rateBooking(widget.bookingId, stars);
      if (!mounted) return;
      await state.saveBooking(b);
      if (!mounted) return;
      setState(() {
        _booking = b;
        _ratingChoice = stars;
        _busy = false;
      });
      showMfToast(context, state.t('bookingRated'), tone: MfToastTone.success);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      showMfToast(context, bookingErrorText(state, e), tone: MfToastTone.error);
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

  static Color _accent(String kind) => kind == 'parcel' ? MfColors.parcel : MfColors.ride;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final b = _booking;
    final accent = _accent(widget.kind);
    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t(widget.kind == 'parcel' ? 'trackParcelTitle' : 'trackRideTitle'),
            subtitle: digitsFor(state.isBn, widget.bookingId),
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
            child: _loading && b == null
                ? Center(child: CircularProgressIndicator(color: accent))
                : b == null
                    ? _errorView(state, accent)
                    : _content(context, state, b, accent),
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
            icon: Icons.wifi_off_rounded,
            iconColor: accent,
            title: state.t('bookingNotFound'),
            message: _error ?? state.t('bookingFailed'),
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

  Widget _content(BuildContext context, AppState state, MfBooking b, Color accent) {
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
        _mapCard(context, state, b, accent),
        const SizedBox(height: 12),
        _statusCard(context, state, b, accent),
        if (b.isActive && b.isSearching) ...[
          const SizedBox(height: 10),
          _searchProgress(context, state, b, accent),
        ],
        if (b.isActive) ...[
          const SizedBox(height: 12),
          _stepper(context, state, b, accent),
        ],
        if (b.needsPickupOtp && b.pickupOtp.isNotEmpty) ...[
          const SizedBox(height: 12),
          _otpCard(context, state, b, accent),
        ],
        if (b.rider != null) ...[
          const SizedBox(height: 12),
          _riderCard(context, state, b, accent),
        ],
        if (b.isCompleted && b.ratingStars == null) ...[
          const SizedBox(height: 12),
          _ratingCard(context, state, b, accent),
        ] else if (b.isCompleted && b.ratingStars != null) ...[
          const SizedBox(height: 12),
          _ratedRow(context, state, b),
        ],
        const SizedBox(height: 12),
        _tripCard(context, state, b, accent),
        if (b.canCancel) ...[
          const SizedBox(height: 16),
          MfButton(
            label: state.t('cancelBooking'),
            icon: Icons.close_rounded,
            color: MfColors.danger,
            loading: _busy,
            onPressed: _busy ? null : _cancel,
          ),
        ],
      ],
    );
  }

  /// Live ETA / distance text for the map chip and rider card, or null when
  /// no route estimate is available for the current stage.
  String? _routeEtaText(AppState state, MfBooking b, Color accent) {
    if (!b.isActive) return null;
    final stage = _stageFor(b);
    final isBn = state.isBn;
    if (stage == CustomerRouteStage.toPickup) {
      final dist = _routeDistanceM;
      final dur = _routeDurationS;
      if (dist == null || dur == null) return state.t('trackRouteUpdating');
      return state
          .t('riderEtaToPickup')
          .replaceAll('{km}', kmFor(isBn, dist / 1000))
          .replaceAll('{min}', minFor(isBn, (dur / 60).round().clamp(1, 999)));
    }
    if (b.status == 'arrived' || b.status == 'in_progress') {
      final dist = _routeDistanceM ?? b.distanceM.toDouble();
      final dur = _routeDurationS ?? b.durationS.toDouble();
      return state
          .t('trackTripRouteEta')
          .replaceAll('{km}', kmFor(isBn, dist / 1000))
          .replaceAll('{min}', minFor(isBn, (dur / 60).round().clamp(1, 999)));
    }
    return null;
  }

  Widget _mapCard(BuildContext context, AppState state, MfBooking b, Color accent) {
    final rider = _riderPoint;
    final pickup = LatLng(b.pickup.lat, b.pickup.lng);
    final drop = LatLng(b.drop.lat, b.drop.lng);
    final line = _route.map((p) => LatLng(p[0], p[1])).toList(growable: false);
    final eta = _routeEtaText(state, b, accent);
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
                  initialCenter: pickup,
                  initialZoom: 14,
                  minZoom: 9,
                  maxZoom: 19,
                  backgroundColor: context.mfSurface2,
                  interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
                  onMapReady: () {
                    _mapReady = true;
                    if (_booking != null) _fitIfNeeded(_booking!, force: true);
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
                        point: pickup,
                        width: 36,
                        height: 36,
                        child: MfMapPin(color: accent, icon: Icons.my_location_rounded),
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
                          child: MfMapPin(
                            color: MfColors.brand,
                            icon: bookingServiceIcon(b.kind, b.service),
                            size: 40,
                          ),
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
                          _stageFor(b) == CustomerRouteStage.toPickup ? Icons.near_me_rounded : Icons.route_rounded,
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
                  onPressed: () => _fitCamera(b),
                ),
              ),
            ),
            const Positioned(left: 8, bottom: 8, child: MfOsmCredit()),
          ],
        ),
      ),
    );
  }

  Widget _statusCard(BuildContext context, AppState state, MfBooking b, Color accent) {
    final color = b.isCompleted
        ? MfColors.success
        : (b.isActive ? accent : (b.status == 'expired' ? MfColors.parcel : MfColors.danger));
    final icon = b.isCompleted
        ? Icons.check_circle_rounded
        : b.status == 'in_progress'
            ? Icons.local_shipping_rounded
            : b.status == 'accepted' || b.status == 'arrived'
                ? Icons.directions_run_rounded
                : b.isSearching
                    ? Icons.radar_rounded
                    : Icons.info_rounded;
    String hint;
    switch (b.status) {
      case 'searching':
        hint = state.t('searchingHint');
        break;
      case 'accepted':
        hint = state.t('bookingRiderArriving');
        break;
      case 'arrived':
        hint = state.t(b.isParcel ? 'parcelOtpHint' : 'pickupOtpHint');
        break;
      case 'in_progress':
        hint = b.isParcel ? state.t('parcelOtpHint') : state.t('farePaidCash');
        break;
      case 'completed':
        hint = state.t('farePaidCash');
        break;
      case 'expired':
        hint = state.t('searchingExpiredMsg');
        break;
      default:
        hint = '';
    }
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
                  mfBookingStatusText(state, b),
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

  Widget _searchProgress(BuildContext context, AppState state, MfBooking b, Color accent) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final remainingMs = b.expiresAt <= 0 ? 0 : (b.expiresAt - now).clamp(0, 120000);
    final secs = (remainingMs / 1000).ceil();
    final text = '${(secs ~/ 60).toString().padLeft(2, '0')}:${(secs % 60).toString().padLeft(2, '0')}';
    final frac = b.expiresAt <= 0 ? null : (remainingMs / 120000).clamp(0.0, 1.0);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(MfRadii.pill),
          child: LinearProgressIndicator(
            value: frac,
            minHeight: 6,
            color: accent,
            backgroundColor: accent.withValues(alpha: 0.16),
          ),
        ),
        const SizedBox(height: 6),
        Row(
          children: [
            Expanded(
              child: Text(
                state.t('searchingExpiresIn'),
                style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft),
              ),
            ),
            Text(
              digitsFor(state.isBn, text),
              style: context.mfText.titleSmall?.copyWith(fontSize: 13, fontWeight: FontWeight.w700, color: accent),
            ),
          ],
        ),
      ],
    );
  }

  Widget _stepper(BuildContext context, AppState state, MfBooking b, Color accent) {
    int done;
    int active;
    switch (b.status) {
      case 'searching':
        done = 0;
        active = 0;
        break;
      case 'accepted':
        done = 1;
        active = 1;
        break;
      case 'arrived':
        done = 2;
        active = 2;
        break;
      case 'in_progress':
        done = 3;
        active = -1;
        break;
      default:
        done = 4;
        active = -1;
    }
    final labels = [state.t('stepRequested'), state.t('stepAccepted'), state.t('stepStarted'), state.t('stepDone')];
    return Container(
      padding: const EdgeInsets.fromLTRB(8, 12, 8, 10),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var i = 0; i < 4; i++)
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 26,
                    height: 26,
                    decoration: BoxDecoration(
                      color: i < done || i == active ? accent : accent.withValues(alpha: 0.14),
                      shape: BoxShape.circle,
                    ),
                    child: i < done
                        ? const Icon(Icons.check_rounded, color: Colors.white, size: 16)
                        : Center(
                            child: Container(
                              width: 8,
                              height: 8,
                              decoration: BoxDecoration(
                                color: i == active ? Colors.white : accent.withValues(alpha: 0.55),
                                shape: BoxShape.circle,
                              ),
                            ),
                          ),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    labels[i],
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: context.mfText.labelSmall?.copyWith(
                      fontSize: 10.5,
                      fontWeight: i <= active || i < done ? FontWeight.w700 : FontWeight.w500,
                      color: i <= active || i < done ? context.mfInk : context.mfMuted,
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _otpCard(BuildContext context, AppState state, MfBooking b, Color accent) {
    final digits = digitsFor(state.isBn, b.pickupOtp).split('');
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
                  state.t('pickupOtpLabel'),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 3),
          Text(
            state.t(b.isParcel ? 'parcelOtpHint' : 'pickupOtpHint'),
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

  Widget _riderCard(BuildContext context, AppState state, MfBooking b, Color accent) {
    final rider = b.rider!;
    final name = rider.name.trim().isEmpty ? state.t('riderFallbackName') : rider.name.trim();
    final vehicle = [rider.vehicleModel.trim(), rider.vehicleReg.trim()].where((s) => s.isNotEmpty).join(' · ');
    final loc = b.riderLocation;
    final locNote = loc == null
        ? (b.isActive ? state.t('riderLocationWaiting') : '')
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
                            '${bookingServiceLabel(state, rider.vehicleType.isEmpty ? b.service : rider.vehicleType)}'
                            '${vehicle.isEmpty ? '' : ' · $vehicle'}',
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
          if (b.isActive) ...[
            Builder(builder: (context) {
              final eta = _routeEtaText(state, b, accent);
              if (eta == null) return const SizedBox.shrink();
              return Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: context.isDark ? 0.2 : 0.08),
                    borderRadius: BorderRadius.circular(MfRadii.m),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        _stageFor(b) == CustomerRouteStage.toPickup ? Icons.near_me_rounded : Icons.route_rounded,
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
              );
            }),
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

  Widget _ratingCard(BuildContext context, AppState state, MfBooking b, Color accent) {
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
            state.t('bookingRateTitle'),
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

  Widget _ratedRow(BuildContext context, AppState state, MfBooking b) {
    final stars = b.ratingStars ?? 0;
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

  Widget _tripCard(BuildContext context, AppState state, MfBooking b, Color accent) {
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
              Expanded(
                child: Text(
                  bookingServiceLabel(state, b.service),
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
          const SizedBox(height: 10),
          _tripLine(context, icon: Icons.my_location_rounded, color: accent, label: state.t('pickupAt'), title: b.pickup.name, sub: b.pickup.label),
          const SizedBox(height: 8),
          _tripLine(context, icon: Icons.location_on_rounded, color: MfColors.danger, label: state.t('dropAt'), title: b.drop.name, sub: b.drop.label),
          if (b.note.isNotEmpty) ...[
            const SizedBox(height: 8),
            _tripLine(context, icon: Icons.sticky_note_2_rounded, color: MfColors.muted, label: state.t('noteLabel'), title: b.note, sub: ''),
          ],
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 10),
            child: Divider(height: 1),
          ),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      state.t('distanceLabel'),
                      style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${kmFor(isBn, b.km)} · ${minFor(isBn, (b.durationS / 60).round())}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    b.isCompleted ? state.t('farePaidCash') : state.t('estFare'),
                    style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    moneyFor(isBn, b.fare),
                    style: context.mfText.titleLarge?.copyWith(fontSize: 18, fontWeight: FontWeight.w800, color: accent),
                  ),
                ],
              ),
            ],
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
