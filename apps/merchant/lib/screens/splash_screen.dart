import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/updater.dart';
import '../core/theme.dart';

/// Animated launch screen: elastic Meera logo entrance, breathing glow and
/// pulsing dots, then hands over to login / status / dashboard.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key, required this.onDone});

  final VoidCallback onDone;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    final reduce = WidgetsBinding.instance.platformDispatcher.accessibilityFeatures.disableAnimations;
    _timer = Timer(Duration(milliseconds: reduce ? 700 : 2100), () {
      if (mounted) widget.onDone();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final dark = context.isDark;
    return Scaffold(
      body: Stack(
        children: [
          Positioned(
            right: -90,
            top: -80,
            child: _blob(270, MerchantColors.primary.withValues(alpha: dark ? 0.20 : 0.09)),
          ),
          Positioned(
            left: -90,
            bottom: -80,
            child: _blob(250, MerchantColors.secondary.withValues(alpha: dark ? 0.12 : 0.16)),
          ),
          Positioned(
            left: 40,
            top: 150,
            child: _blob(46, MerchantColors.primarySoft.withValues(alpha: dark ? 0.18 : 0.12)),
          ),
          Positioned(
            right: 46,
            bottom: 190,
            child: _blob(34, MerchantColors.secondarySoft.withValues(alpha: dark ? 0.20 : 0.12)),
          ),
          SafeArea(
            child: Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 32),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    MfAnimatedLogo(
                      assetPath: 'assets/brand/icon-original.png',
                      size: 128,
                      clipRadius: 34,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Meera Foodi',
                      style: context.mfText.displayMedium?.copyWith(fontSize: 32),
                    ),
                    const SizedBox(height: 2),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                      decoration: BoxDecoration(
                        color: MerchantColors.primary,
                        borderRadius: BorderRadius.circular(MfRadii.pill),
                      ),
                      child: const Text(
                        'MERCHANT',
                        style: TextStyle(
                          fontFamily: MfTheme.fontDisplay,
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.6,
                          color: Colors.white,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      state.t('tagline'),
                      textAlign: TextAlign.center,
                      style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, fontSize: 14, height: 1.5),
                    ),
                    const SizedBox(height: 30),
                    const MfPulseDots(color: MerchantColors.primary),
                  ],
                ),
              ),
            ),
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: 22,
            child: SafeArea(
              top: false,
              child: Center(
                child: Text(
                  'v$kAppVersion',
                  style: context.mfText.labelSmall?.copyWith(letterSpacing: 0.8),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _blob(double size, Color color) => IgnorePointer(
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
      );
}
