import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../context.dart';
import '../models.dart';

/// Coloured header band with address, search field and quick actions.
///
/// Variants: `greeting` (home), `module` (title + back) and `simple` (compact).
/// The band colour comes from `appearance.background` or `data.accent`.
class MfHeaderSearchSection extends StatelessWidget {
  const MfHeaderSearchSection({super.key, required this.spec, required this.ctx});

  final MfSectionSpec spec;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final data = spec.data;
    final variant = spec.variant.isEmpty ? 'greeting' : spec.variant;
    final accent = mfHexColor(data['accent']?.toString()) ??
        spec.appearance.backgroundValue ??
        (variant == 'simple' ? MfColors.brand : MfColors.brand);
    final bottomRadius = spec.appearance.headerBand > 0 ? 0.0 : 28.0;
    final isGreeting = variant == 'greeting';
    final isModule = variant == 'module';
    final placeholder = ctx.resolve(data['search_placeholder']);
    final showAddress = mfAsBool(data['show_address'], true);
    final showSearch = mfAsBool(data['show_search'], true);
    final showBack = mfAsBool(data['show_back'], true);
    final topInset = MediaQuery.paddingOf(context).top;
    final title = ctx.resolve(data['title']);
    final chips = data['chips'] is List ? (data['chips'] as List) : const [];

    return Container(
      decoration: BoxDecoration(
        color: accent,
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(bottomRadius)),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(bottomRadius)),
        child: Stack(
          children: [
            // Decorative translucent shapes give the band depth, like a
            // printed texture over the flat background.
            Positioned(
              right: -36,
              top: -50,
              child: Container(
                width: 160,
                height: 160,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: Colors.white.withValues(alpha: 0.07),
                ),
              ),
            ),
            Positioned(
              right: 52,
              top: 46,
              child: Container(
                width: 46,
                height: 46,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: Colors.white.withValues(alpha: 0.05),
                ),
              ),
            ),
            if (spec.appearance.hasTexture)
              Positioned.fill(
                child: IgnorePointer(
                  child: CustomPaint(painter: _GrainPainter(color: Colors.white.withValues(alpha: 0.05))),
                ),
              ),
            Padding(
              padding: EdgeInsets.fromLTRB(
                ctx.pagePadding,
                spec.appearance.paddingTop + topInset + 10,
                ctx.pagePadding,
                spec.appearance.paddingBottom + (showSearch ? 16 : 14),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (isGreeting)
                    _GreetingRow(ctx: ctx)
                  else if (isModule)
                    _ModuleRow(ctx: ctx, title: title, showBack: showBack)
                  else
                    _SimpleRow(ctx: ctx, showAddress: showAddress),
                  if (showAddress && isModule) ...[
                    const SizedBox(height: 12),
                    _AddressLine(ctx: ctx, foreground: Colors.white, background: Colors.white.withValues(alpha: 0.14)),
                  ],
                  if (showSearch) ...[
                    const SizedBox(height: 14),
                    _SearchPill(
                      hint: placeholder.isEmpty ? ctx.text('searchHint') : placeholder,
                      onTap: () => ctx.onAction(const MfActionSpec(type: 'search', ref: 'open')),
                    ),
                  ],
                  if (chips.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      clipBehavior: Clip.none,
                      child: Row(
                        children: [
                          for (final chip in chips) ...[
                            _HeaderChip(
                              label: ctx.resolve(chip is Map ? chip['label'] : chip),
                              onTap: () {
                                if (chip is Map && chip['action'] is Map) {
                                  ctx.onAction(MfActionSpec.fromJson(mfAsMap(chip['action'])));
                                }
                              },
                            ),
                            const SizedBox(width: 8),
                          ],
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _GreetingRow extends StatelessWidget {
  const _GreetingRow({required this.ctx});

  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final name = ctx.greetingName;
    final greeting = name != null && name.trim().isNotEmpty
        ? '${ctx.text('greetingHi')}, ${name.trim().split(' ').first}'
        : ctx.text('greeting');
    return Row(
      children: [
        GestureDetector(
          onTap: () => ctx.onAction(const MfActionSpec(type: 'screen', ref: 'profile')),
          child: Container(
            width: 42,
            height: 42,
            padding: const EdgeInsets.all(5),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
              boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.12), blurRadius: 10, offset: const Offset(0, 4))],
            ),
            child: ctx.logo != null
                ? ctx.logo!(32)
                : const Icon(Icons.restaurant_rounded, color: MfColors.red, size: 24),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                greeting,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontFamily: MfTheme.fontBody,
                  fontSize: 12.5,
                  height: 1.2,
                  fontWeight: FontWeight.w500,
                  color: Color(0xD9FFFFFF),
                ),
              ),
              const SizedBox(height: 2),
              GestureDetector(
                onTap: ctx.onAddressTap,
                behavior: HitTestBehavior.opaque,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      ctx.text('deliverTo'),
                      style: const TextStyle(
                        fontFamily: MfTheme.fontBody,
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                        color: Color(0xB3FFFFFF),
                        height: 1.25,
                      ),
                    ),
                    const SizedBox(width: 6),
                    const Icon(Icons.location_on_rounded, size: 15, color: Colors.white),
                    const SizedBox(width: 2),
                    Flexible(
                      child: Text(
                        ctx.addressLine ?? ctx.text('chooseArea'),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontFamily: MfTheme.fontDisplay,
                          fontFamilyFallback: [MfTheme.fontBody],
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: Colors.white,
                          height: 1.25,
                        ),
                      ),
                    ),
                    const Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: Colors.white),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 8),
        _HeaderAction(
          icon: Icons.notifications_none_rounded,
          badge: ctx.notifications > 0 ? '${ctx.notifications}' : null,
          onTap: ctx.onNotificationsTap ?? () => ctx.onAction(const MfActionSpec(type: 'screen', ref: 'notifications')),
          tooltip: ctx.text('notifications'),
        ),
        const SizedBox(width: 8),
        _HeaderAction(
          icon: Icons.shopping_bag_outlined,
          badge: ctx.cartCount > 0 ? '${ctx.cartCount}' : null,
          onTap: ctx.onCartTap ?? () => ctx.onAction(const MfActionSpec(type: 'screen', ref: 'cart')),
          tooltip: ctx.text('cart'),
        ),
      ],
    );
  }
}

class _ModuleRow extends StatelessWidget {
  const _ModuleRow({required this.ctx, required this.title, this.showBack = true});

  final MfSectionContext ctx;
  final String title;
  final bool showBack;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        if (showBack) ...[
          _HeaderAction(
            icon: Icons.arrow_back_rounded,
            onTap: () => ctx.onAction(const MfActionSpec(type: 'back')),
            tooltip: ctx.text('back'),
          ),
          const SizedBox(width: 10),
        ],
        Expanded(
          child: Text(
            title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontFamily: MfTheme.fontDisplay,
              fontFamilyFallback: [MfTheme.fontBody],
              fontSize: 20,
              fontWeight: FontWeight.w700,
              color: Colors.white,
              height: 1.2,
            ),
          ),
        ),
        _HeaderAction(
          icon: Icons.notifications_none_rounded,
          badge: ctx.notifications > 0 ? '${ctx.notifications}' : null,
          onTap: ctx.onNotificationsTap ?? () => ctx.onAction(const MfActionSpec(type: 'screen', ref: 'notifications')),
          tooltip: ctx.text('notifications'),
        ),
        const SizedBox(width: 8),
        _HeaderAction(
          icon: Icons.shopping_bag_outlined,
          badge: ctx.cartCount > 0 ? '${ctx.cartCount}' : null,
          onTap: ctx.onCartTap ?? () => ctx.onAction(const MfActionSpec(type: 'screen', ref: 'cart')),
          tooltip: ctx.text('cart'),
        ),
      ],
    );
  }
}

class _SimpleRow extends StatelessWidget {
  const _SimpleRow({required this.ctx, required this.showAddress});

  final MfSectionContext ctx;
  final bool showAddress;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        _HeaderAction(
          icon: Icons.arrow_back_rounded,
          onTap: () => ctx.onAction(const MfActionSpec(type: 'back')),
          tooltip: ctx.text('back'),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: showAddress
              ? _AddressLine(ctx: ctx, foreground: Colors.white, background: Colors.white.withValues(alpha: 0.14))
              : const SizedBox.shrink(),
        ),
        const SizedBox(width: 8),
        _HeaderAction(
          icon: Icons.shopping_bag_outlined,
          badge: ctx.cartCount > 0 ? '${ctx.cartCount}' : null,
          onTap: ctx.onCartTap ?? () => ctx.onAction(const MfActionSpec(type: 'screen', ref: 'cart')),
          tooltip: ctx.text('cart'),
        ),
      ],
    );
  }
}

class _AddressLine extends StatelessWidget {
  const _AddressLine({required this.ctx, required this.foreground, required this.background});

  final MfSectionContext ctx;
  final Color foreground;
  final Color background;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: ctx.onAddressTap,
      borderRadius: BorderRadius.circular(MfRadii.pill),
      child: Container(
        constraints: const BoxConstraints(minHeight: 40),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(MfRadii.pill)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.location_on_rounded, size: 16, color: foreground),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                '${ctx.text('deliverTo')} · ${ctx.addressLine ?? ctx.text('chooseArea')}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontFamily: MfTheme.fontBody,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: foreground,
                  height: 1.25,
                ),
              ),
            ),
            const SizedBox(width: 4),
            Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: foreground),
          ],
        ),
      ),
    );
  }
}

class _HeaderAction extends StatelessWidget {
  const _HeaderAction({required this.icon, this.onTap, this.badge, this.tooltip});

  final IconData icon;
  final VoidCallback? onTap;
  final String? badge;
  final String? tooltip;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: tooltip ?? '',
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Material(
            color: Colors.white.withValues(alpha: 0.16),
            shape: const CircleBorder(),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: onTap,
              child: SizedBox(width: 44, height: 44, child: Icon(icon, color: Colors.white, size: 22)),
            ),
          ),
          if (badge != null)
            Positioned(
              right: -2,
              top: -2,
              child: Container(
                constraints: const BoxConstraints(minWidth: 19, minHeight: 19),
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                decoration: BoxDecoration(
                  color: MfColors.amber,
                  borderRadius: BorderRadius.circular(MfRadii.pill),
                  border: Border.all(color: Colors.white, width: 1.4),
                ),
                child: Text(
                  badge!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    fontFamily: MfTheme.fontDisplay,
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    color: MfColors.inkStrong,
                    height: 1.25,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _SearchPill extends StatelessWidget {
  const _SearchPill({required this.hint, required this.onTap});

  final String hint;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: hint,
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(MfRadii.pill),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Container(
            height: 52,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Row(
              children: [
                const Icon(Icons.search_rounded, size: 22, color: MfColors.muted),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    hint,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontFamily: MfTheme.fontBody,
                      fontSize: 14.5,
                      fontWeight: FontWeight.w400,
                      color: MfColors.muted,
                    ),
                  ),
                ),
                Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(color: MfColors.cream, borderRadius: BorderRadius.circular(12)),
                  child: const Icon(Icons.tune_rounded, size: 18, color: MfColors.brand),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _HeaderChip extends StatelessWidget {
  const _HeaderChip({required this.label, this.onTap});

  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white.withValues(alpha: 0.18),
      shape: const StadiumBorder(),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 36),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
            child: Text(
              label,
              style: const TextStyle(
                fontFamily: MfTheme.fontBody,
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: Colors.white,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _GrainPainter extends CustomPainter {
  _GrainPainter({required this.color});

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = color;
    const spacing = 14.0;
    for (double y = 4; y < size.height; y += spacing) {
      for (double x = 4 + ((y ~/ spacing).isOdd ? spacing / 2 : 0); x < size.width; x += spacing) {
        canvas.drawCircle(Offset(x, y), 1.1, paint);
      }
    }
  }

  @override
  bool shouldRepaint(_GrainPainter oldDelegate) => oldDelegate.color != color;
}
