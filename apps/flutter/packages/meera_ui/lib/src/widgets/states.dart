import 'package:flutter/material.dart';

import '../theme.dart';
import '../tokens.dart';
import 'buttons.dart';

/// Empty-state block (orders, favourites, search with no results, …).
class MfEmptyState extends StatelessWidget {
  const MfEmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    this.actionLabel,
    this.onAction,
    this.iconColor,
    this.compact = false,
  });

  final IconData icon;
  final String title;
  final String message;
  final String? actionLabel;
  final VoidCallback? onAction;
  final Color? iconColor;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final c = iconColor ?? context.mfPrimary;
    return Center(
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 28, vertical: compact ? 20 : 40),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: compact ? 64 : 84,
              height: compact ? 64 : 84,
              decoration: BoxDecoration(color: c.withValues(alpha: context.isDark ? 0.2 : 0.12), shape: BoxShape.circle),
              child: Icon(icon, size: compact ? 30 : 38, color: c),
            ),
            const SizedBox(height: 16),
            Text(title, textAlign: TextAlign.center, style: context.mfText.titleLarge),
            const SizedBox(height: 6),
            Text(
              message,
              textAlign: TextAlign.center,
              style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.5),
            ),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 18),
              MfButton(label: actionLabel!, onPressed: onAction, expanded: false, size: MfButtonSize.md),
            ],
          ],
        ),
      ),
    );
  }
}

/// Error state with a retry CTA.
class MfErrorState extends StatelessWidget {
  const MfErrorState({
    super.key,
    required this.title,
    required this.message,
    required this.retryLabel,
    this.onRetry,
  });

  final String title;
  final String message;
  final String retryLabel;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return MfEmptyState(
      icon: Icons.wifi_off_rounded,
      iconColor: MfColors.danger,
      title: title,
      message: message,
      actionLabel: onRetry == null ? null : retryLabel,
      onAction: onRetry,
    );
  }
}

/// Honest "coming soon" block used for features without a live backend yet.
class MfComingSoon extends StatelessWidget {
  const MfComingSoon({
    super.key,
    required this.title,
    required this.message,
    this.icon = Icons.hourglass_top_rounded,
    this.accent = MfColors.brand,
    this.note,
  });

  final String title;
  final String message;
  final IconData icon;
  final Color accent;
  final String? note;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
        child: Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: context.mfSurface,
            borderRadius: BorderRadius.circular(MfRadii.xl),
            border: Border.all(color: context.mfLine, width: 1.1),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 72,
                height: 72,
                decoration: BoxDecoration(color: accent.withValues(alpha: context.isDark ? 0.22 : 0.12), shape: BoxShape.circle),
                child: Icon(icon, color: accent, size: 34),
              ),
              const SizedBox(height: 16),
              Text(title, textAlign: TextAlign.center, style: context.mfText.titleLarge),
              const SizedBox(height: 8),
              Text(message, textAlign: TextAlign.center, style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.5)),
              if (note != null) ...[
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(color: context.mfSurface3, borderRadius: BorderRadius.circular(MfRadii.s)),
                  child: Text(
                    note!,
                    textAlign: TextAlign.center,
                    style: context.mfText.bodySmall?.copyWith(color: context.mfInkSoft, fontSize: 12),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
