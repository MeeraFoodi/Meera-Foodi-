import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:maplibre_gl/maplibre_gl.dart' as ml;
import 'package:meera_ui/meera_ui.dart';


/// OpenFreeMap free vector styles (https://openfreemap.org). Light uses the
/// Liberty style; dark uses OpenFreeMap's own dark style, which keeps the road,
/// area, mosque, school and market label layers (never an inverted raster).
const String kMapStyleLight = 'https://tiles.openfreemap.org/styles/liberty';
const String kMapStyleDark = 'https://tiles.openfreemap.org/styles/dark';
const String kMapAttribution = '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors';

/// Raster fallback tiles (used only when native MapLibre cannot run, e.g.
/// widget tests or a device where the vector style cannot load in time).
const String kOsmTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const String kMfUserAgent = 'xyz.meerafoodi.rider';

/// Whether the native MapLibre renderer should be used for maps.
///
/// Native MapLibre needs the Android/iOS plugin; widget tests run on the Dart
/// VM where no native view exists, so they (and any unsupported platform) use
/// the Rust-free flutter_map raster fallback instead.
bool mfNativeMapAvailable() {
  if (kIsWeb) return false;
  try {
    if (Platform.environment.containsKey('FLUTTER_TEST')) return false;
  } catch (_) {
    // Ignore: platform lookup can fail on unusual embedders.
  }
  return defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS;
}

String _hex(Color c) {
  final v = c.toARGB32() & 0xFFFFFF;
  return '#${v.toRadixString(16).padLeft(6, '0')}';
}

/// A road polyline drawn on a map (casing is added automatically).
class MfMapLine {
  const MfMapLine({required this.points, required this.color, this.width = 4});
  final List<LatLng> points;
  final Color color;
  final double width;
}

/// A round map marker (pickup, drop, rider, ...).
class MfMapMarker {
  const MfMapMarker({
    required this.point,
    required this.color,
    this.size = 34,
    this.icon = Icons.location_on_rounded,
    this.isRider = false,
  });
  final LatLng point;
  final Color color;
  final double size;
  final IconData icon;
  final bool isRider;
}

/// A small text label pinned next to a map point (e.g. "Store · name").
class MfMapLabel {
  const MfMapLabel({required this.point, required this.text, required this.color});
  final LatLng point;
  final String text;
  final Color color;
}

/// Controller used by screens to move / fit a map on either renderer.
class MfMapController {
  final MapController _fallback = MapController();
  ml.MapLibreMapController? _native;

  void _attachNative(ml.MapLibreMapController c) {
    _native = c;
  }

  void _detachNative(ml.MapLibreMapController c) {
    if (identical(_native, c)) _native = null;
  }

  MapController get _fallbackController => _fallback;

  Future<void> move(LatLng point, double zoom) async {
    final n = _native;
    if (n != null) {
      try {
        await n.animateCamera(ml.CameraUpdate.newLatLngZoom(ml.LatLng(point.latitude, point.longitude), zoom));
      } catch (_) {}
      return;
    }
    try {
      _fallback.move(point, zoom);
    } catch (_) {}
  }

  Future<void> fitPoints(
    List<LatLng> points, {
    EdgeInsets padding = const EdgeInsets.all(36),
    double maxZoom = 15.5,
  }) async {
    if (points.isEmpty) return;
    if (points.length == 1) {
      await move(points.first, 14);
      return;
    }
    final n = _native;
    if (n != null) {
      var minLat = points.first.latitude, maxLat = points.first.latitude;
      var minLng = points.first.longitude, maxLng = points.first.longitude;
      for (final p in points) {
        if (p.latitude < minLat) minLat = p.latitude;
        if (p.latitude > maxLat) maxLat = p.latitude;
        if (p.longitude < minLng) minLng = p.longitude;
        if (p.longitude > maxLng) maxLng = p.longitude;
      }
      try {
        await n.animateCamera(ml.CameraUpdate.newLatLngBounds(
          ml.LatLngBounds(
            southwest: ml.LatLng(minLat, minLng),
            northeast: ml.LatLng(maxLat, maxLng),
          ),
          left: padding.left,
          top: padding.top,
          right: padding.right,
          bottom: padding.bottom,
        ));
      } catch (_) {}
      return;
    }
    try {
      _fallback.fitCamera(CameraFit.bounds(
        bounds: LatLngBounds.fromPoints(points),
        padding: padding,
        maxZoom: maxZoom,
      ));
    } catch (_) {}
  }

  void dispose() {
    _native = null;
    try {
      _fallback.dispose();
    } catch (_) {}
  }
}

class _FallbackMap extends StatefulWidget {
  const _FallbackMap({required this.config, required this.controller});
  final MfMapView config;
  final MfMapController controller;

  @override
  State<_FallbackMap> createState() => _FallbackMapState();
}

class _FallbackMapState extends State<_FallbackMap> {
  MapController get _controller => widget.controller._fallbackController;
  MfMapView get _c => widget.config;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _c.onReady?.call();
      _fitIfNeeded(force: true);
    });
  }

  @override
  void didUpdateWidget(covariant _FallbackMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_c.fitKey != oldWidget.config.fitKey) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _fitIfNeeded();
      });
    }
  }

  bool _fitted = false;
  Object? _fitKey;

  void _fitIfNeeded({bool force = false}) {
    if (_c.fitPoints.isEmpty) return;
    if (!force && _fitted && _c.fitKey == _fitKey) return;
    _fitted = true;
    _fitKey = _c.fitKey;
    widget.controller.fitPoints(_c.fitPoints, padding: _c.fitPadding, maxZoom: _c.fitMaxZoom);
  }

  void _onEvent(MapEvent event) {
    if (event is MapEventMoveEnd ||
        event is MapEventFlingAnimationEnd ||
        event is MapEventDoubleTapZoomEnd) {
      _c.onCameraIdle?.call(_controller.camera.center);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lines = _c.lines;
    final markers = _c.markers;
    final labels = _c.labels;
    return FlutterMap(
      mapController: _controller,
      options: MapOptions(
        initialCenter: _c.initialCenter,
        initialZoom: _c.initialZoom,
        minZoom: _c.minZoom,
        maxZoom: _c.maxZoom,
        backgroundColor: context.mfSurface2,
        interactionOptions: InteractionOptions(
          flags: _c.interactive
              ? (InteractiveFlag.all & ~InteractiveFlag.rotate)
              : InteractiveFlag.none,
        ),
        onMapReady: () {
          _c.onReady?.call();
          _fitIfNeeded();
        },
        onPositionChanged: (camera, hasGesture) {
          if (hasGesture) _c.onCameraMoveStarted?.call();
        },
        onMapEvent: _onEvent,
      ),
      children: [
        const MfTileLayer(),
        if (lines.any((l) => l.points.length >= 2))
          PolylineLayer(
            polylines: [
              for (final l in lines.where((l) => l.points.length >= 2)) ...[
                Polyline(points: l.points, strokeWidth: l.width + 3, color: Colors.white.withValues(alpha: 0.9)),
                Polyline(points: l.points, strokeWidth: l.width, color: l.color),
              ],
            ],
          ),
        MarkerLayer(
          markers: [
            for (final m in markers)
              Marker(
                point: m.point,
                width: m.size + 2,
                height: m.size + 2,
                child: MfMapPin(color: m.color, icon: m.icon, size: m.size),
              ),
            for (final l in labels)
              Marker(
                point: l.point,
                width: 168,
                height: 44,
                alignment: Alignment.topCenter,
                child: _MfFallbackLabel(label: l),
              ),
          ],
        ),
      ],
    );
  }
}

class _MfFallbackLabel extends StatelessWidget {
  const _MfFallbackLabel({required this.label});
  final MfMapLabel label;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: Container(
        margin: const EdgeInsets.only(top: 2),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: label.color,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: Colors.white, width: 1.5),
          boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 6, offset: Offset(0, 2))],
        ),
        child: Text(
          label.text,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
        ),
      ),
    );
  }
}

/// Shared map canvas. Uses native MapLibre with OpenFreeMap Liberty / dark
/// vector styles on Android/iOS, and a flutter_map raster fallback everywhere
/// else (widget tests, style load timeout).
class MfMapView extends StatefulWidget {
  const MfMapView({
    super.key,
    required this.initialCenter,
    this.initialZoom = 14,
    this.minZoom = 9,
    this.maxZoom = 19,
    this.interactive = true,
    this.lines = const <MfMapLine>[],
    this.markers = const <MfMapMarker>[],
    this.labels = const <MfMapLabel>[],
    this.controller,
    this.fitPoints = const <LatLng>[],
    this.fitKey,
    this.fitPadding = const EdgeInsets.all(36),
    this.fitMaxZoom = 15.5,
    this.onReady,
    this.onCameraIdle,
    this.onCameraMoveStarted,
  });

  final LatLng initialCenter;
  final double initialZoom;
  final double minZoom;
  final double maxZoom;
  final bool interactive;
  final List<MfMapLine> lines;
  final List<MfMapMarker> markers;
  final List<MfMapLabel> labels;
  final MfMapController? controller;
  final List<LatLng> fitPoints;
  final Object? fitKey;
  final EdgeInsets fitPadding;
  final double fitMaxZoom;
  final VoidCallback? onReady;
  final ValueChanged<LatLng>? onCameraIdle;
  final VoidCallback? onCameraMoveStarted;

  @override
  State<MfMapView> createState() => _MfMapViewState();
}

class _MfMapViewState extends State<MfMapView> {
  ml.MapLibreMapController? _ctrl;
  bool _styleReady = false;
  bool _layersReady = false;
  bool _readySent = false;
  bool _nativeFailed = false;
  String _appliedSig = '';
  Timer? _styleTimer;
  int _applyGen = 0;
  bool _native = false;
  MfMapController? _ownController;

  MfMapController get _mapController =>
      widget.controller ?? (_ownController ??= MfMapController());

  @override
  void initState() {
    super.initState();
    _native = mfNativeMapAvailable();
    if (_native) {
      _styleTimer = Timer(const Duration(seconds: 9), () {
        if (!mounted || _styleReady || _nativeFailed) return;
        final c = _ctrl;
        _ctrl = null;
        if (c != null) widget.controller?._detachNative(c);
        setState(() {
          _nativeFailed = true;
          _native = false;
          _styleTimer = null;
        });
      });
    }
  }

  @override
  void didUpdateWidget(covariant MfMapView oldWidget) {
    super.didUpdateWidget(oldWidget);
    final keyChanged = widget.fitKey != oldWidget.fitKey;
    if (_native && _styleReady) {
      final sig = _signature();
      if (sig != _appliedSig) _applyNative();
      if (keyChanged) _doNativeFit();
    }
  }

  @override
  void dispose() {
    _styleTimer?.cancel();
    final c = _ctrl;
    _ctrl = null;
    if (c != null) widget.controller?._detachNative(c);
    _ownController?.dispose();
    super.dispose();
  }

  String _signature() {
    final b = StringBuffer();
    for (final l in widget.lines) {
      b.write('L${_hex(l.color)}:${l.width}:');
      for (final p in l.points) {
        b.write('${p.latitude.toStringAsFixed(6)},${p.longitude.toStringAsFixed(6)};');
      }
    }
    for (final m in widget.markers) {
      b.write('M${_hex(m.color)}:${m.size}:${m.point.latitude.toStringAsFixed(6)},${m.point.longitude.toStringAsFixed(6)};');
    }
    for (final l in widget.labels) {
      b.write('T${_hex(l.color)}:${l.text}:${l.point.latitude.toStringAsFixed(6)},${l.point.longitude.toStringAsFixed(6)};');
    }
    return b.toString();
  }

  Map<String, dynamic> _routeGeoJson() {
    final pts = <List<double>>[];
    Color color = const Color(0xFFC8440B);
    for (final l in widget.lines) {
      if (l.points.length < 2) continue;
      color = l.color;
      pts
        ..clear()
        ..addAll(l.points.map((p) => [p.longitude, p.latitude]));
    }
    return <String, dynamic>{
      'type': 'FeatureCollection',
      'features': pts.isEmpty
          ? <dynamic>[]
          : <dynamic>[
              <String, dynamic>{
                'type': 'Feature',
                'properties': <String, dynamic>{},
                'geometry': <String, dynamic>{'type': 'LineString', 'coordinates': pts},
              }
            ],
      '_accent': _hex(color),
    };
  }

  void _doNativeFit() {
    final pts = widget.fitPoints;
    if (pts.isEmpty) return;
    _mapController.fitPoints(pts, padding: widget.fitPadding, maxZoom: widget.fitMaxZoom);
  }

  Future<void> _applyNative() async {
    final c = _ctrl;
    if (c == null || !_styleReady || _nativeFailed) return;
    final gen = ++_applyGen;
    final sig = _signature();
    _appliedSig = sig;
    try {
      final geo = _routeGeoJson();
      final accent = geo.remove('_accent') as String;
      if (!_layersReady) {
        await c.addGeoJsonSource('mf-route', geo);
        if (gen != _applyGen) return;
        await c.addLineLayer(
          'mf-route',
          'mf-route-casing',
          ml.LineLayerProperties(
            lineColor: '#FFFFFF',
            lineWidth: 7,
            lineOpacity: 0.9,
            lineJoin: 'round',
            lineCap: 'round',
          ),
        );
        await c.addLineLayer(
          'mf-route',
          'mf-route-line',
          ml.LineLayerProperties(
            lineColor: accent,
            lineWidth: 4,
            lineJoin: 'round',
            lineCap: 'round',
          ),
        );
        _layersReady = true;
      } else {
        await c.setGeoJsonSource('mf-route', geo);
        if (gen != _applyGen) return;
        await c.setLayerProperties(
          'mf-route-line',
          ml.LineLayerProperties(lineColor: accent, lineWidth: 4),
        );
      }
      await c.clearCircles();
      await c.clearSymbols();
      if (gen != _applyGen) return;
      if (widget.markers.isNotEmpty) {
        await c.addCircles([
          for (final m in widget.markers)
            ml.CircleOptions(
              geometry: ml.LatLng(m.point.latitude, m.point.longitude),
              circleRadius: m.size / 2.4,
              circleColor: _hex(m.color),
              circleStrokeColor: '#FFFFFF',
              circleStrokeWidth: 2.5,
            ),
        ]);
      }
      if (widget.labels.isNotEmpty) {
        await c.addSymbols([
          for (final l in widget.labels)
            ml.SymbolOptions(
              geometry: ml.LatLng(l.point.latitude, l.point.longitude),
              textField: l.text,
              textSize: 11.5,
              textColor: '#FFFFFF',
              textHaloColor: _hex(l.color),
              textHaloWidth: 2.2,
              textAnchor: 'top',
              fontNames: const ['Noto Sans Regular'],
            ),
        ]);
      }
    } catch (_) {
      // Style race or transient platform error: the next style/update retries.
    }
  }

  void _onMapCreated(ml.MapLibreMapController c) {
    if (!mounted) return;
    _ctrl = c;
    _mapController._attachNative(c);
  }

  void _onStyleLoaded() {
    if (!mounted) return;
    _styleReady = true;
    _layersReady = false;
    _appliedSig = '';
    _styleTimer?.cancel();
    _applyNative();
    if (!_readySent) {
      _readySent = true;
      widget.onReady?.call();
    }
    _doNativeFit();
  }

  @override
  Widget build(BuildContext context) {
    if (!_native) {
      return _FallbackMap(config: widget, controller: _mapController);
    }
    final dark = context.isDark;
    final target = ml.LatLng(widget.initialCenter.latitude, widget.initialCenter.longitude);
    final map = ml.MapLibreMap(
      key: ValueKey<String>('ml-$dark-${widget.initialZoom}'),
      styleString: dark ? kMapStyleDark : kMapStyleLight,
      initialCameraPosition: ml.CameraPosition(target: target, zoom: widget.initialZoom),
      minMaxZoomPreference: ml.MinMaxZoomPreference(widget.minZoom, widget.maxZoom),
      rotateGesturesEnabled: false,
      tiltGesturesEnabled: false,
      scrollGesturesEnabled: widget.interactive,
      zoomGesturesEnabled: widget.interactive,
      dragEnabled: widget.interactive,
      doubleClickZoomEnabled: widget.interactive,
      trackCameraPosition: true,
      attributionEnabled: false,
      logoEnabled: false,
      compassEnabled: false,
      myLocationEnabled: false,
      onMapCreated: _onMapCreated,
      onStyleLoadedCallback: _onStyleLoaded,
      onCameraIdle: () {
        final pos = _ctrl?.cameraPosition?.target;
        if (pos != null && widget.onCameraIdle != null) {
          widget.onCameraIdle!(LatLng(pos.latitude, pos.longitude));
        }
      },
      onCameraMoveStarted: (_) => widget.onCameraMoveStarted?.call(),
    );
    if (widget.interactive) return map;
    return IgnorePointer(child: map);
  }
}

/// Raster tile fallback layer (only shown when native MapLibre is unavailable).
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

/// Attribution chip required by the OpenFreeMap / OpenMapTiles / OpenStreetMap
/// data licences.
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
          kMapAttribution,
          style: context.mfText.labelSmall?.copyWith(fontSize: 9, color: context.mfMuted),
        ),
      ),
    );
  }
}

/// Round pin used for pickup / drop markers (fallback renderer).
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

/// Small rounded info / warning banner.
class MfNoticeBanner extends StatelessWidget {
  const MfNoticeBanner({
    super.key,
    required this.message,
    this.icon = Icons.info_outline_rounded,
    this.color = MfColors.muted,
    this.actionLabel,
    this.onAction,
  });

  final String message;
  final IconData icon;
  final Color color;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      decoration: BoxDecoration(
        color: color.withValues(alpha: context.isDark ? 0.18 : 0.09),
        borderRadius: BorderRadius.circular(MfRadii.m),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: context.mfText.bodySmall?.copyWith(
                fontSize: 12.5,
                height: 1.4,
                color: context.mfInkSoft,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          if (actionLabel != null && onAction != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                minimumSize: const Size(40, 36),
              ),
              child: Text(actionLabel!),
            ),
        ],
      ),
    );
  }
}

