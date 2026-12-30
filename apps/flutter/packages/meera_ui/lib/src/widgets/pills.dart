import 'package:flutter/material.dart';

import '../theme.dart';
import '../tokens.dart';

enum MfTone { neutral, brand, green, blue, violet, amber, red, brown, skyBlue }

class MfToneColors {
  final Color fg;
  final Color bg;
  const MfToneColors(this.fg, this.bg);
}

/// Resolves the soft background + strong foreground pair for a [MfTone].
MfToneColors mfTone(Brightness brightness, MfTone tone) {
  final dark = brightness == Brightness.dark;
  switch (tone) {
    case MfTone.neutral:
      return MfToneColors(
        dark ? MfColors.darkInkSoft : MfColors.inkSoft,
        dark ? MfColors.darkSurface3 : MfColors.line,
      );
    case MfTone.brand:
      return MfToneColors(dark ? const Color(0xFFFFB38A) : MfColors.brand, dark ? const Color(0xFF3B2114) : MfColors.brandSoft);
    case MfTone.green:
      return MfToneColors(dark ? const Color(0xFF7DD69C) : MfColors.grocery, dark ? const Color(0xFF15321F) : MfColors.grocerySoft);
    case MfTone.blue:
      return MfToneColors(dark ? const Color(0xFF9BB8FF) : MfColors.ride, dark ? const Color(0xFF16264F) : MfColors.rideSoft);
    case MfTone.violet:
      return MfToneColors(dark ? const Color(0xFFC3A6FF) : MfColors.shops, dark ? const Color(0xFF2A1C4D) : MfColors.shopsSoft);
    case MfTone.amber:
      return MfToneColors(dark ? const Color(0xFFFFCE6B) : const Color(0xFF9A6200), dark ? const Color(0xFF3B2A0B) : MfColors.amberSoft);
    case MfTone.red:
      return MfToneColors(dark ? const Color(0xFFFF8E97) : MfColors.red, dark ? const Color(0xFF3D171B) : MfColors.redSoft);
    case MfTone.brown:
      return MfToneColors(dark ? const Color(0xFFF0BC7A) : MfColors.parcel, dark ? const Color(0xFF3A2913) : MfColors.parcelSoft);
    case MfTone.skyBlue:
      return MfToneColors(dark ? const Color(0xFF7DD3F7) : MfColors.skyBlue, dark ? const Color(0xFF123A4A) : MfColors.skyBlueSoft);
  }
}

/// Tiny status / label pill. Text stays at 12 sp with 600 weight.
class MfPill extends StatelessWidget {
  const MfPill({
    super.key,
    required this.label,
    this.tone = MfTone.neutral,
    this.icon,
    this.filled = false,
    this.onTap,
  });

  final String label;
  final MfTone tone;
  final IconData? icon;
  final bool filled;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = mfTone(Theme.of(context).brightness, tone);
    final fg = filled ? Colors.white : c.fg;
    final bg = filled ? c.fg : c.bg;
    final content = Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(MfRadii.pill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 13, color: fg), const SizedBox(width: 4)],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontFamily: MfTheme.fontBody,
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: fg,
                height: 1.25,
              ),
            ),
          ),
        ],
      ),
    );
    if (onTap == null) return content;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(MfRadii.pill),
        child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 32), child: Center(widthFactor: 1, child: content)),
      ),
    );
  }
}

/// Rating pill with an amber star, e.g. "4.8 (1.2k)".
class MfRatingPill extends StatelessWidget {
  const MfRatingPill({super.key, required this.rating, this.count, this.compact = false});

  final double rating;
  final int? count;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final bg = dark ? const Color(0xFF3B2A0B) : MfColors.amberSoft;
    final fg = dark ? const Color(0xFFFFCE6B) : const Color(0xFF8A5600);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: compact ? 6 : 8, vertical: compact ? 2 : 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(MfRadii.pill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.star_rounded, size: compact ? 13 : 15, color: MfColors.amber),
          const SizedBox(width: 3),
          Text(
            rating.toStringAsFixed(1),
            style: TextStyle(
              fontFamily: MfTheme.fontDisplay,
              fontSize: compact ? 11 : 12,
              fontWeight: FontWeight.w700,
              color: fg,
              height: 1.2,
            ),
          ),
          if (count != null && count! > 0) ...[
            const SizedBox(width: 3),
            Text(
              '(${count! >= 1000 ? '${(count! / 1000).toStringAsFixed(1)}k' : count})',
              style: TextStyle(fontFamily: MfTheme.fontBody, fontSize: compact ? 10.5 : 11.5, color: fg.withValues(alpha: 0.8), height: 1.2),
            ),
          ],
        ],
      ),
    );
  }
}

/// Delivery ETA pill (e.g. "25–35 min").
class MfEtaPill extends StatelessWidget {
  const MfEtaPill({super.key, required this.label, this.icon = Icons.schedule_rounded, this.tone = MfTone.neutral});

  final String label;
  final IconData icon;
  final MfTone tone;

  @override
  Widget build(BuildContext context) => MfPill(label: label, icon: icon, tone: tone);
}

/// Open / closed store status pill.
class MfStorePill extends StatelessWidget {
  const MfStorePill({super.key, required this.open, required this.openLabel, required this.closedLabel});

  final bool open;
  final String openLabel;
  final String closedLabel;

  @override
  Widget build(BuildContext context) {
    return MfPill(
      label: open ? openLabel : closedLabel,
      tone: open ? MfTone.green : MfTone.red,
      icon: open ? Icons.check_circle_rounded : Icons.do_not_disturb_on_rounded,
    );
  }
}

/// Price text; old price is struck through.
class MfPriceText extends StatelessWidget {
  const MfPriceText({super.key, required this.price, this.oldPrice, this.size = 15, this.color});

  final String price;
  final String? oldPrice;
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      children: [
        Flexible(
          child: Text(
            price,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontFamily: MfTheme.fontDisplay,
              fontFamilyFallback: const [MfTheme.fontBody],
              fontSize: size,
              fontWeight: FontWeight.w700,
              color: color ?? context.mfInk,
              height: 1.15,
            ),
          ),
        ),
        if (oldPrice != null) ...[
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              oldPrice!,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontFamily: MfTheme.fontDisplay,
                fontSize: size * 0.8,
                fontWeight: FontWeight.w500,
                color: context.mfMuted,
                decoration: TextDecoration.lineThrough,
                decorationColor: context.mfMuted,
                height: 1.15,
              ),
            ),
          ),
        ],
      ],
    );
  }
}

/// Selectable filter chip with a 40 dp touch height.
class MfChip extends StatelessWidget {
  const MfChip({
    super.key,
    required this.label,
    this.selected = false,
    this.onTap,
    this.icon,
    this.accent = MfColors.brand,
  });

  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final IconData? icon;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final bg = selected ? accent : (dark ? MfColors.darkSurface2 : Colors.white);
    final fg = selected ? Colors.white : context.mfInkSoft;
    final border = selected ? accent : context.mfLineStrong;
    return Material(
      color: bg,
      shape: StadiumBorder(side: BorderSide(color: border, width: 1.2)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 40),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[Icon(icon, size: 16, color: fg), const SizedBox(width: 6)],
                Text(
                  label,
                  style: TextStyle(
                    fontFamily: MfTheme.fontBody,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w600,
                    color: fg,
                    height: 1.2,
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
