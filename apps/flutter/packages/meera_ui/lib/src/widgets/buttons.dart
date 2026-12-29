import 'package:flutter/material.dart';

import '../theme.dart';
import '../tokens.dart';

enum MfButtonVariant { primary, accent, soft, outline, ghost, danger, dark }

enum MfButtonSize { sm, md, lg }

/// Main call-to-action button. Minimum touch height is 52 dp (44 dp for small).
class MfButton extends StatelessWidget {
  const MfButton({
    super.key,
    required this.label,
    this.onPressed,
    this.icon,
    this.trailingIcon,
    this.variant = MfButtonVariant.primary,
    this.size = MfButtonSize.md,
    this.loading = false,
    this.expanded = true,
    this.color,
    this.foreground,
    this.autofocus = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final IconData? trailingIcon;
  final MfButtonVariant variant;
  final MfButtonSize size;
  final bool loading;
  final bool expanded;
  final Color? color;
  final Color? foreground;
  final bool autofocus;

  double get _height => switch (size) {
        MfButtonSize.sm => 44,
        MfButtonSize.md => 52,
        MfButtonSize.lg => 56,
      };

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final scheme = Theme.of(context).colorScheme;
    final bright = variant == MfButtonVariant.accent;
    Color bg;
    Color fg;
    Color? border;
    switch (variant) {
      case MfButtonVariant.primary:
        bg = color ?? scheme.primary;
        fg = foreground ?? scheme.onPrimary;
      case MfButtonVariant.accent:
        bg = color ?? scheme.secondary;
        fg = foreground ?? scheme.onSecondary;
      case MfButtonVariant.soft:
        bg = dark ? scheme.primaryContainer : scheme.primaryContainer;
        fg = foreground ?? scheme.onPrimaryContainer;
      case MfButtonVariant.outline:
        bg = Colors.transparent;
        fg = foreground ?? (dark ? MfColors.darkInk : MfColors.ink);
        border = dark ? MfColors.darkLineStrong : MfColors.lineStrong;
      case MfButtonVariant.ghost:
        bg = Colors.transparent;
        fg = foreground ?? (dark ? scheme.onPrimaryContainer : scheme.primary);
      case MfButtonVariant.danger:
        bg = color ?? MfColors.danger;
        fg = foreground ?? Colors.white;
      case MfButtonVariant.dark:
        bg = dark ? MfColors.darkInk : MfColors.inkStrong;
        fg = foreground ?? (dark ? MfColors.inkStrong : Colors.white);
    }
    final disabled = onPressed == null || loading;
    final effectiveBg = disabled && variant != MfButtonVariant.outline && variant != MfButtonVariant.ghost
        ? bg.withValues(alpha: 0.45)
        : bg;
    final effectiveFg = disabled && (variant == MfButtonVariant.outline || variant == MfButtonVariant.ghost)
        ? fg.withValues(alpha: 0.45)
        : fg;

    final fontSize = switch (size) {
      MfButtonSize.sm => 13.5,
      MfButtonSize.md => 14.5,
      MfButtonSize.lg => 15.5,
    };
    final iconSize = size == MfButtonSize.sm ? 18.0 : 20.0;

    final content = Row(
      mainAxisSize: expanded ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (loading)
          SizedBox(
            width: iconSize,
            height: iconSize,
            child: CircularProgressIndicator(strokeWidth: 2.2, valueColor: AlwaysStoppedAnimation(effectiveFg)),
          )
        else if (icon != null)
          Icon(icon, size: iconSize, color: effectiveFg),
        if (loading || icon != null) const SizedBox(width: 10),
        Flexible(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontFamily: MfTheme.fontDisplay,
              fontFamilyFallback: const [MfTheme.fontBody],
              fontSize: fontSize,
              fontWeight: FontWeight.w600,
              color: effectiveFg,
              height: 1.1,
            ),
          ),
        ),
        if (trailingIcon != null && !loading) ...[
          const SizedBox(width: 8),
          Icon(trailingIcon, size: iconSize, color: effectiveFg),
        ],
      ],
    );

    return Semantics(
      button: true,
      enabled: !disabled,
      label: label,
      child: AnimatedOpacity(
        duration: MfDurations.fast,
        opacity: disabled ? 0.75 : 1,
        child: Material(
          color: effectiveBg,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(MfRadii.m),
            side: border != null ? BorderSide(color: border, width: 1.3) : BorderSide.none,
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: disabled ? null : onPressed,
            autofocus: autofocus,
            splashColor: bright ? const Color(0x22000000) : const Color(0x22FFFFFF),
            highlightColor: bright ? const Color(0x11000000) : const Color(0x11FFFFFF),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: _height, minWidth: expanded ? double.infinity : 64),
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: size == MfButtonSize.sm ? 14 : 20, vertical: 10),
                child: Center(widthFactor: expanded ? 1 : 0, child: content),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Square icon button with a 48 dp minimum touch target.
class MfIconButton extends StatelessWidget {
  const MfIconButton({
    super.key,
    required this.icon,
    this.onPressed,
    this.tooltip,
    this.background,
    this.foreground,
    this.badge,
    this.size = 48,
    this.iconSize = 22,
    this.border = false,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final String? tooltip;
  final Color? background;
  final Color? foreground;
  final String? badge;
  final double size;
  final double iconSize;
  final bool border;

  @override
  Widget build(BuildContext context) {
    final fg = foreground ?? (background != null ? Colors.white : context.mfInk);
    final bg = background ?? (border ? context.mfSurface : Colors.transparent);
    final button = SizedBox(
      width: size,
      height: size,
      child: Material(
        color: bg,
        shape: CircleBorder(
          side: border ? BorderSide(color: context.mfLine, width: 1.2) : BorderSide.none,
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onPressed,
          child: Center(child: Icon(icon, size: iconSize, color: fg)),
        ),
      ),
    );
    final withBadge = badge == null
        ? button
        : Stack(
            clipBehavior: Clip.none,
            children: [
              button,
              Positioned(
                right: -2,
                top: -2,
                child: MfCountBadge(label: badge!),
              ),
            ],
          );
    return Semantics(
      button: true,
      label: tooltip ?? '',
      child: tooltip == null ? withBadge : Tooltip(message: tooltip!, child: withBadge),
    );
  }
}

/// Red numeric badge used on cart / bell icons.
class MfCountBadge extends StatelessWidget {
  const MfCountBadge({super.key, required this.label, this.color = MfColors.red});

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(minWidth: 20, minHeight: 20),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(MfRadii.pill),
        border: Border.all(color: context.mfSurface, width: 1.6),
      ),
      child: Text(
        label,
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontFamily: MfTheme.fontDisplay,
          fontSize: 10.5,
          fontWeight: FontWeight.w700,
          color: Colors.white,
          height: 1.2,
        ),
      ),
    );
  }
}

/// Small circular toggle used by settings rows.
class MfToggle extends StatelessWidget {
  const MfToggle({super.key, required this.value, required this.onChanged, this.activeColor});

  final bool value;
  final ValueChanged<bool>? onChanged;
  final Color? activeColor;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      toggled: value,
      child: Transform.scale(
        scale: 0.9,
        child: Switch(
          value: value,
          onChanged: onChanged,
          activeThumbColor: Colors.white,
          activeTrackColor: activeColor ?? Theme.of(context).colorScheme.primary,
          inactiveThumbColor: Colors.white,
          inactiveTrackColor: context.mfLineStrong,
          trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
        ),
      ),
    );
  }
}
