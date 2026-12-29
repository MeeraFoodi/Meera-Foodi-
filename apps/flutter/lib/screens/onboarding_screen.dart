import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';

class _Slide {
  const _Slide({
    required this.photos,
    required this.accent,
    required this.soft,
    required this.titleKey,
    required this.textKey,
    required this.chips,
  });

  /// Real photos shown as a slow Ken Burns sequence (bundled, credited in
  /// `assets/img/CREDITS.md`).
  final List<String> photos;
  final Color accent;
  final Color soft;
  final String titleKey;
  final String textKey;
  final List<IconData> chips;
}

/// Three-slide onboarding. Each slide plays a looping photo sequence with a
/// slow zoom / pan and cross-fade so it reads like a short video without
/// shipping video files.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key, required this.onDone});

  final VoidCallback onDone;

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _controller = PageController();
  int _index = 0;

  static const _slides = [
    _Slide(
      photos: ['assets/img/banners/food.jpg', 'assets/img/products/kacchi.jpg', 'assets/img/products/burger.jpg'],
      accent: MfColors.brand,
      soft: MfColors.brandSoft,
      titleKey: 'onb1Title',
      textKey: 'onb1Text',
      chips: [Icons.restaurant_rounded, Icons.timer_rounded, Icons.favorite_rounded],
    ),
    _Slide(
      photos: ['assets/img/banners/grocery.jpg', 'assets/img/products/vegetables.jpg', 'assets/img/products/fruits.jpg'],
      accent: MfColors.grocery,
      soft: MfColors.grocerySoft,
      titleKey: 'onb2Title',
      textKey: 'onb2Text',
      chips: [Icons.shopping_basket_rounded, Icons.local_shipping_rounded, Icons.eco_rounded],
    ),
    _Slide(
      photos: ['assets/img/banners/ride.jpg', 'assets/img/banners/parcel.jpg'],
      accent: MfColors.ride,
      soft: MfColors.rideSoft,
      titleKey: 'onb3Title',
      textKey: 'onb3Text',
      chips: [Icons.two_wheeler_rounded, Icons.inventory_2_rounded, Icons.route_rounded],
    ),
  ];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _next() {
    if (_index >= _slides.length - 1) {
      widget.onDone();
      return;
    }
    _controller.nextPage(duration: MfDurations.slow, curve: Curves.easeOutCubic);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final dark = context.isDark;
    final slide = _slides[_index.clamp(0, _slides.length - 1)];
    final last = _index == _slides.length - 1;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 12, 4),
              child: Row(
                children: [
                  Expanded(
                    child: Row(
                      children: [
                        MfLogoMark(assetPath: 'assets/brand/icon-original.png', size: 30),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            'Meera Foodi',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleLarge?.copyWith(fontSize: 17),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  AnimatedOpacity(
                    duration: MfDurations.fast,
                    opacity: last ? 0 : 1,
                    child: IgnorePointer(
                      ignoring: last,
                      child: TextButton(
                        onPressed: widget.onDone,
                        child: Text(state.t('skip')),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: PageView.builder(
                controller: _controller,
                itemCount: _slides.length,
                onPageChanged: (i) => setState(() => _index = i),
                itemBuilder: (context, i) {
                  final s = _slides[i];
                  final active = i == _index;
                  final baseSoft = dark ? Color.lerp(s.soft, MfColors.darkBg, 0.74)! : s.soft;
                  return Padding(
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 8),
                    child: Column(
                      children: [
                        Expanded(
                          flex: 6,
                          child: AnimatedScale(
                            scale: active ? 1 : 0.94,
                            duration: MfDurations.slow,
                            curve: Curves.easeOutCubic,
                            child: Container(
                              width: double.infinity,
                              decoration: BoxDecoration(
                                color: baseSoft,
                                borderRadius: BorderRadius.circular(32),
                                border: Border.all(
                                  color: s.accent.withValues(alpha: dark ? 0.28 : 0.14),
                                  width: 1.2,
                                ),
                                boxShadow: MfShadows.card(Theme.of(context).brightness),
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: _KenBurnsPhotos(
                                photos: s.photos,
                                accent: s.accent,
                                chips: s.chips,
                                playing: active,
                                semanticLabel: state.t(s.titleKey),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 24),
                        AnimatedSlide(
                          offset: active ? Offset.zero : const Offset(0.04, 0),
                          duration: MfDurations.slow,
                          curve: Curves.easeOutCubic,
                          child: AnimatedOpacity(
                            opacity: active ? 1 : 0,
                            duration: MfDurations.normal,
                            child: Column(
                              children: [
                                Text(
                                  state.t(s.titleKey),
                                  textAlign: TextAlign.center,
                                  style: context.mfText.displaySmall?.copyWith(fontSize: 24, height: 1.28),
                                ),
                                const SizedBox(height: 10),
                                Padding(
                                  padding: const EdgeInsets.symmetric(horizontal: 8),
                                  child: Text(
                                    state.t(s.textKey),
                                    textAlign: TextAlign.center,
                                    style: context.mfText.bodyMedium?.copyWith(
                                      color: context.mfInkSoft,
                                      fontSize: 14.5,
                                      height: 1.55,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],
                    ),
                  );
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 14),
              child: Row(
                children: [
                  Row(
                    children: List.generate(_slides.length, (i) {
                      final active = i == _index;
                      return AnimatedContainer(
                        duration: MfDurations.normal,
                        curve: Curves.easeOut,
                        margin: const EdgeInsets.only(right: 6),
                        width: active ? 26 : 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: active ? slide.accent : context.mfLineStrong,
                          borderRadius: BorderRadius.circular(MfRadii.pill),
                        ),
                      );
                    }),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Align(
                      alignment: Alignment.centerRight,
                      child: MfButton(
                        label: state.t(last ? 'getStarted' : 'next'),
                        onPressed: _next,
                        expanded: false,
                        size: MfButtonSize.lg,
                        color: slide.accent,
                        trailingIcon: Icons.arrow_forward_rounded,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Looping photo sequence: every photo slowly zooms and drifts (Ken Burns)
/// and cross-fades into the next one; small accent chips float over it.
class _KenBurnsPhotos extends StatefulWidget {
  const _KenBurnsPhotos({
    required this.photos,
    required this.accent,
    required this.chips,
    required this.playing,
    required this.semanticLabel,
  });

  final List<String> photos;
  final Color accent;
  final List<IconData> chips;
  final bool playing;
  final String semanticLabel;

  @override
  State<_KenBurnsPhotos> createState() => _KenBurnsPhotosState();
}

class _KenBurnsPhotosState extends State<_KenBurnsPhotos> with TickerProviderStateMixin {
  static const Duration _hold = Duration(milliseconds: 5200);

  late final AnimationController _zoom = AnimationController(vsync: this, duration: _hold)..forward();
  late final AnimationController _float = AnimationController(vsync: this, duration: const Duration(milliseconds: 2600))
    ..repeat(reverse: true);
  Timer? _timer;
  int _index = 0;

  @override
  void initState() {
    super.initState();
    _schedule();
  }

  @override
  void didUpdateWidget(covariant _KenBurnsPhotos old) {
    super.didUpdateWidget(old);
    if (old.playing != widget.playing) {
      if (widget.playing) {
        _zoom.forward();
        _float.repeat(reverse: true);
        _schedule();
      } else {
        _timer?.cancel();
        _zoom.stop();
        _float.stop();
      }
    }
  }

  void _schedule() {
    _timer?.cancel();
    if (widget.photos.length < 2) return;
    _timer = Timer.periodic(_hold, (_) {
      if (!mounted || !widget.playing) return;
      setState(() => _index = (_index + 1) % widget.photos.length);
      _zoom
        ..reset()
        ..forward();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _zoom.dispose();
    _float.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final photo = widget.photos[_index % widget.photos.length];
    // Alternate the drift direction per photo so the loop never feels static.
    final drift = _index.isEven ? const Offset(0.035, -0.02) : const Offset(-0.03, 0.025);
    return Semantics(
      image: true,
      label: widget.semanticLabel,
      child: Stack(
        fit: StackFit.expand,
        children: [
          AnimatedSwitcher(
            duration: const Duration(milliseconds: 900),
            switchInCurve: Curves.easeOut,
            switchOutCurve: Curves.easeIn,
            layoutBuilder: (current, previous) => Stack(fit: StackFit.expand, children: [...previous, if (current != null) current]),
            child: AnimatedBuilder(
              key: ValueKey('$photo-$_index'),
              animation: _zoom,
              builder: (context, child) {
                final t = Curves.easeInOut.transform(_zoom.value);
                return Transform.translate(
                  offset: Offset(drift.dx * t * 240, drift.dy * t * 240),
                  child: Transform.scale(scale: 1.06 + 0.12 * t, child: child),
                );
              },
              child: Image.asset(
                photo,
                fit: BoxFit.cover,
                gaplessPlayback: true,
                errorBuilder: (_, __, ___) => ColoredBox(
                  color: widget.accent.withValues(alpha: 0.12),
                  child: Icon(Icons.photo_rounded, color: widget.accent, size: 72),
                ),
              ),
            ),
          ),
          // Soft vignette so chips and the card edge stay readable on any photo.
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Colors.black.withValues(alpha: 0.05), Colors.transparent, Colors.black.withValues(alpha: 0.30)],
                stops: const [0, 0.45, 1],
              ),
            ),
          ),
          for (var i = 0; i < widget.chips.length; i++)
            AnimatedBuilder(
              animation: _float,
              builder: (context, child) {
                final phase = (i * 0.33 + _float.value) % 1.0;
                final dy = (phase - 0.5) * 10;
                return Positioned(
                  left: i == 0 ? 16 : null,
                  right: i == 0 ? null : (i == 1 ? 16 : 22),
                  top: i == 0 ? 22 + dy : (i == 1 ? 58 + dy : null),
                  bottom: i == 2 ? 24 + dy : null,
                  child: child!,
                );
              },
              child: _FloatingChip(icon: widget.chips[i], color: widget.accent),
            ),
          Positioned(
            left: 14,
            bottom: 14,
            child: Row(
              children: [
                for (var i = 0; i < widget.photos.length; i++)
                  AnimatedContainer(
                    duration: MfDurations.normal,
                    margin: const EdgeInsets.only(right: 5),
                    width: i == _index ? 18 : 6,
                    height: 6,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: i == _index ? 0.95 : 0.55),
                      borderRadius: BorderRadius.circular(MfRadii.pill),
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

class _FloatingChip extends StatelessWidget {
  const _FloatingChip({required this.icon, required this.color});

  final IconData icon;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 44,
      height: 44,
      decoration: BoxDecoration(
        color: Colors.white,
        shape: BoxShape.circle,
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.18), blurRadius: 12, offset: const Offset(0, 5))],
      ),
      child: Icon(icon, color: color, size: 22),
    );
  }
}
