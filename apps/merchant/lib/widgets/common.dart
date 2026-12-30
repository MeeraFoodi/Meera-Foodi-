import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/theme.dart';

/// Inline error banner styled like the customer app auth screen.
class MfErrorLine extends StatelessWidget {
  const MfErrorLine({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: context.isDark ? const Color(0xFF3A1A1D) : MfColors.redSoft,
        borderRadius: BorderRadius.circular(MfRadii.s),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.error_outline_rounded, size: 18, color: MfColors.red),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: context.mfText.bodySmall?.copyWith(
                color: context.isDark ? const Color(0xFFFFB4BA) : const Color(0xFF9B1C27),
                height: 1.4,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Centered spinner used while a tab loads for the first time.
class MfLoadingBox extends StatelessWidget {
  const MfLoadingBox({super.key, this.height = 220, this.label});

  final double height;
  final String? label;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(width: 28, height: 28, child: CircularProgressIndicator(strokeWidth: 2.6)),
            if (label != null) ...[
              const SizedBox(height: 12),
              Text(label!, style: context.mfText.bodySmall?.copyWith(color: context.mfMuted)),
            ],
          ],
        ),
      ),
    );
  }
}

/// Small rounded stat tile used on the dashboard and insights screens.
class MfStatTile extends StatelessWidget {
  const MfStatTile({
    super.key,
    required this.icon,
    required this.label,
    required this.value,
    this.color = MerchantColors.primary,
    this.onTap,
  });

  final IconData icon;
  final String label;
  final String value;
  final Color color;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    return Material(
      color: context.mfSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: dark ? 0.24 : 0.11),
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Icon(icon, size: 20, color: color),
              ),
              const SizedBox(height: 10),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(
                  value,
                  maxLines: 1,
                  style: context.mfText.titleLarge?.copyWith(fontSize: 19, fontWeight: FontWeight.w800, height: 1.15),
                ),
              ),
              const SizedBox(height: 2),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: context.mfText.bodySmall?.copyWith(color: context.mfInkSoft, fontSize: 12),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Label/value row used inside summary cards.
class MfInfoRow extends StatelessWidget {
  const MfInfoRow({super.key, required this.label, required this.value, this.valueColor, this.bold = false});

  final String label;
  final String value;
  final Color? valueColor;
  final bool bold;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            flex: 4,
            child: Text(label, style: context.mfText.bodySmall?.copyWith(color: context.mfMuted, fontSize: 12.5, height: 1.4)),
          ),
          const SizedBox(width: 12),
          Expanded(
            flex: 6,
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: context.mfText.bodyMedium?.copyWith(
                fontSize: 13.5,
                height: 1.4,
                fontWeight: bold ? FontWeight.w700 : FontWeight.w600,
                color: valueColor ?? context.mfInk,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Compact notice strip (used for hints and status messages inside cards).
class MfNotice extends StatelessWidget {
  const MfNotice({
    super.key,
    required this.icon,
    required this.message,
    this.color = MerchantColors.primary,
  });

  final IconData icon;
  final String message;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      decoration: BoxDecoration(
        color: color.withValues(alpha: dark ? 0.18 : 0.08),
        borderRadius: BorderRadius.circular(MfRadii.m),
        border: Border.all(color: color.withValues(alpha: dark ? 0.36 : 0.22)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(padding: const EdgeInsets.only(top: 1), child: Icon(icon, size: 18, color: color)),
          const SizedBox(width: 9),
          Expanded(
            child: Text(
              message,
              style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.45, color: context.mfInkSoft),
            ),
          ),
        ],
      ),
    );
  }
}

/// Round language toggle shown in header bands (same behaviour as login).
class MfLangButton extends StatelessWidget {
  const MfLangButton({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return TextButton(
      onPressed: state.toggleLang,
      style: TextButton.styleFrom(
        foregroundColor: Colors.white,
        backgroundColor: Colors.white.withValues(alpha: 0.16),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        minimumSize: const Size(44, 40),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.pill)),
      ),
      child: Text(
        state.isBn ? 'English' : 'বাংলা',
        style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
      ),
    );
  }
}
