import 'package:flutter/material.dart';

import '../theme.dart';
import '../tokens.dart';

/// Animated Meera Foodi logo: elastic entrance, breathing glow and a soft
/// shimmer sweep. Used on the splash screen and onboarding footer.
///
/// The asset itself is never modified; all motion is applied by the widget.
class MfAnimatedLogo extends StatefulWidget {
  const MfAnimatedLogo({
    super.key,
    required this.assetPath,
    this.size = 148,
    this.loop = true,
    this.entrance = true,
    this.glowColor = MfColors.brand,
    this.glow = true,
    this.shimmer = true,
    this.clipRadius = 0,
  });

  final String assetPath;
  final double size;
  final bool loop;
  final bool entrance;
  final Color glowColor;
  final bool glow;
  final bool shimmer;
  final double clipRadius;

  @override
  State<MfAnimatedLogo> createState() => _MfAnimatedLogoState();
}

class _MfAnimatedLogoState extends State<MfAnimatedLogo> with TickerProviderStateMixin {
  late final AnimationController _entrance = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  );
  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2200),
  );
  late final AnimationController _sweep = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2600),
  );

  @override
  void initState() {
    super.initState();
    final reduceMotion = WidgetsBinding.instance.platformDispatcher.accessibilityFeatures.disableAnimations;
    if (widget.entrance && !reduceMotion) {
      _entrance.forward();
    } else {
      _entrance.value = 1;
    }
    if (widget.loop && !reduceMotion) {
      _pulse.repeat(reverse: true);
      if (widget.shimmer) _sweep.repeat();
    }
  }

  @override
  void dispose() {
    _entrance.dispose();
    _pulse.dispose();
    _sweep.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = widget.size;
    final rawLogo = Image.asset(
      widget.assetPath,
      width: size,
      height: size,
      fit: BoxFit.contain,
      filterQuality: FilterQuality.medium,
      semanticLabel: 'Meera Foodi',
    );
    final logo = widget.clipRadius > 0
        ? ClipRRect(borderRadius: BorderRadius.circular(widget.clipRadius), child: rawLogo)
        : rawLogo;

    return SizedBox(
      width: size * 1.24,
      height: size * 1.24,
      child: Center(
        child: AnimatedBuilder(
          animation: Listenable.merge([_entrance, _pulse, _sweep]),
          builder: (context, child) {
            final t = _entrance.value;
            final eased = Curves.easeOutBack.transform(Curves.easeIn.transform(t.clamp(0.0, 1.0)));
            final scale = 0.72 + 0.28 * eased;
            final opacity = (t * 1.8).clamp(0.0, 1.0);
            final pulse = widget.loop ? _pulse.value : 0.0;
            final glowAlpha = 0.16 + 0.1 * pulse;
            final sweepX = -1.8 + 3.6 * _sweep.value;

            Widget content = ShaderMask(
              blendMode: BlendMode.srcATop,
              shaderCallback: (bounds) {
                if (!widget.loop || !widget.shimmer) {
                  return const LinearGradient(colors: [Colors.transparent, Colors.transparent]).createShader(bounds);
                }
                return LinearGradient(
                  begin: Alignment(sweepX - 0.5, -0.4),
                  end: Alignment(sweepX + 0.5, 0.4),
                  colors: const [Color(0x00FFFFFF), Color(0x66FFFFFF), Color(0x00FFFFFF)],
                  stops: const [0.35, 0.5, 0.65],
                ).createShader(bounds);
              },
              child: child,
            );

            return Opacity(
              opacity: opacity,
              child: Transform.rotate(
                angle: (1 - t) * -0.06,
                child: Transform.scale(
                  scale: scale,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      if (widget.glow)
                        Container(
                          width: size * 0.98,
                          height: size * 0.98,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            gradient: RadialGradient(
                              colors: [
                                widget.glowColor.withValues(alpha: glowAlpha),
                                widget.glowColor.withValues(alpha: 0.0),
                              ],
                            ),
                          ),
                        ),
                      content,
                    ],
                  ),
                ),
              ),
            );
          },
          child: logo,
        ),
      ),
    );
  }
}

/// Static brand mark used in app bars and cards.
class MfLogoMark extends StatelessWidget {
  const MfLogoMark({super.key, required this.assetPath, this.size = 40});

  final String assetPath;
  final double size;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(MfRadii.s),
      child: Image.asset(
        assetPath,
        width: size,
        height: size,
        fit: BoxFit.contain,
        filterQuality: FilterQuality.medium,
        errorBuilder: (_, __, ___) => Container(
          width: size,
          height: size,
          color: MfColors.red,
          alignment: Alignment.center,
          child: const Icon(Icons.restaurant_rounded, color: Colors.white, size: 20),
        ),
      ),
    );
  }
}

/// Animated three-dot loading indicator used under the splash logo.
class MfPulseDots extends StatefulWidget {
  const MfPulseDots({super.key, this.color, this.dotSize = 7});

  final Color? color;
  final double dotSize;

  @override
  State<MfPulseDots> createState() => _MfPulseDotsState();
}

class _MfPulseDotsState extends State<MfPulseDots> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final color = widget.color ?? context.mfPrimary;
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) {
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: List.generate(3, (i) {
            final phase = (_c.value - i * 0.18) % 1.0;
            final wave = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
            final scale = 0.75 + 0.35 * Curves.easeInOut.transform(wave.clamp(0.0, 1.0));
            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Transform.scale(
                scale: scale,
                child: Container(
                  width: widget.dotSize,
                  height: widget.dotSize,
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.45 + 0.55 * wave),
                    shape: BoxShape.circle,
                  ),
                ),
              ),
            );
          }),
        );
      },
    );
  }
}
