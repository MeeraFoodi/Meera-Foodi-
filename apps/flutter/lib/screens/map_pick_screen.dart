import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/catalog.dart';
import '../core/geo.dart';
import '../core/location.dart';
import '../widgets/mf_map.dart';

/// Result of the map picker: exact point + the nearest catalogue area.
class MfMapPick {
  const MfMapPick({required this.lat, required this.lng, required this.area});

  final double lat;
  final double lng;
  final MfArea area;
}

/// Full-screen "move the map under the pin" picker used from the location
/// setup screen and from Profile → Area & address.
class MapPickScreen extends StatefulWidget {
  const MapPickScreen({super.key, this.initialLat, this.initialLng, this.accent = MfColors.brand});

  final double? initialLat;
  final double? initialLng;
  final Color accent;

  @override
  State<MapPickScreen> createState() => _MapPickScreenState();
}

class _MapPickScreenState extends State<MapPickScreen> {
  final MapController _controller = MapController();
  late LatLng _center = LatLng(widget.initialLat ?? kDhakaLat, widget.initialLng ?? kDhakaLng);
  bool _locating = false;
  String? _notice;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _useGps() async {
    if (_locating) return;
    final state = AppScope.read(context);
    setState(() {
      _locating = true;
      _notice = null;
    });
    final fix = await MfLocator.currentPosition();
    if (!mounted) return;
    setState(() => _locating = false);
    switch (fix.status) {
      case MfLocateStatus.ok:
        final p = LatLng(fix.position!.latitude, fix.position!.longitude);
        _controller.move(p, 16);
        setState(() => _center = p);
      case MfLocateStatus.serviceOff:
        setState(() => _notice = state.t('gpsOff'));
      case MfLocateStatus.denied:
        setState(() => _notice = state.t('gpsDenied'));
      case MfLocateStatus.deniedForever:
        setState(() => _notice = state.t('gpsDeniedForever'));
      case MfLocateStatus.failed:
        setState(() => _notice = state.t('gpsFailed'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final areas = state.catalog.areas;
    final nearest = mfNearestArea(areas, _center.latitude, _center.longitude);
    final km = mfNearestAreaKm(areas, _center.latitude, _center.longitude);
    final inside = mfInsideServiceArea(_center.latitude, _center.longitude);
    final accent = widget.accent;

    return Scaffold(
      body: Stack(
        children: [
          Positioned.fill(
            child: MfPickMap(
              initial: _center,
              controller: _controller,
              accent: accent,
              initialZoom: widget.initialLat != null ? 15.5 : 12.2,
              onCenterChanged: (c) {
                if (c != _center) setState(() => _center = c);
              },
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
                      state.t('mapPickTitle'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleMedium?.copyWith(fontSize: 14.5),
                    ),
                  ),
                ),
              ],
            ),
          ),
          Positioned(
            right: 12,
            bottom: 196,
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
                                  nearest == null ? '—' : nearest.label(state.isBn),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: context.mfText.titleMedium?.copyWith(fontSize: 16, fontWeight: FontWeight.w700),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  inside
                                      ? '${state.t('nearestArea')} · ${mfFormatLatLng(_center.latitude, _center.longitude)}'
                                      : state.t('outsideService'),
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
                        Text(_notice!, style: context.mfText.bodySmall?.copyWith(color: MfColors.danger, fontSize: 12.5)),
                      ],
                      const SizedBox(height: 12),
                      MfButton(
                        label: state.t('confirmLocation'),
                        icon: Icons.check_rounded,
                        color: accent,
                        onPressed: nearest == null || !inside || km > 12
                            ? null
                            : () => Navigator.of(context).pop(
                                  MfMapPick(lat: _center.latitude, lng: _center.longitude, area: nearest),
                                ),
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
