import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';

class _Slide {
  const _Slide({
    required this.asset,
    required this.accent,
    required this.soft,
    required this.titleKey,
    required this.textKey,
  });

  final String asset;
  final Color accent;
  final Color soft;
  final String titleKey;
  final String textKey;
}

/// Three-slide onboarding with Meera Foodi's own illustrations
/// (`tool/gen_art.py`) and bundled motion instead of remote videos.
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
      asset: 'assets/art/onboarding_1.png',
      accent: MfColors.brand,
      soft: MfColors.brandSoft,
      titleKey: 'onb1Title',
      textKey: 'onb1Text',
    ),
    _Slide(
      asset: 'assets/art/onboarding_2.png',
      accent: MfColors.grocery,
      soft: MfColors.grocerySoft,
      titleKey: 'onb2Title',
      textKey: 'onb2Text',
    ),
    _Slide(
      asset: 'assets/art/onboarding_3.png',
      accent: MfColors.ride,
      soft: MfColors.rideSoft,
      titleKey: 'onb3Title',
      textKey: 'onb3Text',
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
                  Row(
                    children: [
                      MfLogoMark(assetPath: 'assets/brand/icon-original.png', size: 30),
                      const SizedBox(width: 8),
                      Text(
                        'Meera Foodi',
                        style: context.mfText.titleLarge?.copyWith(fontSize: 17),
                      ),
                    ],
                  ),
                  const Spacer(),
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
                                borderRadius: BorderRadius.circular(36),
                                border: Border.all(
                                  color: s.accent.withValues(alpha: dark ? 0.28 : 0.14),
                                  width: 1.2,
                                ),
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: Stack(
                                children: [
                                  Positioned(
                                    right: -40,
                                    top: -40,
                                    child: Container(
                                      width: 150,
                                      height: 150,
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        color: s.accent.withValues(alpha: 0.10),
                                      ),
                                    ),
                                  ),
                                  Positioned(
                                    left: -30,
                                    bottom: -30,
                                    child: Container(
                                      width: 110,
                                      height: 110,
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        color: s.accent.withValues(alpha: 0.08),
                                      ),
                                    ),
                                  ),
                                  Center(
                                    child: Padding(
                                      padding: const EdgeInsets.all(10),
                                      child: Image.asset(
                                        s.asset,
                                        fit: BoxFit.contain,
                                        semanticLabel: state.t(s.titleKey),
                                        errorBuilder: (_, __, ___) => Icon(Icons.auto_awesome_rounded, color: s.accent, size: 96),
                                      ),
                                    ),
                                  ),
                                ],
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
                  const Spacer(),
                  MfButton(
                    label: state.t(last ? 'getStarted' : 'next'),
                    onPressed: _next,
                    expanded: false,
                    size: MfButtonSize.lg,
                    color: slide.accent,
                    trailingIcon: last ? Icons.arrow_forward_rounded : Icons.arrow_forward_rounded,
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
