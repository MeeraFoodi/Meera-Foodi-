import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/location_tracker.dart';
import '../core/models.dart';
import '../core/navigation.dart';
import '../core/offer_alert.dart';
import '../core/state.dart';
import '../core/ui.dart';
import '../widgets/header.dart';
import '../widgets/map_parts.dart';
import '../core/theme.dart';

/// Home tab: live map, online / offline switch, incoming trip requests and the
/// active trip workflow (accept → arrive → PIN start → complete / give up).
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.onPaused, required this.onResumed});

  final void Function(DateTime at) onPaused;
  final void Function(DateTime at) onResumed;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  final MapController _map = MapController();
  bool _started = false;
  bool _mapReady = false;
  Timer? _tick;
  Timer? _pollTimer;
  bool _polling = false;
  int _pollFails = 0;
  bool _actionBusy = false;
  bool _onlineBusy = false;
  bool _awaitingBgPermission = false;

  String _routeKey = '';
  int _routeToken = 0;
  List<List<double>> _route = const <List<double>>[];
  double? _routeDistanceM;
  double? _routeDurationS;
  List<RiderRouteStep> _routeSteps = const <RiderRouteStep>[];
  bool _routeLoading = false;
  double? _routeOriginLat;
  double? _routeOriginLng;
  DateTime? _routeFetchedAt;
  bool _routeFollowsFix = false;
  String _fitKey = '';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final state = AppScope.read(context);
      if (state.requests.isNotEmpty) setState(() {});
      _syncOfferAlert();
      if (state.active != null || state.requests.isNotEmpty) _syncRouteAndCamera(state);
    });
    _boot();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(OfferAlert.stop());
    _tick?.cancel();
    _pollTimer?.cancel();
    _map.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused || s == AppLifecycleState.inactive || s == AppLifecycleState.hidden) {
      unawaited(OfferAlert.stop());
      widget.onPaused(DateTime.now());
    } else if (s == AppLifecycleState.resumed) {
      widget.onResumed(DateTime.now());
      final state = AppScope.read(context);
      unawaited(state.recheckLocationPermissions().then((_) {
        if (!mounted) return;
        if (_awaitingBgPermission) {
          _awaitingBgPermission = false;
          if (state.tracker.backgroundGranted) {
            showMfToast(context, state.t('bgLocationEnabled'), tone: MfToastTone.success);
          }
        }
        setState(() {});
        _syncOfferAlert();
        _syncRouteAndCamera(state);
        if (state.online || state.active != null) unawaited(_maybePromptBackgroundLocation());
      }));
    }
  }

  /// First time the rider goes online without "Allow all the time" location,
  /// explain why background tracking needs it and open the permission step.
  /// The foreground-service notification still tracks while the app process is
  /// alive if they choose "Later"; the Home strip keeps a quick action.
  Future<void> _maybePromptBackgroundLocation() async {
    if (!mounted) return;
    final state = AppScope.read(context);
    if (!state.tracker.backgroundSupported) return;
    if (!state.online && state.active == null) return;
    if (state.bgLocPromptSeen) return;
    final granted = await state.refreshBackgroundPermission();
    if (!mounted || granted || state.bgLocPromptSeen) return;
    if (!state.online && state.active == null) return;
    await state.markBgLocPromptSeen();
    if (!mounted) return;
    final allow = await showMfConfirm(
      context: context,
      title: state.t('bgLocationTitle'),
      message: state.t('bgLocationText'),
      confirmLabel: state.t('bgLocationAllow'),
      cancelLabel: state.t('bgLocationLater'),
    );
    if (allow == true) await _requestBackgroundLocation();
  }

  Future<void> _requestBackgroundLocation() async {
    if (!mounted) return;
    final state = AppScope.read(context);
    setState(() => _awaitingBgPermission = true);
    final result = await state.requestBackgroundLocation();
    if (!mounted) return;
    if (result == 'granted' && state.tracker.backgroundGranted) {
      _awaitingBgPermission = false;
      showMfToast(context, state.t('bgLocationEnabled'), tone: MfToastTone.success);
    } else if (result != 'settings' && result != 'requested') {
      _awaitingBgPermission = false;
    }
    setState(() {});
  }

  /// Keeps the incoming-request ringtone/vibration in sync with the live offer
  /// (loops while the 120 s countdown runs, stops on accept/decline/expiry or
  /// when the app leaves the foreground).
  void _syncOfferAlert() {
    if (!mounted) return;
    final state = AppScope.read(context);
    final offer = state.active == null && state.requests.isNotEmpty ? state.requests.first : null;
    final live = OfferAlert.isLiveOffer(
      offerId: offer?.id,
      expiresAt: offer?.expiresAt ?? 0,
      nowMs: DateTime.now().millisecondsSinceEpoch,
    );
    unawaited(OfferAlert.sync(offerId: live ? offer!.id : null));
  }

  Future<void> _boot() async {
    final state = AppScope.read(context);
    try {
      await state.refreshMe(silent: true);
    } on RiderApiException {
      // Offline start: keep the cached profile and let the poller retry.
    }
    if (!mounted) return;
    await _poll();
    _schedulePoll();
  }

  void _schedulePoll() {
    _pollTimer?.cancel();
    if (!mounted) return;
    final state = AppScope.read(context);
    final live = state.online || state.active != null;
    final ms = live ? state.pollMs.clamp(2500, 15000) : 10000;
    _pollTimer = Timer(Duration(milliseconds: ms), () async {
      await _poll();
      _schedulePoll();
    });
  }

  Future<void> _poll() async {
    if (_polling || !mounted) return;
    final state = AppScope.read(context);
    if (!state.hasSession) return;
    _polling = true;
    try {
      final ok = await state.pollRequests();
      if (!mounted) return;
      if (ok) {
        _pollFails = 0;
        _syncOfferAlert();
        _syncRouteAndCamera(state);
        setState(() {});
        if (state.online || state.active != null) unawaited(_maybePromptBackgroundLocation());
      }
    } on RiderApiException {
      if (mounted) setState(() => _pollFails++);
    } finally {
      _polling = false;
    }
  }

  MfRideBooking? get _offer {
    final reqs = AppScope.read(context).requests;
    return reqs.isEmpty ? null : reqs.first;
  }

  LatLng? _riderLatLng(LocationTracker t) => t.hasFix ? LatLng(t.lat!, t.lng!) : null;

  RiderRouteStage _stage(RiderState state) => riderRouteStage(
        hasActive: state.active != null,
        status: state.active?.status,
        hasOffer: state.active == null && _offer != null,
        isCustom: state.active?.isCustom ?? false,
      );

  void _resetRoute() {
    _routeKey = '';
    _routeToken++;
    _route = const <List<double>>[];
    _routeDistanceM = null;
    _routeDurationS = null;
    _routeSteps = const <RiderRouteStep>[];
    _routeLoading = false;
    _routeOriginLat = null;
    _routeOriginLng = null;
    _routeFetchedAt = null;
    _routeFollowsFix = false;
  }

  /// Keeps the road route and camera in sync with the trip stage:
  ///  - offer: pickup -> drop preview
  ///  - accepted: rider's live GPS -> pickup (refetched as the rider moves)
  ///  - arrived / in_progress: pickup -> drop
  void _syncRouteAndCamera(RiderState state) {
    final active = state.active;
    final offer = active == null ? _offer : null;
    final b = active ?? offer;
    if (b == null) {
      if (_fitKey.isNotEmpty || _routeKey.isNotEmpty) {
        _fitKey = '';
        _resetRoute();
      }
      return;
    }
    final fix = _riderLatLng(state.tracker);
    final stage = _stage(state);
    final key = '${b.id}:${stage.name}';
    final now = DateTime.now();

    if (key != _routeKey) {
      _resetRoute();
      _routeKey = key;
    }

    late LatLng from;
    late LatLng to;
    var refresh = false;
    switch (stage) {
      case RiderRouteStage.offer:
        from = LatLng(b.pickup.lat, b.pickup.lng);
        to = LatLng(b.drop.lat, b.drop.lng);
        refresh = _routeFetchedAt == null;
        break;
      case RiderRouteStage.toPickup:
        if (fix != null) {
          // Rider -> pickup with live movement refresh.
          from = fix;
          to = LatLng(b.pickup.lat, b.pickup.lng);
          final moved = haversineMeters(
                _routeOriginLat ?? fix.latitude,
                _routeOriginLng ?? fix.longitude,
                fix.latitude,
                fix.longitude,
              ) >=
              60;
          refresh = !_routeFollowsFix ||
              shouldRefreshRoute(
                lastLat: _routeOriginLat,
                lastLng: _routeOriginLng,
                lat: fix.latitude,
                lng: fix.longitude,
                lastAt: _routeFetchedAt,
                now: now,
                minMoveM: 60,
              ) ||
              moved;
        } else {
          // No GPS fix yet: still show the pickup -> drop trip road route and
          // both pins so the rider always sees where the job goes.
          from = LatLng(b.pickup.lat, b.pickup.lng);
          to = LatLng(b.drop.lat, b.drop.lng);
          refresh = _routeFetchedAt == null;
        }
        break;
      case RiderRouteStage.trip:
        from = LatLng(b.pickup.lat, b.pickup.lng);
        to = LatLng(b.drop.lat, b.drop.lng);
        refresh = _routeFetchedAt == null;
        break;
    }
    if (refresh && !_routeLoading) {
      _fetchRoute(key, stage, from, to, b, followsFix: stage == RiderRouteStage.toPickup && fix != null);
    }

    // Camera fits the points that matter for the current stage. The pickup
    // stage frames once before the first fix (pickup + drop) and refits when
    // the rider's own fix arrives (rider + pickup + drop).
    final fitKey = stage == RiderRouteStage.toPickup
        ? '$key:${fix != null ? 'fix' : 'nofix'}'
        : key;
    if (fitKey != _fitKey) {
      _fitKey = fitKey;
      _fit(b, fix, stage);
    }
  }

  Future<void> _fetchRoute(
    String key,
    RiderRouteStage stage,
    LatLng from,
    LatLng to,
    MfRideBooking b, {
    bool followsFix = false,
  }) async {
    final state = AppScope.read(context);
    final token = ++_routeToken;
    final startedAt = DateTime.now();
    setState(() => _routeLoading = true);
    try {
      final r = await state.api.route(
        fromLat: from.latitude,
        fromLng: from.longitude,
        toLat: to.latitude,
        toLng: to.longitude,
      );
      if (!mounted || _routeKey != key || _routeToken != token) return;
      final line = r.geometry.length >= 2
          ? r.geometry
          : [
              [from.latitude, from.longitude],
              [to.latitude, to.longitude],
            ];
      setState(() {
        _route = line;
        _routeDistanceM = r.distanceM;
        _routeDurationS = r.durationS;
        _routeSteps = r.steps;
        _routeLoading = false;
        _routeOriginLat = from.latitude;
        _routeOriginLng = from.longitude;
        _routeFetchedAt = startedAt;
        _routeFollowsFix = followsFix;
      });
    } catch (_) {
      if (!mounted || _routeKey != key || _routeToken != token) return;
      // Offline / provider failure: still draw a straight guide line and show
      // a conservative straight-line distance + ETA instead of nothing.
      final fb = fallbackRouteEstimate(
        straightM: haversineMeters(from.latitude, from.longitude, to.latitude, to.longitude),
        kind: b.kind,
        service: b.service,
      );
      setState(() {
        _route = [
          [from.latitude, from.longitude],
          [to.latitude, to.longitude],
        ];
        _routeDistanceM = fb.distanceM;
        _routeDurationS = fb.durationS;
        _routeSteps = const <RiderRouteStep>[];
        _routeLoading = false;
        _routeOriginLat = from.latitude;
        _routeOriginLng = from.longitude;
        _routeFetchedAt = startedAt;
        _routeFollowsFix = followsFix;
      });
    }
  }

  void _fit(MfRideBooking b, LatLng? fix, RiderRouteStage stage) {
    if (!_mapReady || !mounted) return;
    final pickup = LatLng(b.pickup.lat, b.pickup.lng);
    final drop = LatLng(b.drop.lat, b.drop.lng);
    final pts = <LatLng>[];
    if (b.isCustom) {
      // Custom orders have no fixed shop: only the delivery address and the
      // rider's live fix matter (pickup mirrors drop on the server).
      pts.add(drop);
      if (fix != null) pts.add(fix);
    } else if (stage == RiderRouteStage.toPickup) {
      // Keep pickup, drop and the rider's fix all visible so the rider can see
      // the whole job and where they are heading.
      pts.add(pickup);
      pts.add(drop);
      if (fix != null) pts.add(fix);
    } else {
      pts.add(pickup);
      pts.add(drop);
      if (fix != null && stage != RiderRouteStage.offer) {
        // Include the rider fix on the trip view only when near the trip.
        final d = haversineMeters(fix.latitude, fix.longitude, pickup.latitude, pickup.longitude);
        if (d < 40000) pts.add(fix);
      }
    }
    try {
      _map.fitCamera(
        CameraFit.bounds(
          bounds: LatLngBounds.fromPoints(pts),
          padding: const EdgeInsets.fromLTRB(46, 60, 46, 150),
          maxZoom: 15.5,
        ),
      );
    } catch (_) {
      // Map not laid out yet.
    }
  }

  void _recenter() {
    final state = AppScope.read(context);
    final b = state.active ?? _offer;
    if (b == null) {
      final fix = _riderLatLng(state.tracker);
      if (fix != null && _mapReady) _map.move(fix, 15);
      return;
    }
    _fit(b, _riderLatLng(state.tracker), _stage(state));
  }

  Future<void> _toggleOnline() async {
    if (_onlineBusy) return;
    final state = AppScope.read(context);
    final next = !state.online;
    setState(() => _onlineBusy = true);
    try {
      await state.setOnline(next);
      if (!mounted) return;
      setState(() => _onlineBusy = false);
      if (next && !state.online) {
        // Location could not be started (permission / GPS) — explain via strip.
        return;
      }
      showMfToast(
        context,
        '${state.t(next ? 'online' : 'offline')} — ${state.t(next ? 'onlineHint' : 'offlineHint')}',
        tone: MfToastTone.info,
      );
      _poll();
      if (next && state.online) unawaited(_maybePromptBackgroundLocation());
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() => _onlineBusy = false);
      showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
    }
  }

  Future<void> _accept(MfRideBooking offer) async {
    if (_actionBusy) return;
    final state = AppScope.read(context);
    setState(() => _actionBusy = true);
    try {
      await state.accept(offer.id);
      if (!mounted) return;
      _syncOfferAlert();
      setState(() => _actionBusy = false);
      _syncRouteAndCamera(state);
      showMfToast(context, state.t('statusAccepted'), tone: MfToastTone.success);
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() => _actionBusy = false);
      if (e.code == 'not_available') {
        state.pollRequests().catchError((_) => false);
        showMfToast(context, state.t('acceptFailed'), tone: MfToastTone.warning);
      } else {
        showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
      }
    }
  }

  Future<void> _decline(MfRideBooking offer) async {
    if (_actionBusy) return;
    final state = AppScope.read(context);
    setState(() => _actionBusy = true);
    try {
      await state.decline(offer.id);
    } on RiderApiException catch (_) {
      // Even if the server call failed the next poll refreshes the list.
    }
    if (mounted) {
      _syncOfferAlert();
      setState(() => _actionBusy = false);
    }
  }

  Future<void> _arrive() async {
    if (_actionBusy) return;
    final state = AppScope.read(context);
    setState(() => _actionBusy = true);
    try {
      final b = await state.arrive();
      if (!mounted) return;
      setState(() => _actionBusy = false);
      _syncRouteAndCamera(state);
      showMfToast(
        context,
        state.t(b.isCustom ? 'arrivedAtShopToast' : (b.isOrder ? 'arrivedAtStoreToast' : 'arrivedAtPickupToast')),
        tone: MfToastTone.success,
      );
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() => _actionBusy = false);
      showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
      _poll();
    }
  }

  Future<void> _pickupOrder() async {
    if (_actionBusy) return;
    final state = AppScope.read(context);
    setState(() => _actionBusy = true);
    try {
      final b = await state.pickupOrder();
      if (!mounted) return;
      setState(() => _actionBusy = false);
      _syncRouteAndCamera(state);
      showMfToast(
        context,
        state.t(b.isCustom ? 'customPickedUpToast' : 'pickedUpToast'),
        tone: MfToastTone.success,
      );
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() => _actionBusy = false);
      showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
      _poll();
    }
  }

  /// Custom order: opens the extra-charge sheet (real shop price higher than
  /// the customer's quoted price) and toasts the recalculated cash total.
  Future<void> _addExtraPrice(RiderState state, MfRideBooking booking) async {
    if (_actionBusy) return;
    final previous = booking.extraCharge;
    final updated = await showMfSheet<MfRideBooking>(
      context: context,
      builder: (_) => _ExtraChargeSheet(booking: booking),
    );
    if (updated == null || !mounted) return;
    final text = updated.extraCharge == 0 && previous > 0
        ? state.t('customExtraReset', args: {'amount': moneyFor(state.isBn, updated.total)})
        : state.t('customExtraSaved', args: {'amount': moneyFor(state.isBn, updated.total)});
    showMfToast(context, text, tone: MfToastTone.success);
  }

  Future<void> _startWithOtp() async {
    final state = AppScope.read(context);
    final booking = state.active;
    if (booking == null) return;
    final done = await showMfSheet<MfRideBooking>(
      context: context,
      builder: (_) => _OtpSheet(booking: booking),
    );
    if (done != null && mounted) {
      _syncRouteAndCamera(state);
      showMfToast(context, state.t('tripStartedToast'), tone: MfToastTone.success);
    }
  }

  /// Order handoff: ask the customer for the 4-digit delivery PIN, verify it
  /// on the Worker, then show the delivery + ledger earning sheet.
  Future<void> _completeDelivery(RiderState state, MfRideBooking booking) async {
    if (_actionBusy) return;
    final done = await showMfSheet<MfRideBooking>(
      context: context,
      builder: (_) => _OtpSheet(booking: booking, forDelivery: true),
    );
    if (done == null || !mounted) return;
    setState(() => _actionBusy = false);
    _fitKey = '';
    _resetRoute();
    _syncRouteAndCamera(state);
    final earning = done.earning ?? done.riderEarning;
    await showMfSheet<void>(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfSheetHeader(title: state.t('orderDeliveredTitle'), onClose: () => Navigator.of(sheetCtx).pop()),
            const SizedBox(height: 6),
            MfEmptyState(
              icon: Icons.verified_rounded,
              iconColor: MfColors.success,
              title: '${moneyFor(state.isBn, earning)} · ${bookingTitle(state, done)}',
              message: state.t('orderDeliveredEarning', args: {'amount': moneyFor(state.isBn, earning)}),
              compact: true,
            ),
            const SizedBox(height: 8),
            MfButton(
              label: state.t('tripCompletedOk'),
              color: MfColors.success,
              onPressed: () => Navigator.of(sheetCtx).pop(),
            ),
          ],
        ),
      ),
    );
    if (mounted) _poll();
  }

  Future<void> _complete() async {
    if (_actionBusy) return;
    final state = AppScope.read(context);
    final booking = state.active;
    if (booking == null) return;
    if (booking.isOrder) {
      await _completeDelivery(state, booking);
      return;
    }
    final confirmed = await showMfSheet<bool>(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfSheetHeader(title: state.t('completeTripTitle'), onClose: () => Navigator.of(sheetCtx).pop(false)),
            const SizedBox(height: 4),
            Text(state.t('completeTripMsg'), style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.45)),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: MfColors.success.withValues(alpha: context.isDark ? 0.2 : 0.09),
                borderRadius: BorderRadius.circular(MfRadii.m),
              ),
              child: Row(
                children: [
                  const Icon(Icons.payments_rounded, size: 20, color: MfColors.success),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      state.t('cashCollect', args: {'amount': moneyFor(state.isBn, booking.fare)}),
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w700, height: 1.35),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            MfButton(
              label: state.t('keepTrip'),
              variant: MfButtonVariant.soft,
              onPressed: () => Navigator.of(sheetCtx).pop(false),
            ),
            const SizedBox(height: 8),
            MfButton(
              label: state.t('completeTripConfirm'),
              icon: Icons.flag_rounded,
              color: MfColors.success,
              onPressed: () => Navigator.of(sheetCtx).pop(true),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _actionBusy = true);
    try {
      final done = await state.completeTrip();
      if (!mounted) return;
      setState(() => _actionBusy = false);
      _fitKey = '';
      _resetRoute();
      _syncRouteAndCamera(state);
      final earning = done.earning ?? done.riderEarning;
      await showMfSheet<void>(
        context: context,
        builder: (sheetCtx) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MfSheetHeader(title: state.t('tripCompletedTitle'), onClose: () => Navigator.of(sheetCtx).pop()),
              const SizedBox(height: 6),
              MfEmptyState(
                icon: Icons.verified_rounded,
                iconColor: MfColors.success,
                title: '${moneyFor(state.isBn, earning)} · ${serviceLabel(state, done.service)}',
                message: state.t('tripCompletedEarning', args: {'amount': moneyFor(state.isBn, earning)}),
                compact: true,
              ),
              const SizedBox(height: 8),
              MfButton(
                label: state.t('tripCompletedOk'),
                color: MfColors.success,
                onPressed: () => Navigator.of(sheetCtx).pop(),
              ),
            ],
          ),
        ),
      );
      if (mounted) _poll();
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() => _actionBusy = false);
      showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
      _poll();
    }
  }

  Future<void> _cancelTrip() async {
    if (_actionBusy) return;
    final state = AppScope.read(context);
    final isOrder = state.active?.isOrder ?? false;
    final ok = await showMfSheet<bool>(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfSheetHeader(title: state.t(isOrder ? 'giveUpOrderTitle' : 'cancelTripTitle'), onClose: () => Navigator.of(sheetCtx).pop(false)),
            const SizedBox(height: 4),
            Text(state.t(isOrder ? 'giveUpOrderMsg' : 'cancelTripMsg'), style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.45)),
            const SizedBox(height: 16),
            MfButton(label: state.t('keepTrip'), variant: MfButtonVariant.soft, onPressed: () => Navigator.of(sheetCtx).pop(false)),
            const SizedBox(height: 8),
            MfButton(
              label: state.t('cancelTripConfirm'),
              icon: Icons.close_rounded,
              color: MfColors.danger,
              onPressed: () => Navigator.of(sheetCtx).pop(true),
            ),
          ],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _actionBusy = true);
    try {
      await state.cancelTrip();
      if (!mounted) return;
      setState(() => _actionBusy = false);
      _fitKey = '';
      _resetRoute();
      _syncRouteAndCamera(state);
      showMfToast(context, state.t(isOrder ? 'orderGivenUpToast' : 'cancelTripToast'), tone: MfToastTone.info);
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() => _actionBusy = false);
      showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
      _poll();
    }
  }

  Future<void> _callCustomer(String phone) async {
    final uri = telUriFor(phone);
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
    if (!ok && mounted) {
      showMfToast(context, AppScope.read(context).t('openFailed'), tone: MfToastTone.error);
    }
  }

  /// Opens the phone's map app in driving-navigation mode to [lat], [lng].
  /// Tries the Android Google Maps navigation intent first, then the universal
  /// Google Maps directions link and finally a `geo:` URI.
  Future<void> _navigateTo(double lat, double lng) async {
    final targets = navigationTargetsFor(lat, lng);
    if (targets.isEmpty) return;
    for (final uri in targets) {
      try {
        final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
        if (ok) return;
      } catch (_) {
        // Try the next target.
      }
      try {
        final ok = await launchUrl(uri);
        if (ok) return;
      } catch (_) {
        // Try the next target.
      }
    }
    if (mounted) {
      showMfToast(context, AppScope.read(context).t('openFailed'), tone: MfToastTone.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final active = state.active;
    final offer = active == null ? _offer : null;
    final profile = state.profile;
    final name = profile?.fullName.trim() ?? '';
    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('appName'),
            subtitle: name.isEmpty ? state.t('tagline') : '$name · ${state.t('approvedRider')}',
            accent: RiderColors.primary,
            showBack: false,
            bottomPadding: 14,
            trailing: _OnlineButton(
              online: state.online,
              busy: _onlineBusy || state.busy,
              label: state.t(state.online ? 'online' : 'offline'),
              onTap: _toggleOnline,
            ),
          ),
          _LocationStrip(
            state: state,
            onRetry: () => _retryLocation(state),
            onAllowBackground: _requestBackgroundLocation,
          ),
          Expanded(
            child: Stack(
              children: [
                Positioned.fill(child: _mapView(context, state, active, offer)),
                Positioned(
                  right: 10,
                  top: 10,
                  child: Material(
                    color: context.mfSurface,
                    shape: const CircleBorder(),
                    elevation: 2,
                    child: IconButton(
                      tooltip: state.t('navHome'),
                      onPressed: _recenter,
                      icon: const Icon(Icons.center_focus_strong_rounded, color: RiderColors.primary),
                    ),
                  ),
                ),
                if (active != null)
                  Positioned(
                    left: 8,
                    right: 8,
                    bottom: 8,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.52),
                      child: _ActiveTripPanel(
                        booking: active,
                        state: state,
                        busy: _actionBusy,
                        routeStage: _stage(state),
                        routeDistanceM: _routeDistanceM,
                        routeDurationS: _routeDurationS,
                        routeSteps: _routeSteps,
                        activeStepIndex: activeRouteStepIndex(
                          _routeSteps,
                          _route,
                          lat: state.tracker.hasFix ? state.tracker.lat : null,
                          lng: state.tracker.hasFix ? state.tracker.lng : null,
                        ),
                        routeLoading: _routeLoading,
                        onNavigatePickup: () => _navigateTo(active.pickup.lat, active.pickup.lng),
                        onNavigateDrop: () => _navigateTo(active.drop.lat, active.drop.lng),
                        onArrive: _arrive,
                        onPickup: _pickupOrder,
                        onStart: _startWithOtp,
                        onComplete: _complete,
                        onCancel: _cancelTrip,
                        onExtra: () => _addExtraPrice(state, active),
                        onCall: () => _callCustomer(active.customer.phone),
                      ),
                    ),
                  )
                else if (offer != null)
                  Positioned(
                    left: 8,
                    right: 8,
                    bottom: 8,
                    child: _OfferCard(
                      key: ValueKey(offer.id),
                      offer: offer,
                      total: state.requests.length,
                      state: state,
                      busy: _actionBusy,
                      online: state.online,
                      onAccept: () => _accept(offer),
                      onDecline: () => _decline(offer),
                    ),
                  )
                else
                  Positioned(
                    left: 10,
                    right: 10,
                    bottom: 10,
                    child: _IdleHint(state: state, offline: !state.online),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _retryLocation(RiderState state) async {
    state.tracker.stop();
    await state.tracker.start();
  }

  Widget _mapView(BuildContext context, RiderState state, MfRideBooking? active, MfRideBooking? offer) {
    final fix = _riderLatLng(state.tracker);
    final b = active ?? offer;
    final accent = b == null ? RiderColors.primary : kindAccent(b.kind, b.accentService);
    final line = _route.map((p) => LatLng(p[0], p[1])).toList(growable: false);
    final center = fix ??
        (b != null ? LatLng(b.pickup.lat, b.pickup.lng) : const LatLng(23.8103, 90.4125));
    final stage = _stage(state);
    return Stack(
      children: [
        FlutterMap(
      mapController: _map,
      options: MapOptions(
        initialCenter: center,
        initialZoom: 14,
        minZoom: 9,
        maxZoom: 19,
        backgroundColor: context.mfSurface2,
        interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
        onMapReady: () {
          _mapReady = true;
          final st = AppScope.read(context);
          _syncRouteAndCamera(st);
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
            if (b != null) ...[
              if (!b.isCustom) ...[
                Marker(
                  point: LatLng(b.pickup.lat, b.pickup.lng),
                  width: 36,
                  height: 36,
                  child: MfMapPin(color: kindAccent(b.kind, b.accentService), icon: b.isOrder ? Icons.storefront_rounded : Icons.my_location_rounded),
                ),
              ],
              Marker(
                point: LatLng(b.drop.lat, b.drop.lng),
                width: 36,
                height: 36,
                child: const MfMapPin(color: MfColors.danger, icon: Icons.location_on_rounded),
              ),
              if (!b.isCustom)
                Marker(
                  point: LatLng(b.pickup.lat, b.pickup.lng),
                  width: 156,
                  height: 46,
                  alignment: Alignment.topCenter,
                  child: _MapPinLabel(
                    text: displayPickup(state, b).name.isEmpty
                        ? state.t(b.isOrder ? 'orderStoreLabel' : 'pickupLabel')
                        : displayPickup(state, b).name,
                    color: kindAccent(b.kind, b.accentService),
                  ),
                ),
              Marker(
                point: LatLng(b.drop.lat, b.drop.lng),
                width: 156,
                height: 46,
                alignment: Alignment.topCenter,
                child: _MapPinLabel(
                  text: b.drop.name.isEmpty ? state.t(b.isOrder ? 'orderDeliverLabel' : 'dropLabel') : b.drop.name,
                  color: MfColors.danger,
                ),
              ),
            ],
            if (fix != null)
              Marker(
                point: fix,
                width: 40,
                height: 40,
                child: const MfMapPin(color: RiderColors.primary, icon: Icons.navigation_rounded, size: 40),
              ),
          ],
        ),
          ],
        ),
        if (b != null && _routeLoading)
          Positioned(
            left: 10,
            top: 10,
            child: _MapBadge(
              icon: Icons.route_rounded,
              text: state.t('routeUpdating'),
              color: accent,
            ),
          )
        else if (b != null && _routeDistanceM != null && _routeDurationS != null && stage != RiderRouteStage.offer)
          Positioned(
            left: 10,
            top: 10,
            child: _MapBadge(
              icon: stage == RiderRouteStage.toPickup ? Icons.near_me_rounded : Icons.route_rounded,
              text: b.isCustom
                  ? state.t('customRouteEta', args: {
                      'km': kmFor(state.isBn, _routeDistanceM! / 1000),
                      'min': minFor(state.isBn, (_routeDurationS! / 60).round()),
                    })
                  : stage == RiderRouteStage.toPickup
                      ? (fix == null
                          ? state.t('pickupPreviewEta', args: {
                              'km': kmFor(state.isBn, _routeDistanceM! / 1000),
                              'min': minFor(state.isBn, (_routeDurationS! / 60).round()),
                            })
                          : state.t('toPickupEta', args: {
                              'km': kmFor(state.isBn, _routeDistanceM! / 1000),
                              'min': minFor(state.isBn, (_routeDurationS! / 60).round()),
                            }))
                      : state.t('tripRouteEta', args: {
                          'km': kmFor(state.isBn, _routeDistanceM! / 1000),
                          'min': minFor(state.isBn, (_routeDurationS! / 60).round()),
                        }),
              color: accent,
            ),
          ),
        const Positioned(right: 8, bottom: 8, child: MfOsmCredit()),
      ],
    );
  }
}

class _MapBadge extends StatelessWidget {
  const _MapBadge({required this.icon, required this.text, required this.color});

  final IconData icon;
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.pill),
        border: Border.all(color: color.withValues(alpha: 0.35), width: 1),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: context.isDark ? 0.35 : 0.12), blurRadius: 10, offset: const Offset(0, 3))],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: color),
          const SizedBox(width: 6),
          Text(
            text,
            style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700, color: context.mfInk),
          ),
        ],
      ),
    );
  }
}

/// Small label chip shown under a map pin with the pickup / drop name.
class _MapPinLabel extends StatelessWidget {
  const _MapPinLabel({required this.text, required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Padding(
        padding: const EdgeInsets.only(top: 22),
        child: Center(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
            decoration: BoxDecoration(
              color: context.mfSurface.withValues(alpha: 0.95),
              borderRadius: BorderRadius.circular(MfRadii.pill),
              border: Border.all(color: color.withValues(alpha: 0.55), width: 1),
              boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: context.isDark ? 0.3 : 0.12), blurRadius: 6, offset: const Offset(0, 2))],
            ),
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: context.mfInk, height: 1.15),
            ),
          ),
        ),
      ),
    );
  }
}

IconData _stepIconData(String key) {
  switch (key) {
    case 'flag':
      return Icons.flag_rounded;
    case 'depart':
      return Icons.navigation_rounded;
    case 'roundabout':
      return Icons.rotate_right_rounded;
    case 'merge':
      return Icons.merge_rounded;
    case 'fork_left':
      return Icons.fork_left_rounded;
    case 'fork_right':
      return Icons.fork_right_rounded;
    case 'sharp_left':
      return Icons.turn_sharp_left_rounded;
    case 'sharp_right':
      return Icons.turn_sharp_right_rounded;
    case 'slight_left':
      return Icons.turn_slight_left_rounded;
    case 'slight_right':
      return Icons.turn_slight_right_rounded;
    case 'left':
      return Icons.turn_left_rounded;
    case 'right':
      return Icons.turn_right_rounded;
    case 'uturn':
      return Icons.u_turn_left_rounded;
    default:
      return Icons.straight_rounded;
  }
}

class _OnlineButton extends StatelessWidget {
  const _OnlineButton({required this.online, required this.busy, required this.label, required this.onTap});

  final bool online;
  final bool busy;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: online ? MfColors.success : Colors.white.withValues(alpha: 0.18),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.pill),
        side: BorderSide(color: Colors.white.withValues(alpha: online ? 0 : 0.4), width: 1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: busy ? null : onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (busy)
                const SizedBox(
                  width: 12,
                  height: 12,
                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                )
              else
                Container(
                  width: 9,
                  height: 9,
                  decoration: BoxDecoration(
                    color: online ? const Color(0xFFB9F6CA) : Colors.white70,
                    shape: BoxShape.circle,
                  ),
                ),
              const SizedBox(width: 6),
              Text(
                label,
                style: const TextStyle(
                  fontFamily: MfTheme.fontBody,
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LocationStrip extends StatelessWidget {
  const _LocationStrip({required this.state, required this.onRetry, required this.onAllowBackground});

  final RiderState state;
  final VoidCallback onRetry;
  final VoidCallback onAllowBackground;

  @override
  Widget build(BuildContext context) {
    final t = state.tracker;
    final active = state.active;
    if (!state.online && active == null) return const SizedBox.shrink();
    Widget? strip;
    switch (t.state) {
      case LocationState.idle:
      case LocationState.starting:
        strip = _row(context, MfColors.muted, Icons.gps_not_fixed_rounded, state.t('locationWaiting'), null, null);
        break;
      case LocationState.running:
        strip = _row(context, MfColors.success, Icons.gps_fixed_rounded, state.t('updatingLocation'), null, null);
        break;
      case LocationState.denied:
        strip = _row(context, RiderColors.secondary, Icons.location_disabled_rounded, state.t('locationDeniedMsg'), state.t('grantPermission'), () async {
          t.stop();
          await t.start();
        });
        break;
      case LocationState.deniedForever:
        strip = _row(context, MfColors.danger, Icons.location_disabled_rounded, state.t('permissionDeniedForever'), state.t('openSettings'), () {
          Geolocator.openAppSettings();
        });
        break;
      case LocationState.servicesOff:
        strip = _row(context, RiderColors.secondary, Icons.location_off_rounded, state.t('locationServicesOff'), state.t('openSettings'), () {
          Geolocator.openLocationSettings();
        });
        break;
      case LocationState.error:
        strip = _row(context, MfColors.danger, Icons.gps_off_rounded, state.t('locationUnavailable'), state.t('retry'), onRetry);
        break;
    }
    final needsBackground = state.tracker.backgroundSupported && state.tracker.running && !state.tracker.backgroundGranted;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          strip,
          if (needsBackground)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: _row(
                context,
                RiderColors.secondary,
                Icons.location_searching_rounded,
                state.t('bgLocationOff'),
                state.t('bgLocationAllow'),
                onAllowBackground,
              ),
            ),
        ],
      ),
    );
  }

  Widget _row(BuildContext context, Color color, IconData icon, String text, String? action, VoidCallback? onAction) {
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 8, 6, 8),
      decoration: BoxDecoration(
        color: color.withValues(alpha: context.isDark ? 0.2 : 0.09),
        borderRadius: BorderRadius.circular(MfRadii.m),
      ),
      child: Row(
        children: [
          Icon(icon, size: 17, color: color),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: context.mfText.bodySmall?.copyWith(fontSize: 12, height: 1.35, color: context.mfInkSoft, fontWeight: FontWeight.w500),
            ),
          ),
          if (action != null && onAction != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                minimumSize: const Size(40, 32),
                visualDensity: VisualDensity.compact,
              ),
              child: Text(action, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
            ),
        ],
      ),
    );
  }
}

class _IdleHint extends StatelessWidget {
  const _IdleHint({required this.state, required this.offline});

  final RiderState state;
  final bool offline;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: context.isDark ? 0.3 : 0.08), blurRadius: 14, offset: const Offset(0, 4))],
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(color: (offline ? MfColors.muted : MfColors.success).withValues(alpha: 0.16), shape: BoxShape.circle),
            child: Icon(
              offline ? Icons.power_settings_new_rounded : Icons.radar_rounded,
              size: 19,
              color: offline ? MfColors.muted : MfColors.success,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              state.t(offline ? 'offlineHint' : 'searchingHint'),
              style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.4, fontWeight: FontWeight.w600, color: context.mfInkSoft),
            ),
          ),
        ],
      ),
    );
  }
}

class _OfferCard extends StatelessWidget {
  const _OfferCard({
    super.key,
    required this.offer,
    required this.total,
    required this.state,
    required this.busy,
    required this.online,
    required this.onAccept,
    required this.onDecline,
  });

  final MfRideBooking offer;
  final int total;
  final RiderState state;
  final bool busy;
  final bool online;
  final VoidCallback onAccept;
  final VoidCallback onDecline;

  @override
  Widget build(BuildContext context) {
    final isBn = state.isBn;
    final accent = kindAccent(offer.kind, offer.accentService);
    final now = DateTime.now().millisecondsSinceEpoch;
    final remainingMs = offer.expiresAt <= 0 ? 0 : (offer.expiresAt - now).clamp(0, 120000);
    final secs = (remainingMs / 1000).ceil();
    return Container(
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.xl),
        border: Border.all(color: accent.withValues(alpha: 0.4), width: 1.2),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: context.isDark ? 0.4 : 0.12), blurRadius: 20, offset: const Offset(0, 6))],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.fromLTRB(12, 9, 12, 8),
            color: accent.withValues(alpha: context.isDark ? 0.24 : 0.09),
            child: Column(
              children: [
                Row(
                  children: [
                    Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(color: accent, shape: BoxShape.circle),
                      child: Icon(serviceIcon(offer.kind, offer.service), color: Colors.white, size: 18),
                    ),
                    const SizedBox(width: 9),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            state.t(offer.isCustom ? 'offerNewCustom' : (offer.isOrder ? 'offerNewOrder' : 'offerNew')),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: accent),
                          ),
                          Text(
                            bookingTitle(state, offer),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleMedium?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w800),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 6),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          moneyFor(isBn, offer.fare),
                          style: context.mfText.titleLarge?.copyWith(fontSize: 21, fontWeight: FontWeight.w800, color: accent),
                        ),
                        Text(
                          '${state.t('earningLabel')} ${moneyFor(isBn, offer.riderEarning)}',
                          style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w600, color: MfColors.success),
                        ),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(MfRadii.pill),
                  child: LinearProgressIndicator(
                    value: offer.expiresAt <= 0 ? null : (remainingMs / 120000).clamp(0.0, 1.0),
                    minHeight: 5,
                    color: accent,
                    backgroundColor: accent.withValues(alpha: 0.16),
                  ),
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        state.t('offerExpires', args: {'s': digitsFor(isBn, secs)}),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
                      ),
                    ),
                    if (total > 1)
                      Text(
                        state.t('multipleRequests', args: {'n': digitsFor(isBn, total - 1)}),
                        style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: accent),
                      ),
                  ],
                ),
              ],
            ),
          ),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (offer.pickupDistanceM != null && offer.pickupEtaS != null) ...[
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                      decoration: BoxDecoration(
                        color: accent.withValues(alpha: context.isDark ? 0.18 : 0.07),
                        borderRadius: BorderRadius.circular(MfRadii.m),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.near_me_rounded, size: 17, color: accent),
                          const SizedBox(width: 7),
                          Expanded(
                            child: Text(
                              state.t('pickupDistanceOffer', args: {
                                'km': kmFor(isBn, offer.pickupDistanceM! / 1000),
                                'min': minFor(isBn, (offer.pickupEtaS! / 60).round()),
                              }),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: context.mfText.bodySmall?.copyWith(fontSize: 12, fontWeight: FontWeight.w700),
                            ),
                          ),
                          if (offer.nearby) ...[
                            const SizedBox(width: 6),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                              decoration: BoxDecoration(
                                color: MfColors.success.withValues(alpha: context.isDark ? 0.24 : 0.12),
                                borderRadius: BorderRadius.circular(MfRadii.pill),
                              ),
                              child: Text(
                                state.t('nearbyRequest'),
                                style: context.mfText.labelSmall?.copyWith(fontSize: 10, fontWeight: FontWeight.w700, color: MfColors.success),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (offer.isOrder) ...[
                    _OrderItemsBox(booking: offer, state: state, accent: accent),
                    const SizedBox(height: 8),
                  ],
                  if (offer.isCustom)
                    _NoteBox(text: state.t('customNoStoreHint'), color: accent)
                  else
                    _PlaceRow(
                      icon: offer.isOrder ? Icons.storefront_rounded : Icons.my_location_rounded,
                      color: accent,
                      label: state.t(offer.isOrder ? 'orderStoreLabel' : 'pickupLabel'),
                      point: displayPickup(state, offer),
                    ),
                  const SizedBox(height: 7),
                  _PlaceRow(icon: Icons.location_on_rounded, color: MfColors.danger, label: state.t(offer.isOrder ? 'orderDeliverLabel' : 'dropLabel'), point: offer.drop),
                  if (offer.note.isNotEmpty) ...[
                    const SizedBox(height: 7),
                    _NoteBox(text: '${state.t('noteLabel')}: ${offer.note}', color: accent),
                  ],
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      if (!offer.isCustom) ...[
                        _MetaChip(icon: Icons.route_rounded, text: kmFor(isBn, offer.km)),
                        const SizedBox(width: 6),
                        _MetaChip(icon: Icons.schedule_rounded, text: minFor(isBn, (offer.durationS / 60).round())),
                        const SizedBox(width: 6),
                      ],
                      _MetaChip(icon: Icons.payments_rounded, text: state.t('cashTag'), color: MfColors.success),
                    ],
                  ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
            child: Row(
              children: [
                Expanded(
                  flex: 2,
                  child: MfButton(
                    label: state.t('decline'),
                    variant: MfButtonVariant.soft,
                    onPressed: busy ? null : onDecline,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  flex: 3,
                  child: MfButton(
                    label: state.t('accept'),
                    icon: Icons.check_circle_rounded,
                    color: accent,
                    loading: busy,
                    onPressed: busy ? null : onAccept,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ActiveTripPanel extends StatelessWidget {
  const _ActiveTripPanel({
    required this.booking,
    required this.state,
    required this.busy,
    required this.routeStage,
    required this.routeDistanceM,
    required this.routeDurationS,
    required this.routeSteps,
    required this.activeStepIndex,
    required this.routeLoading,
    required this.onNavigatePickup,
    required this.onNavigateDrop,
    required this.onArrive,
    required this.onPickup,
    required this.onStart,
    required this.onComplete,
    required this.onCancel,
    required this.onExtra,
    required this.onCall,
  });

  final MfRideBooking booking;
  final RiderState state;
  final bool busy;
  final RiderRouteStage routeStage;
  final double? routeDistanceM;
  final double? routeDurationS;
  final List<RiderRouteStep> routeSteps;
  final int activeStepIndex;
  final bool routeLoading;
  final VoidCallback onNavigatePickup;
  final VoidCallback onNavigateDrop;
  final VoidCallback onArrive;
  final VoidCallback onPickup;
  final VoidCallback onStart;
  final VoidCallback onComplete;
  final VoidCallback onCancel;
  final VoidCallback onExtra;
  final VoidCallback onCall;

  @override
  Widget build(BuildContext context) {
    final b = booking;
    final isBn = state.isBn;
    final accent = kindAccent(b.kind, b.accentService);
    final status = statusLabel(state, b);
    final (bg, fg) = statusColors(context, b, accent);
    final phone = b.customer.phone;
    final straightToPickup = state.tracker.hasFix
        ? haversineMeters(state.tracker.lat!, state.tracker.lng!, b.pickup.lat, b.pickup.lng)
        : null;
    final fallback = straightToPickup == null
        ? null
        : fallbackRouteEstimate(straightM: straightToPickup, kind: b.kind, service: b.service);
    final pickupDist = routeDistanceM ?? fallback?.distanceM;
    final pickupDur = routeDurationS ?? fallback?.durationS;
    final tripDist = routeDistanceM ?? b.distanceM.toDouble();
    final tripDur = routeDurationS ?? b.durationS.toDouble();
    final String? etaText;
    if (b.isCustom) {
      // No fixed shop to navigate to before pickup; from picked_up the route
      // follows the rider to the delivery address (custom pickup mirrors drop).
      etaText = b.status == 'picked_up' && pickupDist != null && pickupDur != null
          ? state.t('customRouteEta', args: {
              'km': kmFor(isBn, pickupDist / 1000),
              'min': minFor(isBn, (pickupDur / 60).round()),
            })
          : null;
    } else if (b.status == 'accepted' && pickupDist != null && pickupDur != null) {
      etaText = state.t('toPickupEta', args: {
        'km': kmFor(isBn, pickupDist / 1000),
        'min': minFor(isBn, (pickupDur / 60).round()),
      });
    } else if (b.status == 'arrived' || b.status == 'in_progress' || b.status == 'picked_up') {
      etaText = state.t('tripRouteEta', args: {
        'km': kmFor(isBn, tripDist / 1000),
        'min': minFor(isBn, (tripDur / 60).round()),
      });
    } else {
      etaText = null;
    }
    final stepIndex = routeSteps.isEmpty
        ? -1
        : (activeStepIndex < 0 ? 0 : activeStepIndex.clamp(0, routeSteps.length - 1));
    final activeStep = stepIndex >= 0 ? routeSteps[stepIndex] : null;
    final headingToDrop = b.status == 'in_progress' || b.status == 'picked_up';
    final showNavigate = b.status == 'accepted' || b.status == 'arrived' || headingToDrop;
    final navigateLabel = b.isCustom
        ? state.t('customNavigateDrop')
        : (headingToDrop ? state.t('navigateToDrop') : state.t(b.isOrder ? 'navigateToStore' : 'navigateToPickup'));
    final showRouteSteps = !b.isCustom || headingToDrop;
    final stepStart = stepIndex < 0 ? 0 : stepIndex;
    final upcoming = routeSteps.skip(stepStart).take(12).toList(growable: false);
    return Container(
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.xl),
        border: Border.all(color: context.mfLine, width: 1.1),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: context.isDark ? 0.4 : 0.12), blurRadius: 20, offset: const Offset(0, 6))],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.fromLTRB(12, 10, 10, 9),
            color: bg,
            child: Row(
              children: [
                Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(color: accent, shape: BoxShape.circle),
                  child: Icon(serviceIcon(b.kind, b.service), color: Colors.white, size: 18),
                ),
                const SizedBox(width: 9),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        state.t(b.isCustom ? 'activeCustomOrder' : (b.isOrder ? 'activeOrder' : 'activeTrip')),
                        style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: accent),
                      ),
                      Text(
                        '${bookingTitle(state, b)} · ${digitsFor(isBn, b.id)}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                  decoration: BoxDecoration(color: context.mfSurface, borderRadius: BorderRadius.circular(MfRadii.pill)),
                  child: Text(
                    status,
                    style: context.mfText.labelSmall?.copyWith(fontSize: 11, fontWeight: FontWeight.w700, color: fg),
                  ),
                ),
              ],
            ),
          ),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (etaText != null) ...[
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
                      decoration: BoxDecoration(
                        color: accent.withValues(alpha: context.isDark ? 0.2 : 0.08),
                        borderRadius: BorderRadius.circular(MfRadii.m),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            routeStage == RiderRouteStage.toPickup ? Icons.near_me_rounded : Icons.route_rounded,
                            size: 18,
                            color: accent,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              etaText,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w800),
                            ),
                          ),
                          if (routeLoading)
                            SizedBox(
                              width: 13,
                              height: 13,
                              child: CircularProgressIndicator(strokeWidth: 2, color: accent),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 7),
                  ],
                  if (activeStep != null && showRouteSteps) ...[
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
                      decoration: BoxDecoration(
                        color: RiderColors.secondary.withValues(alpha: context.isDark ? 0.22 : 0.09),
                        borderRadius: BorderRadius.circular(MfRadii.m),
                        border: Border.all(color: RiderColors.secondary.withValues(alpha: 0.28), width: 1),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 34,
                            height: 34,
                            decoration: BoxDecoration(color: RiderColors.secondary, shape: BoxShape.circle),
                            child: Icon(
                              _stepIconData(routeStepIconKey(activeStep)),
                              size: 19,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(width: 9),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  state.t('nextTurnLabel'),
                                  style: context.mfText.labelSmall?.copyWith(fontSize: 10, fontWeight: FontWeight.w700, color: RiderColors.secondary),
                                ),
                                Text(
                                  routeStepInstruction(state.strings, activeStep),
                                  style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w800, height: 1.3),
                                ),
                              ],
                            ),
                          ),
                          if (activeStep.distanceM > 0) ...[
                            const SizedBox(width: 6),
                            Text(
                              kmFor(isBn, activeStep.distanceM / 1000),
                              style: context.mfText.labelSmall?.copyWith(fontSize: 11, fontWeight: FontWeight.w700, color: context.mfInkSoft),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (b.isCustom && !headingToDrop) ...[
                    _NoteBox(text: state.t('customNoStoreHint'), color: accent),
                    const SizedBox(height: 8),
                  ],
                  if (merchantStatusHint(state, b).isNotEmpty && !headingToDrop) ...[
                    _NoteBox(text: merchantStatusHint(state, b), color: accent),
                    const SizedBox(height: 8),
                  ],
                  if (b.isOrder) ...[
                    _OrderItemsBox(booking: b, state: state, accent: accent),
                    const SizedBox(height: 8),
                  ],
                  if (!b.isCustom) ...[
                    _PlaceRow(
                      icon: b.isOrder ? Icons.storefront_rounded : Icons.my_location_rounded,
                      color: accent,
                      label: state.t(b.isOrder ? 'orderStoreLabel' : 'pickupLabel'),
                      point: displayPickup(state, b),
                    ),
                    const SizedBox(height: 7),
                  ],
                  _PlaceRow(icon: Icons.location_on_rounded, color: MfColors.danger, label: state.t(b.isOrder ? 'orderDeliverLabel' : 'dropLabel'), point: b.drop),
                  const SizedBox(height: 8),
                  if (showRouteSteps && upcoming.isNotEmpty) ...[
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            state.t('routeStepsTitle'),
                            style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: context.mfMuted),
                          ),
                        ),
                        if (routeLoading)
                          SizedBox(
                            width: 12,
                            height: 12,
                            child: CircularProgressIndicator(strokeWidth: 2, color: accent),
                          ),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                      decoration: BoxDecoration(
                        color: context.mfSurface2,
                        borderRadius: BorderRadius.circular(MfRadii.m),
                        border: Border.all(color: context.mfLine, width: 1),
                      ),
                      child: Column(
                        children: [
                          for (var i = 0; i < upcoming.length; i++)
                            _RouteStepRow(
                              step: upcoming[i],
                              isBn: isBn,
                              active: stepStart + i == stepIndex,
                              accent: accent,
                            ),
                        ],
                      ),
                    ),
                    if (routeSteps.length > stepStart + upcoming.length)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text(
                          state.t('upcomingSteps'),
                          style: context.mfText.labelSmall?.copyWith(fontSize: 10, color: context.mfMuted),
                        ),
                      ),
                    const SizedBox(height: 8),
                  ] else if (showRouteSteps && !routeLoading) ...[
                    _NoteBox(text: state.t('routeNoSteps'), color: accent),
                    const SizedBox(height: 8),
                  ],
                  Row(
                    children: [
                      Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(color: context.mfSurface2, shape: BoxShape.circle),
                        child: const Icon(Icons.person_rounded, size: 18, color: RiderColors.primary),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              state.t('customerLabel'),
                              style: context.mfText.labelSmall?.copyWith(fontSize: 10, color: context.mfMuted),
                            ),
                            Text(
                              b.customer.name.isEmpty ? '—' : b.customer.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                            ),
                            if (phone.isNotEmpty)
                              Text(
                                digitsFor(isBn, phone),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w600, color: context.mfInkSoft),
                              ),
                          ],
                        ),
                      ),
                      if (phone.isNotEmpty)
                        MfIconButton(
                          icon: Icons.call_rounded,
                          tooltip: state.t('callCustomer'),
                          background: MfColors.success,
                          foreground: Colors.white,
                          size: 40,
                          iconSize: 19,
                          onPressed: onCall,
                        ),
                    ],
                  ),
                  if (b.note.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    _NoteBox(text: '${state.t('noteLabel')}: ${b.note}', color: accent),
                  ],
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      if (!b.isCustom) ...[
                        _MetaChip(icon: Icons.route_rounded, text: kmFor(isBn, b.km)),
                        const SizedBox(width: 6),
                        _MetaChip(icon: Icons.schedule_rounded, text: minFor(isBn, (b.durationS / 60).round())),
                        const SizedBox(width: 6),
                      ],
                      _MetaChip(icon: Icons.payments_rounded, text: state.t('cashTag'), color: MfColors.success),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: MfColors.success.withValues(alpha: context.isDark ? 0.18 : 0.08),
                      borderRadius: BorderRadius.circular(MfRadii.m),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.payments_rounded, size: 18, color: MfColors.success),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                state.t(b.isCustom ? 'customCashCollect' : (b.isOrder ? 'orderCashCollect' : 'cashCollect'), args: {'amount': moneyFor(isBn, b.fare)}),
                                style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w700, height: 1.3),
                              ),
                              Text(
                                '${state.t('earningLabel')}: ${moneyFor(isBn, b.riderEarning)} · ${state.t('commissionLabel')}: ${moneyFor(isBn, b.commission)}',
                                style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfInkSoft),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (b.isCustom) ...[
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: accent.withValues(alpha: context.isDark ? 0.18 : 0.07),
                        borderRadius: BorderRadius.circular(MfRadii.m),
                        border: Border.all(color: accent.withValues(alpha: 0.3), width: 1),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.add_card_rounded, size: 17, color: accent),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  state.t('customExtraCharge'),
                                  style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w700),
                                ),
                              ),
                              Text(
                                b.extraCharge > 0
                                    ? '+${moneyFor(isBn, b.extraCharge)}'
                                    : state.t('customExtraNone'),
                                style: context.mfText.labelSmall?.copyWith(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                  color: b.extraCharge > 0 ? accent : context.mfMuted,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            state.t(b.extraCharge > 0 ? 'customExtraCustomerNote' : 'customExtraPriceNote'),
                            style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, height: 1.35, color: context.mfInkSoft),
                          ),
                          const SizedBox(height: 8),
                          MfButton(
                            label: state.t(b.extraCharge > 0 ? 'customEditExtra' : 'customAddExtra'),
                            icon: Icons.edit_rounded,
                            size: MfButtonSize.sm,
                            variant: MfButtonVariant.accent,
                            onPressed: busy ? null : onExtra,
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (showNavigate) ...[
                  MfButton(
                    label: navigateLabel,
                    icon: Icons.navigation_rounded,
                    color: RiderColors.secondary,
                    onPressed: busy ? null : ((headingToDrop || b.isCustom) ? onNavigateDrop : onNavigatePickup),
                  ),
                  const SizedBox(height: 8),
                ],
                switch (b.status) {
              'accepted' => Column(
                  children: [
                    MfButton(
                      label: state.t(b.isCustom ? 'customArriveAtShop' : (b.isOrder ? 'arriveAtStore' : 'arriveAtPickup')),
                      icon: Icons.location_on_rounded,
                      color: accent,
                      loading: busy,
                      onPressed: busy ? null : onArrive,
                    ),
                    const SizedBox(height: 6),
                    TextButton.icon(
                      onPressed: busy ? null : onCancel,
                      icon: const Icon(Icons.close_rounded, size: 17, color: MfColors.danger),
                      label: Text(state.t(b.isOrder ? 'giveUpOrder' : 'cancelTrip'), style: const TextStyle(color: MfColors.danger, fontSize: 12.5, fontWeight: FontWeight.w600)),
                    ),
                  ],
                ),
              'arrived' => Column(
                  children: [
                    MfButton(
                      label: state.t(b.isCustom ? 'customPickedUp' : (b.isOrder ? 'pickedUpItems' : 'startTrip')),
                      icon: b.isCustom ? Icons.shopping_bag_rounded : (b.isOrder ? Icons.inventory_2_rounded : Icons.lock_open_rounded),
                      color: accent,
                      loading: busy,
                      onPressed: busy ? null : (b.isOrder ? onPickup : onStart),
                    ),
                    const SizedBox(height: 6),
                    TextButton.icon(
                      onPressed: busy ? null : onCancel,
                      icon: const Icon(Icons.close_rounded, size: 17, color: MfColors.danger),
                      label: Text(state.t(b.isOrder ? 'giveUpOrder' : 'cancelTrip'), style: const TextStyle(color: MfColors.danger, fontSize: 12.5, fontWeight: FontWeight.w600)),
                    ),
                  ],
                ),
              'in_progress' || 'picked_up' => MfButton(
                  label: state.t(b.isOrder ? 'completeDelivery' : 'completeTrip'),
                  icon: Icons.flag_rounded,
                  color: MfColors.success,
                  loading: busy,
                  onPressed: busy ? null : onComplete,
                ),
              _ => const SizedBox.shrink(),
                },
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _RouteStepRow extends StatelessWidget {
  const _RouteStepRow({required this.step, required this.isBn, required this.active, required this.accent});

  final RiderRouteStep step;
  final bool isBn;
  final bool active;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final instruction = routeStepInstruction(AppScope.of(context).strings, step);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Container(
            width: 26,
            height: 26,
            decoration: BoxDecoration(
              color: active ? accent : context.mfSurface,
              shape: BoxShape.circle,
              border: Border.all(color: active ? accent : context.mfLine, width: 1),
            ),
            child: Icon(
              _stepIconData(routeStepIconKey(step)),
              size: 15,
              color: active ? Colors.white : context.mfInkSoft,
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              instruction,
              style: context.mfText.bodySmall?.copyWith(
                fontSize: 12,
                fontWeight: active ? FontWeight.w800 : FontWeight.w600,
                height: 1.25,
                color: context.mfInk,
              ),
            ),
          ),
          if (step.distanceM > 0) ...[
            const SizedBox(width: 6),
            Text(
              kmFor(isBn, step.distanceM / 1000),
              style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w600, color: context.mfMuted),
            ),
          ],
        ],
      ),
    );
  }
}

/// Custom-order extra charge editor: the rider adds (or changes) the amount
/// when the real shop price is higher than the customer's quoted price. The
/// Worker updates the order total and pushes the customer's tracking screen.
class _ExtraChargeSheet extends StatefulWidget {
  const _ExtraChargeSheet({required this.booking});

  final MfRideBooking booking;

  @override
  State<_ExtraChargeSheet> createState() => _ExtraChargeSheetState();
}

class _ExtraChargeSheetState extends State<_ExtraChargeSheet> {
  late final TextEditingController _amount;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final current = widget.booking.extraCharge;
    _amount = TextEditingController(text: current > 0 ? '$current' : '');
  }

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  int get _parsedExtra {
    final raw = _amount.text.trim();
    if (raw.isEmpty) return 0;
    return int.tryParse(raw) ?? -1;
  }

  int get _baseTotal =>
      widget.booking.subtotal + widget.booking.serviceCharge + widget.booking.deliveryFee;

  Future<void> _submit() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final extra = _parsedExtra;
    if (extra < 0 || extra > 100000) {
      setState(() => _error = state.t('customExtraInvalid'));
      return;
    }
    if (_baseTotal + extra > 400000) {
      setState(() => _error = state.t('customExtraTooLarge'));
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final updated = await state.addExtraPrice(extra);
      if (!mounted) return;
      Navigator.of(context).pop(updated);
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = riderErrorText(state, e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final b = widget.booking;
    final parsed = _parsedExtra;
    final previewExtra = parsed < 0 ? b.extraCharge : parsed;
    final previewTotal = _baseTotal + previewExtra;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MfSheetHeader(
                title: state.t('customExtraSheetTitle'),
                subtitle: state.t('customExtraSheetSub'),
                onClose: () => Navigator.of(context).pop(),
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: context.mfSurface2,
                  borderRadius: BorderRadius.circular(MfRadii.m),
                ),
                child: Column(
                  children: [
                    _BillRow(label: state.t('customSubtotal'), amount: moneyFor(isBn, b.subtotal), isBn: isBn),
                    _BillRow(label: state.t('customServiceCharge'), amount: moneyFor(isBn, b.serviceCharge), isBn: isBn),
                    _BillRow(label: state.t('customDeliveryCharge'), amount: moneyFor(isBn, b.deliveryFee), isBn: isBn),
                    _BillRow(
                      label: state.t('customExtraCharge'),
                      amount: previewExtra > 0 ? '+${moneyFor(isBn, previewExtra)}' : moneyFor(isBn, 0),
                      isBn: isBn,
                      color: previewExtra > 0 ? RiderColors.secondary : null,
                    ),
                    Divider(height: 14, color: context.mfLine),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            state.t('customNewTotal'),
                            style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w800),
                          ),
                        ),
                        Text(
                          moneyFor(isBn, previewTotal < _baseTotal ? _baseTotal : previewTotal),
                          style: context.mfText.titleMedium?.copyWith(fontSize: 16, fontWeight: FontWeight.w800, color: RiderColors.secondary),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              MfTextField(
                key: const ValueKey('extra-amount'),
                controller: _amount,
                label: state.t('customExtraAmountLabel'),
                hint: state.t('customExtraAmountHint'),
                prefixIcon: Icons.payments_rounded,
                keyboardType: TextInputType.number,
                maxLength: 6,
                autofocus: true,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _submit(),
                onChanged: (_) {
                  setState(() => _error = null);
                },
              ),
              const SizedBox(height: 4),
              Text(
                state.t(b.extraCharge > 0 ? 'customExtraCustomerNote' : 'customExtraPriceNote'),
                style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, height: 1.4, color: context.mfInkSoft),
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    color: MfColors.danger.withValues(alpha: context.isDark ? 0.18 : 0.09),
                    borderRadius: BorderRadius.circular(MfRadii.m),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.error_outline_rounded, size: 18, color: MfColors.danger),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _error!,
                          style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: MfColors.danger, fontWeight: FontWeight.w600),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 14),
              MfButton(
                label: state.t('customSaveExtra'),
                icon: Icons.check_circle_rounded,
                color: RiderColors.secondary,
                loading: _busy,
                onPressed: _busy ? null : _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _OtpSheet extends StatefulWidget {
  const _OtpSheet({required this.booking, this.forDelivery = false});

  final MfRideBooking booking;

  /// `true` for an order delivery handoff (`POST /v1/rider/orders/<id>/deliver`
  /// with the customer's delivery PIN); `false` starts a ride / parcel trip.
  final bool forDelivery;

  @override
  State<_OtpSheet> createState() => _OtpSheetState();
}

class _OtpSheetState extends State<_OtpSheet> {
  final TextEditingController _otp = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _otp.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final code = _otp.text.trim();
    if (!RegExp(r'^\d{4}$').hasMatch(code)) {
      setState(() => _error = state.t('otpRequired'));
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final done = widget.forDelivery ? await state.deliverOrder(code) : await state.startTrip(code);
      if (!mounted) return;
      Navigator.of(context).pop(done);
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = riderErrorText(state, e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final accent = kindAccent(widget.booking.kind, widget.booking.accentService);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MfSheetHeader(
                title: state.t(widget.forDelivery ? 'deliverPinTitle' : 'startTripTitle'),
                subtitle: widget.booking.isOrder
                    ? bookingTitle(state, widget.booking)
                    : '${widget.booking.customer.name} · ${serviceLabel(state, widget.booking.service)}',
                onClose: () => Navigator.of(context).pop(),
              ),
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: context.isDark ? 0.18 : 0.07),
                  borderRadius: BorderRadius.circular(MfRadii.l),
                  border: Border.all(color: accent.withValues(alpha: 0.35)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(Icons.lock_rounded, size: 18, color: accent),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            state.t(widget.forDelivery ? 'deliverPinLabel' : 'tripPinTitle'),
                            style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            state.t(widget.forDelivery ? 'deliverPinHint' : 'otpHint'),
                            style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft, height: 1.4),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              MfTextField(
                controller: _otp,
                label: state.t(widget.forDelivery ? 'deliverPinLabel' : 'tripPinTitle'),
                hint: '• • • •',
                prefixIcon: Icons.password_rounded,
                keyboardType: TextInputType.number,
                maxLength: 4,
                autofocus: true,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _submit(),
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    color: MfColors.danger.withValues(alpha: context.isDark ? 0.18 : 0.09),
                    borderRadius: BorderRadius.circular(MfRadii.m),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.error_outline_rounded, size: 18, color: MfColors.danger),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _error!,
                          style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: MfColors.danger, fontWeight: FontWeight.w600),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 14),
              MfButton(
                label: state.t(widget.forDelivery ? 'deliverConfirm' : 'startTrip'),
                icon: widget.forDelivery ? Icons.verified_rounded : Icons.play_arrow_rounded,
                color: accent,
                loading: _busy,
                onPressed: _busy ? null : _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Compact item list of a catalog order (food / grocery / pharmacy) or the
/// full customer-described list of a Custom Order (photos, details, per-piece
/// prices and the bill breakdown: items + service + delivery + extra).
class _OrderItemsBox extends StatelessWidget {
  const _OrderItemsBox({required this.booking, required this.state, required this.accent});

  final MfRideBooking booking;
  final RiderState state;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final isBn = state.isBn;
    final items = booking.items;
    final count = booking.itemCount > 0 ? booking.itemCount : items.fold<int>(0, (s, e) => s + e.qty);
    if (booking.isCustom) {
      return Container(
        padding: const EdgeInsets.fromLTRB(10, 8, 10, 9),
        decoration: BoxDecoration(
          color: context.mfSurface2,
          borderRadius: BorderRadius.circular(MfRadii.m),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(Icons.receipt_long_rounded, size: 15, color: accent),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    state.t('customItemsLabel'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: context.mfInkSoft),
                  ),
                ),
                if (count > 0)
                  Text(
                    state.t('orderItemsCount', args: {'n': digitsFor(isBn, count)}),
                    style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: accent),
                  ),
              ],
            ),
            for (final item in items) ...[
              const SizedBox(height: 7),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _OrderItemThumb(item: item),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          orderItemLine(state, item),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: context.mfText.bodySmall?.copyWith(fontSize: 12, fontWeight: FontWeight.w700, height: 1.3),
                        ),
                        if (item.variant(isBn).isNotEmpty)
                          Text(
                            item.variant(isBn),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.bodySmall?.copyWith(fontSize: 11, color: context.mfInkSoft, height: 1.3),
                          ),
                        Text(
                          '${moneyFor(isBn, item.unitPrice)} × ${digitsFor(isBn, item.qty)}',
                          style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  Text(
                    moneyFor(isBn, item.lineTotal),
                    style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w800, color: context.mfInk),
                  ),
                ],
              ),
            ],
            Divider(height: 16, color: context.mfLine),
            _BillRow(label: state.t('customSubtotal'), amount: moneyFor(isBn, booking.subtotal), isBn: isBn),
            _BillRow(label: state.t('customServiceCharge'), amount: moneyFor(isBn, booking.serviceCharge), isBn: isBn),
            _BillRow(label: state.t('customDeliveryCharge'), amount: moneyFor(isBn, booking.deliveryFee), isBn: isBn),
            if (booking.extraCharge > 0)
              _BillRow(label: state.t('customExtraCharge'), amount: '+${moneyFor(isBn, booking.extraCharge)}', isBn: isBn, color: accent),
            Divider(height: 14, color: context.mfLine),
            Row(
              children: [
                Expanded(
                  child: Text(
                    state.t('customNewTotal'),
                    style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w800),
                  ),
                ),
                Text(
                  moneyFor(isBn, booking.total),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w800, color: accent),
                ),
              ],
            ),
          ],
        ),
      );
    }
    const maxLines = 3;
    final shown = items.take(maxLines).toList(growable: false);
    final more = items.length - shown.length;
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
      decoration: BoxDecoration(
        color: context.mfSurface2,
        borderRadius: BorderRadius.circular(MfRadii.m),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.receipt_long_rounded, size: 15, color: accent),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  state.t('orderItemsLabel'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: context.mfInkSoft),
                ),
              ),
              if (count > 0)
                Text(
                  state.t('orderItemsCount', args: {'n': digitsFor(isBn, count)}),
                  style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: accent),
                ),
            ],
          ),
          for (final item in shown) ...[
            const SizedBox(height: 4),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item.emoji, style: const TextStyle(fontSize: 14, height: 1.2)),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    orderItemLine(state, item),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                ),
                const SizedBox(width: 6),
                Text(
                  moneyFor(isBn, item.lineTotal),
                  style: context.mfText.labelSmall?.copyWith(fontSize: 11, fontWeight: FontWeight.w700, color: context.mfInkSoft),
                ),
              ],
            ),
          ],
          if (more > 0) ...[
            const SizedBox(height: 3),
            Text(
              state.t('orderMoreItems', args: {'n': digitsFor(isBn, more)}),
              style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted, fontWeight: FontWeight.w600),
            ),
          ],
          if (booking.total > 0) ...[
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: Text(
                    state.t('orderTotalLabel'),
                    style: context.mfText.labelSmall?.copyWith(fontSize: 11, fontWeight: FontWeight.w700),
                  ),
                ),
                Text(
                  moneyFor(isBn, booking.total),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w800, color: accent),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// 40×40 photo thumbnail of a custom-order item, falling back to its emoji.
class _OrderItemThumb extends StatelessWidget {
  const _OrderItemThumb({required this.item});

  final MfOrderItem item;

  @override
  Widget build(BuildContext context) {
    final fallback = Container(
      width: 40,
      height: 40,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.s),
      ),
      child: Text(item.emoji, style: const TextStyle(fontSize: 19, height: 1.1)),
    );
    if (item.imageUrl.isEmpty) return fallback;
    return ClipRRect(
      borderRadius: BorderRadius.circular(MfRadii.s),
      child: Image.network(
        item.imageUrl,
        width: 40,
        height: 40,
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => fallback,
      ),
    );
  }
}

class _BillRow extends StatelessWidget {
  const _BillRow({required this.label, required this.amount, required this.isBn, this.color});

  final String label;
  final String amount;
  final bool isBn;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 1.5),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              style: context.mfText.bodySmall?.copyWith(
                fontSize: 11.5,
                color: color ?? context.mfInkSoft,
                fontWeight: color == null ? FontWeight.w500 : FontWeight.w700,
              ),
            ),
          ),
          Text(
            amount,
            style: context.mfText.labelSmall?.copyWith(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: color ?? context.mfInk,
            ),
          ),
        ],
      ),
    );
  }
}

class _PlaceRow extends StatelessWidget {
  const _PlaceRow({required this.icon, required this.color, required this.label, required this.point});

  final IconData icon;
  final Color color;
  final String label;
  final MfPoint point;

  @override
  Widget build(BuildContext context) {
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
              Text(label, style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted, fontWeight: FontWeight.w600)),
              Text(
                point.name.isEmpty ? point.label : point.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
              ),
              if (point.label.isNotEmpty && point.label != point.name)
                Text(
                  point.label,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfInkSoft, height: 1.3),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _NoteBox extends StatelessWidget {
  const _NoteBox({required this.text, required this.color});

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
      decoration: BoxDecoration(
        color: color.withValues(alpha: context.isDark ? 0.16 : 0.07),
        borderRadius: BorderRadius.circular(MfRadii.s),
      ),
      child: Text(
        text,
        maxLines: 3,
        overflow: TextOverflow.ellipsis,
        style: context.mfText.bodySmall?.copyWith(fontSize: 12, height: 1.35, color: context.mfInkSoft, fontWeight: FontWeight.w500),
      ),
    );
  }
}

class _MetaChip extends StatelessWidget {
  const _MetaChip({required this.icon, required this.text, this.color});

  final IconData icon;
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = color ?? context.mfInkSoft;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: context.mfSurface2, borderRadius: BorderRadius.circular(MfRadii.pill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: c),
          const SizedBox(width: 4),
          Text(text, style: context.mfText.labelSmall?.copyWith(fontSize: 11, fontWeight: FontWeight.w700, color: c)),
        ],
      ),
    );
  }
}


