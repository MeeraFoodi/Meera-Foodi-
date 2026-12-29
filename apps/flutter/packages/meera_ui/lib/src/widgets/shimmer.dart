import 'package:flutter/material.dart';

import '../theme.dart';
import '../tokens.dart';

/// Sweeping highlight used on skeleton placeholders. Animates only opacity and
/// gradient alignment, so it stays cheap even on long lists.
class MfShimmer extends StatefulWidget {
  const MfShimmer({super.key, required this.child, this.enabled = true});

  final Widget child;
  final bool enabled;

  @override
  State<MfShimmer> createState() => _MfShimmerState();
}

class _MfShimmerState extends State<MfShimmer> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1350),
  );

  @override
  void initState() {
    super.initState();
    if (widget.enabled) _controller.repeat();
  }

  @override
  void didUpdateWidget(covariant MfShimmer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.enabled && !_controller.isAnimating) {
      _controller.repeat();
    } else if (!widget.enabled && _controller.isAnimating) {
      _controller.stop();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.enabled) return widget.child;
    final base = context.mfSkeleton;
    final hi = context.mfSkeletonHi;
    final reduceMotion = MediaQuery.maybeOf(context)?.disableAnimations ?? false;
    if (reduceMotion) return widget.child;
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, child) {
        final t = _controller.value;
        return ShaderMask(
          blendMode: BlendMode.srcATop,
          shaderCallback: (bounds) {
            return LinearGradient(
              begin: Alignment(-1.6 + 3.2 * t, -0.25),
              end: Alignment(-0.6 + 3.2 * t, 0.25),
              colors: [base, hi, base],
              stops: const [0.25, 0.5, 0.75],
            ).createShader(bounds);
          },
          child: child,
        );
      },
      child: widget.child,
    );
  }
}

/// Rounded skeleton bar.
class MfSkeletonBox extends StatelessWidget {
  const MfSkeletonBox({super.key, this.width, this.height = 14, this.radius = MfRadii.s, this.circle = false});

  final double? width;
  final double height;
  final double radius;
  final bool circle;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: circle ? height : width,
      height: height,
      decoration: BoxDecoration(
        color: context.mfSkeleton,
        shape: circle ? BoxShape.circle : BoxShape.rectangle,
        borderRadius: circle ? null : BorderRadius.circular(radius),
      ),
    );
  }
}

/// Home / list skeleton shown while a screen definition loads.
class MfHomeSkeleton extends StatelessWidget {
  const MfHomeSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return MfShimmer(
      child: SingleChildScrollView(
        physics: const NeverScrollableScrollPhysics(),
        child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const MfSkeletonBox(width: 140, height: 16, radius: 6),
          const SizedBox(height: 12),
          const MfSkeletonBox(width: 220, height: 26, radius: 8),
          const SizedBox(height: 18),
          const MfSkeletonBox(width: double.infinity, height: 52, radius: MfRadii.m),
          const SizedBox(height: 26),
          const MfSkeletonBox(width: 110, height: 18, radius: 6),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: _tile(context)),
              const SizedBox(width: 12),
              Expanded(child: _tile(context)),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: _tile(context)),
              const SizedBox(width: 12),
              Expanded(child: _tile(context)),
            ],
          ),
          const SizedBox(height: 26),
          const MfSkeletonBox(width: 150, height: 18, radius: 6),
          const SizedBox(height: 12),
          SizedBox(
            height: 148,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: 3,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (_, __) => Container(
                width: 250,
                decoration: BoxDecoration(color: context.mfSkeleton, borderRadius: BorderRadius.circular(MfRadii.l)),
              ),
            ),
          ),
        ],
        ),
      ),
    );
  }

  Widget _tile(BuildContext context) => Container(
        height: 108,
        decoration: BoxDecoration(color: context.mfSkeleton, borderRadius: BorderRadius.circular(MfRadii.l)),
      );
}

/// Skeleton for detail / list pages.
class MfListSkeleton extends StatelessWidget {
  const MfListSkeleton({super.key, this.count = 5});

  final int count;

  @override
  Widget build(BuildContext context) {
    return MfShimmer(
      child: Column(
        children: List.generate(
          count,
          (_) => Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const MfSkeletonBox(width: 76, height: 76, radius: MfRadii.m),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const SizedBox(height: 6),
                      const MfSkeletonBox(width: 180, height: 16, radius: 6),
                      const SizedBox(height: 10),
                      const MfSkeletonBox(width: 120, height: 12, radius: 6),
                      const SizedBox(height: 8),
                      const MfSkeletonBox(width: 80, height: 14, radius: 6),
                    ],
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
