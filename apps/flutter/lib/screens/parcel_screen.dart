import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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

/// Parcel module: choose parcel type, pickup and delivery places, optionally
/// leave the receiver's phone, see distance + cost from the Worker route API
/// and create a live parcel booking (`POST /v1/bookings`) tracked on the map
/// in [BookingTrackScreen]. An unfinished booking on this device is shown as
/// a resume card at the top.
class ParcelScreen extends StatefulWidget {
  const ParcelScreen({super.key});

  @override
  State<ParcelScreen> createState() => _ParcelScreenState();
}

class _ParcelScreenState extends State<ParcelScreen> {
  final TextEditingController _receiver = TextEditingController();
  MfPlace? _from;
  MfPlace? _to;
  String _typeId = 'document';
  RouteEstimate? _route;
  bool _loading = false;
  String? _error;
  String? _receiverError;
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
    _from = state.startPlace;
    if (state.catalog.parcelTypes.isNotEmpty) {
      _typeId = state.catalog.parcelTypes.first.id;
    }
    _resumeActive();
  }

  @override
  void dispose() {
    _receiver.dispose();
    super.dispose();
  }

  Future<void> _resumeActive() async {
    final state = AppScope.read(context);
    final id = state.activeBookingId('parcel');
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
    await pushScreen<void>(context, BookingTrackScreen(bookingId: id, kind: 'parcel'));
    if (!mounted) return;
    await _resumeActive();
  }

  MfParcelType _typeOf(AppState state) {
    for (final t in state.catalog.parcelTypes) {
      if (t.id == _typeId) return t;
    }
    return state.catalog.parcelTypes.isEmpty
        ? const MfParcelType(id: 'other', bn: 'পার্সেল', en: 'Parcel', emoji: '📦', base: 85, descBn: '', descEn: '')
        : state.catalog.parcelTypes.first;
  }

  Future<MfPlace?> _pickPlace({required bool from}) async {
    final state = AppScope.read(context);
    final start = state.startPlace;
    final current = from ? _from : _to;
    final title = state.t(from ? 'parcelFrom' : 'parcelTo');
    final res = await pickMfPlaceResult(
      context,
      selected: current,
      title: title,
      accent: MfColors.parcel,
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
        accent: MfColors.parcel,
        title: '${state.t('mapPickPinTitle')} · $title',
      ),
    );
    return picked?.place;
  }

  Future<void> _openPicker({required bool from}) async {
    final picked = await _pickPlace(from: from);
    if (picked == null || !mounted) return;
    setState(() {
      if (from) {
        _from = picked;
      } else {
        _to = picked;
      }
    });
    _estimate();
  }

  void _swap() {
    setState(() {
      final tmp = _from;
      _from = _to;
      _to = tmp;
    });
    _estimate();
  }

  Future<void> _estimate() async {
    final state = AppScope.read(context);
    final from = _from;
    final to = _to;
    final seq = ++_seq;
    if (from == null || to == null || from.samePoint(to)) {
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
        fromLat: from.lat,
        fromLng: from.lng,
        toLat: to.lat,
        toLng: to.lng,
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

  static bool _validOptionalPhone(String raw) {
    final value = raw.replaceAll(RegExp(r'[\s\-()]'), '');
    if (value.isEmpty) return true;
    var digits = value;
    if (digits.startsWith('+88')) digits = digits.substring(3);
    if (digits.startsWith('88') && digits.length == 13) digits = digits.substring(2);
    return RegExp(r'^01[3-9]\d{8}$').hasMatch(digits);
  }

  Future<void> _book(AppState state, MfParcelType type, double? km, int? minutes, RouteEstimate? route, int? fare, bool isBn) async {
    final from = _from;
    final to = _to;
    if (_creating || from == null || to == null || route == null || km == null || fare == null) return;
    final trimmed = _receiver.text.trim();
    if (!_validOptionalPhone(trimmed)) {
      setState(() => _receiverError = state.t('invalidPhone'));
      return;
    }
    setState(() => _receiverError = null);
    final contact = await showMfBookingConfirmSheet(
      context,
      kind: 'parcel',
      serviceLabel: type.label(isBn),
      pickupText: from.title(state.catalog, isBn: isBn),
      dropText: to.title(state.catalog, isBn: isBn),
      fareText: moneyFor(isBn, fare),
      metaText: '${kmFor(isBn, km)} · ${minFor(isBn, minutes ?? 0)}',
      accent: MfColors.parcel,
    );
    if (contact == null || !mounted) return;
    final note = (trimmed.isEmpty ? contact.note : '${contact.note} · Receiver: $trimmed').trim();
    setState(() => _creating = true);
    try {
      final booking = await state.api.createBooking(
        kind: 'parcel',
        service: type.id,
        pickup: from,
        drop: to,
        distanceM: route.distanceM,
        durationS: route.durationS,
        customerName: contact.name,
        customerPhone: contact.phone,
        note: note,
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
      await pushScreen<void>(context, BookingTrackScreen(bookingId: booking.id, kind: 'parcel'));
      if (!mounted) return;
      await _resumeActive();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _creating = false);
      showMfToast(context, bookingErrorText(state, e), tone: MfToastTone.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final from = _from;
    final to = _to;
    final type = _typeOf(state);
    final sameArea = from != null && to != null && from.samePoint(to);
    final both = from != null && to != null && !sameArea;
    final route = _route;
    final km = route == null ? null : mfRoundKm(route.km);
    final fare = (route != null && km != null) ? mfParcelFare(base: type.base, km: km) : null;
    final routeMin = route?.minutes ?? 0;
    final minutes = (route != null && km != null)
        ? (routeMin > 0 ? routeMin : mfFallbackParcelMinutes(km))
        : null;
    final types = state.catalog.parcelTypes;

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
                    title: state.t('parcelTitle'),
                    subtitle: state.t('parcelSub'),
                    accent: MfColors.parcel,
                    trailing: MfIconButton(
                      icon: Icons.history_rounded,
                      foreground: Colors.white,
                      background: Colors.white.withValues(alpha: 0.16),
                      tooltip: state.t('parcelHistory'),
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
                            fallbackKind: 'parcel',
                            accent: MfColors.parcel,
                            onOpen: _openTrack,
                          ),
                          const SizedBox(height: 12),
                        ],
                        MfRouteMap(
                          accent: MfColors.parcel,
                          pickup: from == null ? null : LatLng(from.lat, from.lng),
                          drop: to == null ? null : LatLng(to.lat, to.lng),
                          geometry: _route?.geometry ?? const <List<double>>[],
                          emptyLabel: state.t('routeMapHint'),
                        ),
                        const SizedBox(height: 12),
                        MfRoutePickers(
                          pickup: from,
                          drop: to,
                          pickupLabel: state.t('parcelFrom'),
                          dropLabel: state.t('parcelTo'),
                          isBn: isBn,
                          accent: MfColors.parcel,
                          swapTooltip: state.t('swap'),
                          onPickPickup: () => _openPicker(from: true),
                          onPickDrop: () => _openPicker(from: false),
                          onSwap: _swap,
                          pickupIcon: Icons.inventory_2_outlined,
                          dropIcon: Icons.location_on_rounded,
                        ),
                        const SizedBox(height: 18),
                        MfSectionHeader(title: state.t('parcelType')),
                        const SizedBox(height: 10),
                        LayoutBuilder(
                          builder: (context, constraints) {
                            const gap = 10.0;
                            final width = (constraints.maxWidth - gap) / 2;
                            return Wrap(
                              spacing: gap,
                              runSpacing: gap,
                              children: [
                                for (final t in types)
                                  SizedBox(
                                    width: width,
                                    child: _ParcelTypeCard(
                                      type: t,
                                      selected: t.id == _typeId,
                                      isBn: isBn,
                                      onTap: () => setState(() => _typeId = t.id),
                                    ),
                                  ),
                              ],
                            );
                          },
                        ),
                        const SizedBox(height: 18),
                        MfTextField(
                          controller: _receiver,
                          label: state.t('receiverLabel'),
                          hint: state.t('receiverHint'),
                          prefixIcon: Icons.phone_iphone_rounded,
                          keyboardType: TextInputType.phone,
                          maxLength: 16,
                          inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+\s\-]'))],
                          textInputAction: TextInputAction.done,
                          onChanged: (_) {
                            if (_receiverError != null) setState(() => _receiverError = null);
                          },
                        ),
                        if (_receiverError != null) ...[
                          const SizedBox(height: 8),
                          MfNoticeBanner(
                            message: _receiverError!,
                            icon: Icons.error_outline_rounded,
                            color: MfColors.danger,
                          ),
                        ],
                        const SizedBox(height: 14),
                        if (sameArea)
                          MfNoticeBanner(
                            message: state.t('rideSameArea'),
                            icon: Icons.error_outline_rounded,
                            color: MfColors.danger,
                          )
                        else if (!both)
                          MfNoticeBanner(
                            message: state.t('parcelChooseHint'),
                            icon: Icons.route_rounded,
                            color: MfColors.parcel,
                          ),
                        if (_loading) ...[
                          const SizedBox(height: 12),
                          MfEstimateLoading(label: state.t('calculating'), accent: MfColors.parcel),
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
                        if (route != null && km != null && fare != null) ...[
                          const SizedBox(height: 14),
                          MfEstimateCard(
                            accent: MfColors.parcel,
                            icon: Icons.inventory_2_rounded,
                            totalLabel: state.t('parcelEstimate'),
                            total: moneyFor(isBn, fare),
                            distance: kmFor(isBn, km),
                            time: minFor(isBn, minutes ?? 0),
                            baseLabel:
                                '${state.t('parcelBaseFare')} (${type.label(isBn)})',
                            baseValue: moneyFor(isBn, type.base),
                            distanceLabel:
                                '${state.t('parcelDistanceCharge')} (${kmFor(isBn, km)} × ${moneyFor(isBn, mfParcelPerKm)})',
                            distanceValue: moneyFor(isBn, fare - type.base),
                            note: state.t('parcelNote'),
                          ),
                        ],
                        const SizedBox(height: 8),
                        Center(
                          child: TextButton.icon(
                            onPressed: () => _openHistory(context),
                            icon: const Icon(Icons.history_rounded, size: 18),
                            label: Text(state.t('parcelHistory')),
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
            label: state.t('parcelEstimate'),
            value: fare == null ? '—' : moneyFor(isBn, fare),
            actionLabel: state.t('bookParcel'),
            icon: Icons.inventory_2_rounded,
            accent: MfColors.parcel,
            onAction: fare == null || _creating ? null : () => _book(state, type, km, minutes, route, fare, isBn),
          ),
        ],
      ),
    );
  }

  Future<void> _openHistory(BuildContext context) async {
    await showMfBookingHistorySheet(context, kind: 'parcel', accent: MfColors.parcel);
    if (mounted) await _resumeActive();
  }
}

class _ParcelTypeCard extends StatelessWidget {
  const _ParcelTypeCard({
    required this.type,
    required this.selected,
    required this.isBn,
    required this.onTap,
  });

  final MfParcelType type;
  final bool selected;
  final bool isBn;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      selected: selected,
      label: type.label(isBn),
      child: Material(
        color: selected ? MfColors.parcel.withValues(alpha: context.isDark ? 0.26 : 0.09) : context.mfSurface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(MfRadii.l),
          side: BorderSide(color: selected ? MfColors.parcel : context.mfLine, width: selected ? 2 : 1.1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(type.emoji, style: const TextStyle(fontSize: 22, height: 1.1)),
                    const Spacer(),
                    if (selected)
                      const Icon(Icons.check_circle_rounded, color: MfColors.parcel, size: 20),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  type.label(isBn),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.titleMedium?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 2),
                Text(
                  type.desc(isBn),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.bodySmall?.copyWith(fontSize: 11, height: 1.3, color: context.mfMuted),
                ),
                const SizedBox(height: 8),
                Text(
                  '${moneyFor(isBn, type.base)} +',
                  style: context.mfText.titleSmall?.copyWith(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    color: selected ? MfColors.parcel : context.mfInk,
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
