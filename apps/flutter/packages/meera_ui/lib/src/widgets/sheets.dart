import 'package:flutter/material.dart';

import '../theme.dart';
import '../tokens.dart';
import 'buttons.dart';

/// Shows a rounded, keyboard-aware bottom sheet that follows the theme.
Future<T?> showMfSheet<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool isDismissible = true,
  bool enableDrag = true,
  bool useSafeArea = true,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    isDismissible: isDismissible,
    enableDrag: enableDrag,
    useSafeArea: useSafeArea,
    backgroundColor: Colors.transparent,
    barrierColor: const Color(0x99000000),
    builder: (ctx) {
      final media = MediaQuery.of(ctx);
      return Padding(
        padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
        child: _MfSheetBody(child: builder(ctx)),
      );
    },
  );
}

class _MfSheetBody extends StatelessWidget {
  const _MfSheetBody({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final maxH = MediaQuery.sizeOf(context).height * 0.92;
    return Container(
      constraints: BoxConstraints(maxHeight: maxH),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(MfRadii.xl)),
      ),
      clipBehavior: Clip.antiAlias,
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 10),
            Container(
              width: 42,
              height: 5,
              decoration: BoxDecoration(
                color: context.mfLineStrong,
                borderRadius: BorderRadius.circular(MfRadii.pill),
              ),
            ),
            Flexible(child: child),
          ],
        ),
      ),
    );
  }
}

/// Standard header for sheets: title, optional subtitle and a close button.
class MfSheetHeader extends StatelessWidget {
  const MfSheetHeader({super.key, required this.title, this.subtitle, this.onClose, this.trailing});

  final String title;
  final String? subtitle;
  final VoidCallback? onClose;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(MfSpace.lg, 12, MfSpace.sm, 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: context.mfText.headlineSmall),
                if (subtitle != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(subtitle!, style: context.mfText.bodySmall?.copyWith(color: context.mfMuted)),
                  ),
              ],
            ),
          ),
          if (trailing != null) trailing!,
          if (onClose != null)
            MfIconButton(icon: Icons.close_rounded, onPressed: onClose, tooltip: 'Close', size: 44),
        ],
      ),
    );
  }
}

/// Simple modal dialog styled to match the design system.
Future<bool> showMfConfirm({
  required BuildContext context,
  required String title,
  required String message,
  required String confirmLabel,
  required String cancelLabel,
  bool destructive = false,
}) async {
  final result = await showDialog<bool>(
    context: context,
    builder: (ctx) => Dialog(
      backgroundColor: Colors.transparent,
      insetPadding: const EdgeInsets.symmetric(horizontal: 24),
      child: Container(
        padding: const EdgeInsets.all(22),
        decoration: BoxDecoration(
          color: ctx.mfSurface,
          borderRadius: BorderRadius.circular(MfRadii.xl),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(title, style: ctx.mfText.titleLarge),
            const SizedBox(height: 8),
            Text(message, style: ctx.mfText.bodyMedium?.copyWith(color: ctx.mfInkSoft, height: 1.5)),
            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(
                  child: MfButton(
                    label: cancelLabel,
                    variant: MfButtonVariant.outline,
                    onPressed: () => Navigator.pop(ctx, false),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: MfButton(
                    label: confirmLabel,
                    variant: destructive ? MfButtonVariant.danger : MfButtonVariant.primary,
                    onPressed: () => Navigator.pop(ctx, true),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    ),
  );
  return result ?? false;
}
