import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:meera_ui/meera_ui.dart';

const String kOsmTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const String kMfUserAgent = 'xyz.meerafoodi.rider';

/// Shared OpenStreetMap tile layer for the rider map.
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

