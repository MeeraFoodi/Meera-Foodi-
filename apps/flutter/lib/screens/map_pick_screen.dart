import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/bd_locations.dart';
import '../core/app_state.dart';
import '../core/catalog.dart';
import '../core/geo.dart';
import '../core/location.dart';
import '../core/place.dart';
import '../widgets/area_picker.dart';
import '../widgets/mf_map.dart';

/// Result of the map picker: exact point, reverse-geocoded place and the
/// nearest catalogue area (used for delivery-area grouping).
class MfMapPick {
  const MfMapPick({required this.lat, required this.lng, required this.place, required this.nearest});

  final double lat;
  final double lng;
  final MfPlace place;
  final MfArea? nearest;
}

/// Full-screen "move the map under the pin" picker used from the location
/// setup screen and from Profile → Area & address. Works anywhere in
/// Bangladesh; the pinned point is reverse-geocoded to a readable address.
class MapPickScreen extends StatefulWidget {
  const MapPickScreen({
    super.key,
    this.initialLat,
    this.initialLng,
    this.accent = MfColors.brand,
    this.title,
  });

  final double? initialLat;
  final double? initialLng;
  final Color accent;

  /// Header label; defaults to the address-picking hint.
  final String? title;

  @override
  State<MapPickScreen> createState() => _MapPickScreenState();
}

class _MapPickScreenState extends State<MapPickScreen> with WidgetsBindingObserver {
  final MapController _controller = MapController();
  late LatLng _center = LatLng(widget.initialLat ?? kDhakaLat, widget.initialLng ?? kDhakaLng);
  bool _locating = false;
  bool _confirming = false;
  bool _lookingUp = false;
  String? _notice;
  MfLocateStatus? _gpsIssue;
  Timer? _debounce;
  int _seq = 0;
  MfPlace? _reverse;
  LatLng? _reverseAt;
  BdLocations? _bd;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    BdLocations.load().then((loc) {
      if (mounted) setState(() => _bd = loc);
    }).catchError((_) {});
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeAskLocationOnOpen());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _debounce?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState lifecycle) {
    if (lifecycle == AppLifecycleState.resumed && _gpsIssue != null) {
      unawaited(_recheckGps());
    }
  }

  String _noticeForGpsIssue(AppState state, MfLocateStatus status) => switch (status) {
        MfLocateStatus.serviceOff => state.t('gpsOff'),
        MfLocateStatus.denied => state.t('gpsDenied'),
        MfLocateStatus.deniedForever => state.t('gpsDeniedForever'),
        _ => state.t('gpsFailed'),
      };

  Future<void> _maybeAskLocationOnOpen() async {
    if (!mounted) return;
    final state = AppScope.read(context);
    if (state.locationPromptAsked) return;
    await state.markLocationPromptAsked();
    if (!mounted) return;
    final res = await MfLocator.ensurePermission();
    if (!mounted || res == MfLocateStatus.ok) return;
    setState(() {
      _gpsIssue = res;
      _notice = _noticeForGpsIssue(state, res);
    });
  }

  Future<void> _recheckGps() async {
    final res = await MfLocator.ensurePermission(request: false);
    if (!mounted) return;
    if (res == MfLocateStatus.ok) {
      if (_gpsIssue != null) {
        setState(() {
          _gpsIssue = null;
          _notice = null;
        });
      }
    } else if (_gpsIssue != null) {
      final state = AppScope.read(context);
      setState(() {
        _gpsIssue = res;
        _notice = _noticeForGpsIssue(state, res);
      });
    }
  }

  Future<void> _openGpsSettings() async {
    if (_gpsIssue == MfLocateStatus.serviceOff) {
      await MfLocator.openLocationSettings();
    } else {
      await MfLocator.openAppSettings();
    }
  }

  void _onCenterChanged(LatLng c) {
    if (c == _center) return;
    setState(() {
      _center = c;
      _notice = null;
      _gpsIssue = null;
    });
    _debounce?.cancel();
    _seq++; // invalidate any reverse lookup still in flight for the old pin
    _debounce = Timer(const Duration(milliseconds: 320), () => _lookup(c));
  }

  Future<void> _lookup(LatLng c) async {
    final state = AppScope.read(context);
    if (!mfInsideBangladesh(c.latitude, c.longitude)) {
      _seq++;
      if (mounted) {
        setState(() {
          _lookingUp = false;
          _reverse = null;
          _reverseAt = null;
        });
      }
      return;
    }
    final seq = ++_seq;
    if (mounted) setState(() => _lookingUp = true);
    final rev = await state.api.reverseGeocode(c.latitude, c.longitude).timeout(
          const Duration(seconds: 8),
          onTimeout: () => null,
        );
    if (!mounted || seq != _seq) return;
    setState(() {
      _lookingUp = false;
      _reverse = rev;
      _reverseAt = c;
    });
  }

  Future<void> _useGps() async {
    if (_locating) return;
    final state = AppScope.read(context);
    setState(() {
      _locating = true;
      _notice = null;
      _gpsIssue = null;
    });
    final fix = await MfLocator.currentPosition();
    if (!mounted) return;
    setState(() => _locating = false);
    switch (fix.status) {
      case MfLocateStatus.ok:
        final lat = fix.position!.latitude;
        final lng = fix.position!.longitude;
        if (!mfInsideBangladesh(lat, lng)) {
          setState(() => _notice = state.t('gpsOutsideBangladesh'));
          return;
        }
        final p = LatLng(lat, lng);
        _controller.move(p, 16);
        _onCenterChanged(p);
        _debounce?.cancel();
        _lookup(p);
      case MfLocateStatus.serviceOff:
      case MfLocateStatus.denied:
      case MfLocateStatus.deniedForever:
      case MfLocateStatus.failed:
        setState(() {
          _gpsIssue = fix.status;
          _notice = _noticeForGpsIssue(state, fix.status);
        });
    }
  }

  Future<void> _searchPlace() async {
    final state = AppScope.read(context);
    final picked = await pickMfPlace(
      context,
      selected: _reverse,
      title: state.t('selectPlaceTitle'),
      accent: widget.accent,
      nearLat: _center.latitude,
      nearLng: _center.longitude,
    );
    if (picked == null || !mounted) return;
    final p = LatLng(picked.lat, picked.lng);
    final nearest = mfNearestArea(state.catalog.areas, picked.lat, picked.lng);
    _controller.move(p, 16);
    _debounce?.cancel();
    _seq++;
    if (!mounted) return;
    setState(() {
      _center = p;
      _notice = null;
      _gpsIssue = null;
      _lookingUp = false;
      _reverse = picked.copyWith(areaId: nearest?.id, source: 'map');
      _reverseAt = p;
    });
  }

  Future<void> _confirm() async {
    if (_confirming) return;
    final state = AppScope.read(context);
    final c = _center;
    if (!mfInsideBangladesh(c.latitude, c.longitude)) return;
    final nearest = mfNearestArea(state.catalog.areas, c.latitude, c.longitude);
    var rev = _reverseAt == c ? _reverse : null;
    if (rev == null) {
      setState(() => _confirming = true);
      try {
        rev = await state.api.reverseGeocode(c.latitude, c.longitude).timeout(
              const Duration(seconds: 6),
              onTimeout: () => null,
            );
      } catch (_) {
        rev = null;
      }
      if (!mounted) return;
      setState(() => _confirming = false);
    }
    final bdNear = _bd?.nearest(c.latitude, c.longitude, isBn: state.isBn);
    final place = rev != null
        ? rev.copyWith(areaId: nearest?.id, source: 'map')
        : MfPlace(
            name: bdNear?.name ?? nearest?.label(state.isBn) ?? state.t('droppedPin'),
            label: bdNear != null
                ? '${bdNear.label} · ${mfFormatLatLng(c.latitude, c.longitude)}'
                : '${state.t('droppedPin')}, ${mfFormatLatLng(c.latitude, c.longitude)}',
            lat: c.latitude,
            lng: c.longitude,
            kind: bdNear?.kind ?? 'place',
            areaId: nearest?.id,
            source: 'map',
          );
    if (!mounted) return;
    Navigator.of(context).pop(MfMapPick(lat: c.latitude, lng: c.longitude, place: place, nearest: nearest));
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final areas = state.catalog.areas;
    final nearest = mfNearestArea(areas, _center.latitude, _center.longitude);
    final inside = mfInsideBangladesh(_center.latitude, _center.longitude);
    final accent = widget.accent;
    final fresh = _reverseAt == _center ? _reverse : null;
    final revLabel = fresh == null ? '' : fresh.label;
    final bdNear = inside ? _bd?.nearest(_center.latitude, _center.longitude, isBn: isBn) : null;
    final headTitle = fresh != null && fresh.name.isNotEmpty
        ? fresh.name
        : (bdNear?.name ?? (nearest == null ? state.t('droppedPin') : nearest.label(isBn)));
    final nearLabel = bdNear?.label ?? nearest?.label(isBn);
    final subLine = !inside
        ? state.t('outsideBangladesh')
        : (_lookingUp
            ? state.t('reverseLookingUp')
            : (revLabel.isNotEmpty
                ? revLabel
                : (nearLabel == null
                    ? mfFormatLatLng(_center.latitude, _center.longitude)
                    : '${state.t('nearestArea')}: $nearLabel · ${mfFormatLatLng(_center.latitude, _center.longitude)}')));

    return Scaffold(
      body: Stack(
        children: [
          Positioned.fill(
            child: MfPickMap(
              initial: _center,
              controller: _controller,
              accent: accent,
              initialZoom: widget.initialLat != null ? 15.5 : 12.2,
              onCenterChanged: _onCenterChanged,
            ),
          ),
          Positioned(
            top: MediaQuery.paddingOf(context).top + 10,
            left: 12,
            right: 12,
            child: Row(
              children: [
                MfIconButton(
                  icon: Icons.arrow_back_rounded,
                  background: context.mfSurface,
                  foreground: context.mfInk,
                  size: 44,
                  tooltip: state.t('back'),
                  onPressed: () => Navigator.of(context).pop(),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(
                      color: context.mfSurface,
                      borderRadius: BorderRadius.circular(MfRadii.pill),
                      boxShadow: MfShadows.card(Theme.of(context).brightness),
                    ),
                    child: Text(
                      widget.title ?? state.t('mapPickTitle'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleMedium?.copyWith(fontSize: 14.5),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                MfIconButton(
                  icon: Icons.search_rounded,
                  background: context.mfSurface,
                  foreground: accent,
                  size: 44,
                  tooltip: state.t('searchTitle'),
                  onPressed: _searchPlace,
                ),
              ],
            ),
          ),
          Positioned(
            right: 12,
            bottom: 206,
            child: FloatingActionButton.small(
              heroTag: 'mf-gps',
              backgroundColor: context.mfSurface,
              foregroundColor: accent,
              elevation: 2,
              tooltip: state.t('useMyLocation'),
              onPressed: _useGps,
              child: _locating
                  ? SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: accent))
                  : const Icon(Icons.my_location_rounded),
            ),
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: Container(
              decoration: BoxDecoration(
                color: context.mfSurface,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                boxShadow: MfShadows.floating(Theme.of(context).brightness),
              ),
              child: SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(color: accent.withValues(alpha: 0.12), shape: BoxShape.circle),
                            child: Icon(Icons.location_on_rounded, color: accent, size: 22),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  headTitle,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: context.mfText.titleMedium?.copyWith(fontSize: 16, fontWeight: FontWeight.w700),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  subLine,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: context.mfText.bodySmall?.copyWith(
                                    fontSize: 12,
                                    color: inside ? context.mfMuted : MfColors.danger,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      if (_notice != null) ...[
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: Text(_notice!, style: context.mfText.bodySmall?.copyWith(color: MfColors.danger, fontSize: 12.5)),
                            ),
                            if (_gpsIssue != null)
                              TextButton(
                                onPressed: _openGpsSettings,
                                style: TextButton.styleFrom(
                                  padding: const EdgeInsets.symmetric(horizontal: 8),
                                  minimumSize: const Size(40, 32),
                                  visualDensity: VisualDensity.compact,
                                ),
                                child: Text(state.t('openSettings'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                              ),
                          ],
                        ),
                      ],
                      const SizedBox(height: 12),
                      MfButton(
                        label: state.t('confirmLocation'),
                        icon: Icons.check_rounded,
                        color: accent,
                        loading: _confirming,
                        onPressed: !inside || _confirming ? null : _confirm,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
