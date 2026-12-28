import 'package:flutter/material.dart';

import '../theme.dart';
import '../tokens.dart';
import 'buttons.dart';

/// White rounded surface with hairline border used for every content block.
class MfSectionCard extends StatelessWidget {
  const MfSectionCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(MfSpace.lg),
    this.margin = EdgeInsets.zero,
    this.color,
    this.borderColor,
    this.radius = MfRadii.l,
    this.onTap,
    this.shadow = false,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry margin;
  final Color? color;
  final Color? borderColor;
  final double radius;
  final VoidCallback? onTap;
  final bool shadow;

  @override
  Widget build(BuildContext context) {
    final bg = color ?? context.mfSurface;
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(radius),
      side: BorderSide(color: borderColor ?? context.mfLine, width: 1.1),
    );
    final decorated = DecoratedBox(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: borderColor ?? context.mfLine, width: 1.1),
        boxShadow: shadow ? MfShadows.card(Theme.of(context).brightness) : null,
      ),
      child: Material(
        color: Colors.transparent,
        shape: shape,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(padding: padding, child: child),
        ),
      ),
    );
    return margin == EdgeInsets.zero ? decorated : Padding(padding: margin, child: decorated);
  }
}

/// Section header with optional "See all" action.
class MfSectionHeader extends StatelessWidget {
  const MfSectionHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.actionLabel,
    this.onAction,
    this.leading,
    this.trailing,
  });

  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;
  final Widget? leading;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        if (leading != null) ...[leading!, const SizedBox(width: 10)],
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: context.mfText.headlineSmall?.copyWith(fontSize: 17.5)),
              if (subtitle != null)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(subtitle!, style: context.mfText.bodySmall?.copyWith(color: context.mfMuted, fontSize: 12.5)),
                ),
            ],
          ),
        ),
        if (trailing != null) trailing!,
        if (actionLabel != null && onAction != null)
          TextButton(
            onPressed: onAction,
            style: TextButton.styleFrom(
              minimumSize: const Size(48, 40),
              padding: const EdgeInsets.symmetric(horizontal: 8),
              foregroundColor: MfColors.brand,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  actionLabel!,
                  style: const TextStyle(
                    fontFamily: MfTheme.fontDisplay,
                    fontFamilyFallback: [MfTheme.fontBody],
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: MfColors.brand,
                  ),
                ),
                const SizedBox(width: 2),
                const Icon(Icons.chevron_right_rounded, size: 18, color: MfColors.brand),
              ],
            ),
          ),
      ],
    );
  }
}

/// Horizontal dashed divider.
class MfDashedDivider extends StatelessWidget {
  const MfDashedDivider({super.key, this.color, this.dash = 5, this.gap = 4, this.height = 1});

  final Color? color;
  final double dash;
  final double gap;
  final double height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      width: double.infinity,
      child: CustomPaint(painter: _DashedLinePainter(color ?? context.mfLineStrong, dash, gap)),
    );
  }
}

class _DashedLinePainter extends CustomPainter {
  _DashedLinePainter(this.color, this.dash, this.gap);
  final Color color;
  final double dash;
  final double gap;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = size.height <= 1 ? 1.2 : size.height
      ..strokeCap = StrokeCap.round;
    final y = size.height / 2;
    double x = 0;
    while (x < size.width) {
      final end = (x + dash).clamp(0.0, size.width);
      canvas.drawLine(Offset(x, y), Offset(end, y), paint);
      x += dash + gap;
    }
  }

  @override
  bool shouldRepaint(_DashedLinePainter old) => old.color != color || old.dash != dash || old.gap != gap;
}

/// Coupon / voucher style card with a dashed tear line and side notches.
class MfTicketCard extends StatelessWidget {
  const MfTicketCard({
    super.key,
    required this.child,
    this.color,
    this.notchAt = 0.42,
    this.dashed = true,
    this.padding = const EdgeInsets.all(MfSpace.lg),
  });

  final Widget child;
  final Color? color;
  final double notchAt;
  final bool dashed;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final bg = color ?? context.mfSurface;
    final hole = context.mfBg;
    return LayoutBuilder(
      builder: (context, constraints) {
        // Height is unknown here; the notches are drawn inside a custom painter
        // whose notch Y is expressed as a fraction of the painted height.
        return CustomPaint(
          painter: _TicketPainter(
            bg: bg,
            border: context.mfLineStrong,
            hole: hole,
            notchAt: notchAt,
            dashed: dashed,
          ),
          child: Padding(padding: padding, child: child),
        );
      },
    );
  }
}

class _TicketPainter extends CustomPainter {
  _TicketPainter({
    required this.bg,
    required this.border,
    required this.hole,
    required this.notchAt,
    required this.dashed,
  });

  final Color bg;
  final Color border;
  final Color hole;
  final double notchAt;
  final bool dashed;

  @override
  void paint(Canvas canvas, Size size) {
    final r = MfRadii.l;
    final rect = Offset.zero & size;
    final rr = RRect.fromRectAndRadius(rect, Radius.circular(r));
    final paint = Paint()..color = bg;
    canvas.drawRRect(rr, paint);
    final stroke = Paint()
      ..color = border
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.1;
    canvas.drawRRect(rr, stroke);

    final y = size.height * notchAt.clamp(0.05, 0.95);
    const notchR = 11.0;
    final holePaint = Paint()..color = hole;
    canvas.drawCircle(Offset(0, y), notchR, holePaint);
    canvas.drawCircle(Offset(size.width, y), notchR, holePaint);

    // Redraw outer border around notches so the cut looks crisp.
    final arc = Paint()
      ..color = border
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.1;
    canvas.drawArc(Rect.fromCircle(center: Offset(0, y), radius: notchR), -1.5708, 3.1416, false, arc);
    canvas.drawArc(Rect.fromCircle(center: Offset(size.width, y), radius: notchR), 1.5708, 3.1416, false, arc);

    if (dashed) {
      final dash = Paint()
        ..color = border
        ..strokeWidth = 1.2
        ..strokeCap = StrokeCap.round;
      double x = notchR + 8;
      while (x < size.width - notchR - 8) {
        final end = (x + 5).clamp(0.0, size.width - notchR - 8);
        canvas.drawLine(Offset(x, y), Offset(end, y), dash);
        x += 9;
      }
    }
  }

  @override
  bool shouldRepaint(_TicketPainter old) =>
      old.bg != bg || old.border != border || old.hole != hole || old.notchAt != notchAt || old.dashed != dashed;
}

/// Bottom summary bar with a total row and a primary CTA. Respects safe area.
class MfSummaryFooter extends StatelessWidget {
  const MfSummaryFooter({
    super.key,
    required this.label,
    required this.value,
    required this.actionLabel,
    required this.onAction,
    this.caption,
    this.loading = false,
    this.actionIcon,
  });

  final String label;
  final String value;
  final String? caption;
  final String actionLabel;
  final VoidCallback? onAction;
  final bool loading;
  final IconData? actionIcon;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: context.mfSurface,
        border: Border(top: BorderSide(color: context.mfLine, width: 1.1)),
        boxShadow: MfShadows.floating(Theme.of(context).brightness),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(MfSpace.lg, MfSpace.md, MfSpace.lg, MfSpace.md),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      label,
                      style: context.mfText.bodySmall?.copyWith(color: context.mfMuted, fontSize: 12.5),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      value,
                      style: context.mfText.headlineMedium?.copyWith(fontSize: 21),
                    ),
                    if (caption != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(caption!, style: context.mfText.bodySmall?.copyWith(color: context.mfInkSoft, fontSize: 11.5)),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              MfButton(
                label: actionLabel,
                onPressed: onAction,
                loading: loading,
                expanded: false,
                icon: actionIcon,
                size: MfButtonSize.lg,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
