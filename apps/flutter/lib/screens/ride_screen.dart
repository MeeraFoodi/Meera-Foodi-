import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/booking.dart';
import '../core/catalog.dart';
import '../core/fare.dart';
import '../core/nav.dart';
import '../core/place.dart';
import '../core/ui.dart';
import '../widgets/area_picker.dart';
import '../widgets/booking_parts.dart';
import '../widgets/mf_map.dart';
import '../widgets/page_header.dart';
import '../widgets/route_parts.dart';
import 'booking_track_screen.dart';
import 'map_pick_screen.dart';

/// Ride module: pick bike / CNG / car, choose pickup and destination, fetch
/// the real distance from the Worker `/v1/route` endpoint, show the fare and
/// create a live booking (`POST /v1/bookings`) that is tracked on the map in
/// [BookingTrackScreen]. An unfinished booking on this device is shown as a
/// resume card at the top.
class RideScreen extends StatefulWidget {
  const RideScreen({super.key});

  @override
  State<RideScreen> createState() => _RideScreenState();
}

class _RideScreenState extends State<RideScreen> {
  MfPlace? _pickup;
  MfPlace? _drop;
  String _vehicleId = 'bike';
  RouteEstimate? _route;
  bool _loading = false;
  String? _error;
  int _seq = 0;
  bool _initialised = false;
  bool _creating = false;
  String? _activeId;
  MfBooking? _active;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialised) return;
    _initialised = true;
    final state = AppScope.read(context);
    _pickup = state.startPlace;
    _resumeActive();
  }

  Future<void> _resumeActive() async {
    final state = AppScope.read(context);
    final id = state.activeBookingId('ride');
    if (id == null) {
      if (mounted && (_activeId != null || _active != null)) {
        setState(() {
          _activeId = null;
          _active = null;
        });
      }
      return;
    }
    if (mounted && _activeId != id) setState(() => _activeId = id);
    try {
      final b = await state.api.getBooking(id);
      if (!mounted) return;
      await state.saveBooking(b);
      if (!mounted) return;
      setState(() {
        _active = b.isActive ? b : null;
        _activeId = b.isActive ? b.id : null;
      });
    } catch (_) {
      // Offline: keep the saved id so the resume card can still open tracking.
    }
  }

  Future<void> _openTrack() async {
    final id = _activeId;
    if (id == null) return;
    await pushScreen<void>(context, BookingTrackScreen(bookingId: id, kind: 'ride'));
    if (!mounted) return;
    await _resumeActive();
  }

  Future<void> _book(AppState state, MfVehicle? vehicle, RouteEstimate? route, int? fare, bool isBn) async {
    final pickup = _pickup;
    final drop = _drop;
    if (_creating || pickup == null || drop == null || vehicle == null || route == null || fare == null) return;
    final km = mfRoundKm(route.km);
    final contact = await showMfBookingConfirmSheet(
      context,
      kind: 'ride',
      serviceLabel: vehicle.label(isBn),
      pickupText: pickup.title(state.catalog, isBn: isBn),
      dropText: drop.title(state.catalog, isBn: isBn),
      fareText: moneyFor(isBn, fare),
      metaText: '${kmFor(isBn, km)} · ${minFor(isBn, _minutesFor(vehicle, km))}',
      accent: MfColors.ride,
    );
    if (contact == null || !mounted) return;
    setState(() => _creating = true);
    try {
      final booking = await state.api.createBooking(
        kind: 'ride',
        service: vehicle.id,
        pickup: pickup,
        drop: drop,
        distanceM: route.distanceM,
        durationS: route.durationS,
        customerName: contact.name,
        customerPhone: contact.phone,
        note: contact.note,
        notifyKey: state.notifyKey,
      );
      if (!mounted) return;
      await state.saveBooking(booking);
      if (!mounted) return;
      setState(() {
        _creating = false;
        _active = booking;
        _activeId = booking.id;
      });
      await pushScreen<void>(context, BookingTrackScreen(bookingId: booking.id, kind: 'ride'));
      if (!mounted) return;
      await _resumeActive();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _creating = false);
      showMfToast(context, bookingErrorText(state, e), tone: MfToastTone.error);
    }
  }

  List<MfVehicle> _vehicles(AppState state) => state.catalog.vehicles;

  MfVehicle? _selectedVehicle(AppState state) {
    final list = _vehicles(state);
    for (final v in list) {
      if (v.id == _vehicleId) return v;
    }
    return list.isEmpty ? null : list.first;
  }

  Future<MfPlace?> _pickPlace({required bool pickup}) async {
    final state = AppScope.read(context);
    final start = state.startPlace;
    final current = pickup ? _pickup : _drop;
    final title = state.t(pickup ? 'pickupLabel' : 'dropLabel');
    final res = await pickMfPlaceResult(
      context,
      selected: current,
      title: title,
      accent: MfColors.ride,
      nearLat: start?.lat,
      nearLng: start?.lng,
      allowMap: true,
    );
    if (res == null || !mounted) return null;
    if (!res.wantsMap) return res.place;
    final picked = await pushScreen<MfMapPick>(
      context,
      MapPickScreen(
        initialLat: current?.lat ?? start?.lat,
        initialLng: current?.lng ?? start?.lng,
        accent: MfColors.ride,
        title: '${state.t('mapPickPinTitle')} · $title',
      ),
    );
    return picked?.place;
  }

  Future<void> _openPicker({required bool pickup}) async {
    final selected = await _pickPlace(pickup: pickup);
    if (selected == null || !mounted) return;
    setState(() {
      if (pickup) {
        _pickup = selected;
      } else {
        _drop = selected;
      }
    });
    _estimate();
  }

  void _swap() {
    setState(() {
      final tmp = _pickup;
      _pickup = _drop;
      _drop = tmp;
    });
    _estimate();
  }

  Future<void> _estimate() async {
    final state = AppScope.read(context);
    final pickup = _pickup;
    final drop = _drop;
    final seq = ++_seq;
    if (pickup == null || drop == null || pickup.samePoint(drop)) {
      setState(() {
        _route = null;
        _loading = false;
        _error = null;
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
      _route = null;
    });
    try {
      final route = await state.api.route(
        fromLat: pickup.lat,
        fromLng: pickup.lng,
        toLat: drop.lat,
        toLng: drop.lng,
      );
      if (!mounted || seq != _seq) return;
      setState(() {
        _route = route;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted || seq != _seq) return;
      setState(() {
        _loading = false;
        _route = null;
        _error = routeErrorText(state, e);
      });
    }
  }

  int _minutesFor(MfVehicle vehicle, double km) {
    final routeMin = _route?.minutes ?? 0;
    if (routeMin > 0) return routeMin;
    return mfFallbackRideMinutes(vehicle.speed, km);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final pickup = _pickup;
    final drop = _drop;
    final vehicle = _selectedVehicle(state);
    final sameArea = pickup != null && drop != null && pickup.samePoint(drop);
    final both = pickup != null && drop != null && !sameArea;
    final route = _route;
    final km = route == null ? null : mfRoundKm(route.km);
    final fare = (route != null && km != null && vehicle != null)
        ? mfRideFare(base: vehicle.base, perKm: vehicle.perKm, km: km)
        : null;
    final minutes = (route != null && km != null && vehicle != null) ? _minutesFor(vehicle, km) : null;

    return Scaffold(
      body: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              padding: EdgeInsets.zero,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  MfBandHeader(
                    title: state.t('rideTitle'),
                    subtitle: state.t('rideSub'),
                    accent: MfColors.ride,
                    trailing: MfIconButton(
                      icon: Icons.history_rounded,
                      foreground: Colors.white,
                      background: Colors.white.withValues(alpha: 0.16),
                      tooltip: state.t('rideHistory'),
                      size: 44,
                      onPressed: () => _openHistory(context),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_activeId != null) ...[
                          MfActiveBookingCard(
                            booking: _active,
                            fallbackKind: 'ride',
                            accent: MfColors.ride,
                            onOpen: _openTrack,
                          ),
                          const SizedBox(height: 12),
                        ],
                        MfRouteMap(
                          accent: MfColors.ride,
                          pickup: pickup == null ? null : LatLng(pickup.lat, pickup.lng),
                          drop: drop == null ? null : LatLng(drop.lat, drop.lng),
                          geometry: route?.geometry ?? const <List<double>>[],
                          emptyLabel: state.t('routeMapHint'),
                        ),
                        const SizedBox(height: 12),
                        MfRoutePickers(
                          pickup: pickup,
                          drop: drop,
                          pickupLabel: state.t('pickupLabel'),
                          dropLabel: state.t('dropLabel'),
                          isBn: isBn,
                          accent: MfColors.ride,
                          swapTooltip: state.t('swap'),
                          onPickPickup: () => _openPicker(pickup: true),
                          onPickDrop: () => _openPicker(pickup: false),
                          onSwap: _swap,
                        ),
                        const SizedBox(height: 12),
                        if (sameArea)
                          MfNoticeBanner(
                            message: state.t('rideSameArea'),
                            icon: Icons.error_outline_rounded,
                            color: MfColors.danger,
                          )
                        else if (!both)
                          MfNoticeBanner(
                            message: state.t('chooseDestHint'),
                            icon: Icons.route_rounded,
                            color: MfColors.ride,
                          ),
                        if (_loading) ...[
                          if (both) const SizedBox(height: 12),
                          MfEstimateLoading(label: state.t('calculating'), accent: MfColors.ride),
                        ],
                        if (_error != null) ...[
                          const SizedBox(height: 12),
                          MfNoticeBanner(
                            message: _error!,
                            icon: Icons.wifi_off_rounded,
                            color: MfColors.danger,
                            actionLabel: state.t('retry'),
                            onAction: _estimate,
                          ),
                        ],
                        const SizedBox(height: 18),
                        MfSectionHeader(title: state.t('vehicleLabel')),
                        const SizedBox(height: 10),
                        // IntrinsicHeight gives the Row a bounded cross axis inside the
                        // scroll view; a bare stretch Row here has no height and renders nothing.
                        IntrinsicHeight(
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              for (var i = 0; i < _vehicles(state).length; i++) ...[
                                if (i > 0) const SizedBox(width: 10),
                                Expanded(
                                  child: _VehicleCard(
                                    vehicle: _vehicles(state)[i],
                                    selected: _vehicles(state)[i].id == (vehicle?.id ?? _vehicleId),
                                    isBn: isBn,
                                    km: km,
                                    onTap: () => setState(() => _vehicleId = _vehicles(state)[i].id),
                                    strings: state.t,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(height: 18),
                        if (route != null && km != null && vehicle != null && fare != null)
                          MfEstimateCard(
                            accent: MfColors.ride,
                            totalLabel: state.t('estFare'),
                            total: moneyFor(isBn, fare),
                            distance: kmFor(isBn, km),
                            time: minFor(isBn, minutes ?? 0),
                            baseLabel: state.t('baseFare'),
                            baseValue: moneyFor(isBn, vehicle.base),
                            distanceLabel:
                                '${state.t('distanceFare')} (${kmFor(isBn, km)} × ${moneyFor(isBn, vehicle.perKm)})',
                            distanceValue: moneyFor(isBn, fare - vehicle.base),
                            note: state.t('fareNote'),
                          ),
                        const SizedBox(height: 8),
                        Center(
                          child: TextButton.icon(
                            onPressed: () => _openHistory(context),
                            icon: const Icon(Icons.history_rounded, size: 18),
                            label: Text(state.t('rideHistory')),
                          ),
                        ),
                        const SizedBox(height: 20),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          MfBookingBar(
            label: state.t('estFare'),
            value: fare == null ? '—' : moneyFor(isBn, fare),
            actionLabel: state.t('bookRide'),
            icon: Icons.two_wheeler_rounded,
            accent: MfColors.ride,
            onAction: fare == null || _creating ? null : () => _book(state, vehicle, route, fare, isBn),
          ),
        ],
      ),
    );
  }

  Future<void> _openHistory(BuildContext context) async {
    await showMfBookingHistorySheet(context, kind: 'ride', accent: MfColors.ride);
    if (mounted) await _resumeActive();
  }
}

class _VehicleCard extends StatelessWidget {
  const _VehicleCard({
    required this.vehicle,
    required this.selected,
    required this.isBn,
    required this.km,
    required this.onTap,
    required this.strings,
  });

  final MfVehicle vehicle;
  final bool selected;
  final bool isBn;
  final double? km;
  final VoidCallback onTap;
  final String Function(String key) strings;

  @override
  Widget build(BuildContext context) {
    final fare = km == null ? null : mfRideFare(base: vehicle.base, perKm: vehicle.perKm, km: km!);
    return Semantics(
      button: true,
      selected: selected,
      label: vehicle.label(isBn),
      child: Material(
        color: selected ? MfColors.ride.withValues(alpha: context.isDark ? 0.24 : 0.08) : context.mfSurface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(MfRadii.l),
          side: BorderSide(color: selected ? MfColors.ride : context.mfLine, width: selected ? 2 : 1.1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(8, 12, 8, 10),
            child: Column(
              children: [
                Text(vehicle.emoji, style: const TextStyle(fontSize: 28, height: 1.1)),
                const SizedBox(height: 4),
                Text(
                  vehicle.label(isBn),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.titleMedium?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 2),
                Text(
                  '${digitsFor(isBn, vehicle.seats)} ${strings('seatsLabel')}',
                  maxLines: 1,
                  style: context.mfText.labelSmall?.copyWith(fontSize: 10.5),
                ),
                const SizedBox(height: 6),
                Text(
                  vehicle.tag(isBn),
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.bodySmall?.copyWith(fontSize: 10, height: 1.25, color: context.mfMuted),
                ),
                const SizedBox(height: 6),
                Text(
                  fare == null ? '—' : moneyFor(isBn, fare),
                  maxLines: 1,
                  style: context.mfText.titleSmall?.copyWith(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: selected ? MfColors.ride : context.mfInk,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
