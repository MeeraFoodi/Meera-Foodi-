import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:meera_ui/meera_ui.dart';

import '../core/geo.dart';

const String kOsmTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const String kMfUserAgent = 'xyz.meerafoodi.app';

/// Shared OpenStreetMap tile layer (same tiles the website's MapLibre tracker uses).
///
/// Stateful on purpose: one [NetworkTileProvider] (and its HTTP client +
/// on-disk bucket cache) lives as long as the map, instead of creating a new
/// client on every parent rebuild. Tiles are cached on disk for 7 days (up to
/// 300 MB), pre-fetched one ring outside the viewport and shown instantly once
/// decoded so maps feel fast on repeat opens and while panning.
class MfTileLayer extends StatefulWidget {
  const MfTileLayer({super.key});

  @override
  State<MfTileLayer> createState() => _MfTileLayerState();
}

class _MfTileLayerState extends State<MfTileLayer> {
  late final TileProvider _provider = NetworkTileProvider(
    cachingProvider: BuiltInMapCachingProvider.getOrCreateInstance(
      maxCacheSize: 300 * 1024 * 1024,
      overrideFreshAge: const Duration(days: 7),
    ),
    abortObsoleteRequests: true,
  );

  @override
  Widget build(BuildContext context) {
    return TileLayer(
      urlTemplate: kOsmTileUrl,
      userAgentPackageName: kMfUserAgent,
      maxZoom: 19,
      tileProvider: _provider,
      panBuffer: 1,
      keepBuffer: 2,
      tileDisplay: const TileDisplay.instantaneous(),
      evictErrorTileStrategy: EvictErrorTileStrategy.notVisible,
      tileBuilder: context.isDark ? _darkTileBuilder : null,
    );
  }
}

Widget _darkTileBuilder(BuildContext context, Widget tileWidget, TileImage tile) => ColorFiltered(
      colorFilter: const ColorFilter.matrix(<double>[
        -0.85, 0, 0, 0, 235, //
        0, -0.85, 0, 0, 235, //
        0, 0, -0.85, 0, 235, //
        0, 0, 0, 1, 0, //
      ]),
      child: tileWidget,
    );

/// Small OSM attribution chip (required by the OpenStreetMap tile usage policy).
class MfOsmCredit extends StatelessWidget {
  const MfOsmCredit({super.key});

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: context.mfSurface.withValues(alpha: 0.88),
        borderRadius: BorderRadius.circular(MfRadii.pill),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        child: Text(
          '© OpenStreetMap',
          style: context.mfText.labelSmall?.copyWith(fontSize: 9.5, color: context.mfMuted),
        ),
      ),
    );
  }
}

/// Round pin used for pickup / drop markers.
class MfMapPin extends StatelessWidget {
  const MfMapPin({super.key, required this.color, required this.icon, this.size = 34});

  final Color color;
  final IconData icon;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: color,
        shape: BoxShape.circle,
        border: Border.all(color: Colors.white, width: 2.5),
        boxShadow: [BoxShadow(color: color.withValues(alpha: 0.35), blurRadius: 10, offset: const Offset(0, 4))],
      ),
      child: Icon(icon, color: Colors.white, size: size * 0.52),
    );
  }
}

/// Route preview for Ride and Parcel: pickup + drop pins and the real road
/// polyline from the Worker `/v1/route` geometry. Non-interactive (the page
/// scrolls), tap opens nothing — it is a preview, not a picker.
class MfRouteMap extends StatefulWidget {
  const MfRouteMap({
    super.key,
    required this.accent,
    this.pickup,
    this.drop,
    this.geometry = const <List<double>>[],
    this.height = 190,
    this.emptyLabel,
  });

  final Color accent;
  final LatLng? pickup;
  final LatLng? drop;
  final List<List<double>> geometry;
  final double height;
  final String? emptyLabel;

  @override
  State<MfRouteMap> createState() => _MfRouteMapState();
}

class _MfRouteMapState extends State<MfRouteMap> {
  final MapController _controller = MapController();
  bool _ready = false;

  @override
  void didUpdateWidget(covariant MfRouteMap old) {
    super.didUpdateWidget(old);
    if (old.pickup != widget.pickup || old.drop != widget.drop || old.geometry.length != widget.geometry.length) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _fit());
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  List<LatLng> get _line => widget.geometry.map((p) => LatLng(p[0], p[1])).toList(growable: false);

  void _fit() {
    if (!_ready || !mounted) return;
    final pts = <LatLng>[
      if (widget.pickup != null) widget.pickup!,
      if (widget.drop != null) widget.drop!,
      ..._line,
    ];
    if (pts.isEmpty) {
      _controller.move(const LatLng(kDhakaLat, kDhakaLng), 11.2);
      return;
    }
    if (pts.length == 1) {
      _controller.move(pts.first, 13.5);
      return;
    }
    _controller.fitCamera(
      CameraFit.bounds(
        bounds: LatLngBounds.fromPoints(pts),
        padding: const EdgeInsets.fromLTRB(36, 36, 36, 36),
        maxZoom: 15,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final line = _line;
    final showEmpty = widget.pickup == null && widget.drop == null;
    return ClipRRect(
      borderRadius: BorderRadius.circular(MfRadii.xl),
      child: SizedBox(
        height: widget.height,
        child: Stack(
          children: [
            Positioned.fill(
              child: RepaintBoundary(
                child: FlutterMap(
                  mapController: _controller,
                  options: MapOptions(
                    initialCenter: widget.pickup ?? widget.drop ?? const LatLng(kDhakaLat, kDhakaLng),
                    initialZoom: widget.pickup != null || widget.drop != null ? 13 : 11.2,
                    interactionOptions: const InteractionOptions(flags: InteractiveFlag.none),
                    backgroundColor: context.mfSurface2,
                    onMapReady: () {
                      _ready = true;
                      _fit();
                    },
                  ),
                  children: [
                    const MfTileLayer(),
                    if (line.length >= 2)
                      PolylineLayer(
                        polylines: [
                          Polyline(points: line, strokeWidth: 7, color: Colors.white.withValues(alpha: 0.9)),
                          Polyline(points: line, strokeWidth: 4, color: widget.accent),
                        ],
                      ),
                    MarkerLayer(
                      markers: [
                        if (widget.pickup != null)
                          Marker(
                            point: widget.pickup!,
                            width: 36,
                            height: 36,
                            child: MfMapPin(color: widget.accent, icon: Icons.my_location_rounded),
                          ),
                        if (widget.drop != null)
                          Marker(
                            point: widget.drop!,
                            width: 36,
                            height: 36,
                            child: const MfMapPin(color: MfColors.danger, icon: Icons.location_on_rounded),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            if (showEmpty && widget.emptyLabel != null)
              Positioned(
                left: 12,
                right: 12,
                top: 12,
                child: Center(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: context.mfSurface.withValues(alpha: 0.94),
                      borderRadius: BorderRadius.circular(MfRadii.pill),
                      border: Border.all(color: context.mfLine),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                      child: Text(
                        widget.emptyLabel!,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        textAlign: TextAlign.center,
                        style: context.mfText.labelMedium?.copyWith(fontSize: 12, color: context.mfInkSoft),
                      ),
                    ),
                  ),
                ),
              ),
            const Positioned(left: 8, bottom: 8, child: MfOsmCredit()),
          ],
        ),
      ),
    );
  }
}

/// Interactive "drag the map under the pin" picker. Reports the camera centre
/// when the user stops moving the map (never on every drag frame, so the
/// parent page does not rebuild while panning).
class MfPickMap extends StatefulWidget {
  const MfPickMap({
    super.key,
    required this.initial,
    required this.onCenterChanged,
    this.accent = MfColors.brand,
    this.controller,
    this.initialZoom = 14.5,
  });

  final LatLng initial;
  final ValueChanged<LatLng> onCenterChanged;
  final Color accent;
  final MapController? controller;
  final double initialZoom;

  @override
  State<MfPickMap> createState() => _MfPickMapState();
}

class _MfPickMapState extends State<MfPickMap> {
  late final MapController _controller = widget.controller ?? MapController();
  final ValueNotifier<bool> _moving = ValueNotifier<bool>(false);

  @override
  void dispose() {
    if (widget.controller == null) _controller.dispose();
    _moving.dispose();
    super.dispose();
  }

  void _setMoving(bool value) {
    if (_moving.value != value) _moving.value = value;
  }

  void _reportCenter() {
    _setMoving(false);
    widget.onCenterChanged(_controller.camera.center);
  }

  void _onMapEvent(MapEvent event) {
    if (event is MapEventMoveEnd ||
        event is MapEventFlingAnimationEnd ||
        event is MapEventDoubleTapZoomEnd) {
      _reportCenter();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        Positioned.fill(
          child: FlutterMap(
            mapController: _controller,
            options: MapOptions(
              initialCenter: widget.initial,
              initialZoom: widget.initialZoom,
              minZoom: 9,
              maxZoom: 19,
              backgroundColor: context.mfSurface2,
              interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
              onPositionChanged: (camera, hasGesture) {
                if (hasGesture) _setMoving(true);
              },
              onMapEvent: _onMapEvent,
            ),
            children: const [MfTileLayer()],
          ),
        ),
        IgnorePointer(
          child: Center(
            child: ValueListenableBuilder<bool>(
              valueListenable: _moving,
              builder: (context, moving, _) => AnimatedSlide(
                duration: MfDurations.fast,
                offset: moving ? const Offset(0, -0.18) : Offset.zero,
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 42),
                  child: Icon(Icons.location_on_rounded, size: 46, color: widget.accent, shadows: const [
                    Shadow(color: Color(0x55000000), blurRadius: 8, offset: Offset(0, 3)),
                  ]),
                ),
              ),
            ),
          ),
        ),
        IgnorePointer(
          child: Center(
            child: Container(
              width: 10,
              height: 4,
              decoration: BoxDecoration(color: const Color(0x66000000), borderRadius: BorderRadius.circular(4)),
            ),
          ),
        ),
        const Positioned(left: 10, bottom: 10, child: MfOsmCredit()),
      ],
    );
  }
}
