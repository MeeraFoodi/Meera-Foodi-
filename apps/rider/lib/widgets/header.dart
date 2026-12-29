import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';
import '../core/theme.dart';

/// Coloured header band used on pushed screens (Ride, Parcel, Wallet, …).
/// Mirrors the `header_search` module band from the JSON sections.
class MfBandHeader extends StatelessWidget {
  const MfBandHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.accent = RiderColors.primary,
    this.onBack,
    this.trailing,
    this.showBack = true,
    this.bottomPadding = 20,
  });

  final String title;
  final String? subtitle;
  final Color accent;
  final VoidCallback? onBack;
  final Widget? trailing;
  final bool showBack;
  final double bottomPadding;

  @override
  Widget build(BuildContext context) {
    final topInset = MediaQuery.paddingOf(context).top;
    return Container(
      decoration: BoxDecoration(
        color: accent,
        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(28)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          Positioned(
            right: -40,
            top: -60,
            child: Container(
              width: 170,
              height: 170,
              decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.07)),
            ),
          ),
          Positioned(
            right: 64,
            top: 56,
            child: Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.05)),
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(12, topInset + 8, 16, bottomPadding),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    if (showBack)
                      MfIconButton(
                        icon: Icons.arrow_back_rounded,
                        foreground: Colors.white,
                        background: Colors.white.withValues(alpha: 0.16),
                        tooltip: MaterialLocalizations.of(context).backButtonTooltip,
                        onPressed: onBack ?? () => Navigator.of(context).maybePop(),
                        size: 44,
                        iconSize: 22,
                      )
                    else
                      const SizedBox(width: 6),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontFamily: MfTheme.fontDisplay,
                              fontFamilyFallback: [MfTheme.fontBody],
                              fontSize: 21,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                              height: 1.25,
                            ),
                          ),
                          if (subtitle != null && subtitle!.isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 2),
                              child: Text(
                                subtitle!,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontFamily: MfTheme.fontBody,
                                  fontSize: 13,
                                  fontWeight: FontWeight.w500,
                                  color: Color(0xD9FFFFFF),
                                  height: 1.35,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (trailing != null) ...[const SizedBox(width: 8), trailing!],
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
