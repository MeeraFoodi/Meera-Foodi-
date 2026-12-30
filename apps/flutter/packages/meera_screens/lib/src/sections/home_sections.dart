import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../context.dart';
import '../models.dart';

/// Resolves a tone name or hex string into a colour.
Color mfToneColor(String? raw, [Color fallback = MfColors.brand]) {
  if (raw == null || raw.isEmpty) return fallback;
  final hex = mfHexColor(raw);
  if (hex != null) return hex;
  switch (raw) {
    case 'brand':
    case 'orange':
      return MfColors.brand;
    case 'green':
    case 'grocery':
      return MfColors.grocery;
    case 'blue':
    case 'ride':
      return MfColors.ride;
    case 'violet':
    case 'custom':
    case 'shops':
      return MfColors.custom;
    case 'brown':
    case 'parcel':
      return MfColors.parcel;
    case 'red':
    case 'offers':
      return MfColors.red;
    case 'skyblue':
    case 'sky-blue':
    case 'pharmacy':
      return MfColors.skyBlue;
    case 'amber':
      return MfColors.amber;
    case 'green-deep':
      return MfColors.green;
    default:
      return fallback;
  }
}

/// Grid of service tiles with an illustration, label, subtitle and arrow.
///
/// `data.items[]` = { module, label, subtitle, badge, available, action }.
/// `data.extra` = optional full-width tile (used for "Offers").
class MfModuleTilesSection extends StatelessWidget {
  const MfModuleTilesSection({super.key, required this.spec, required this.ctx});

  final MfSectionSpec spec;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final data = spec.data;
    final items = mfAsMapList(data['items']);
    final extra = data['extra'] is Map ? mfAsMap(data['extra']) : null;
    final title = ctx.resolve(data['title']);
    final columns = mfAsInt(data['columns'], 2).clamp(2, 3);

    return Padding(
      padding: EdgeInsets.fromLTRB(ctx.pagePadding, spec.appearance.paddingTop, ctx.pagePadding, spec.appearance.paddingBottom),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (title.isNotEmpty) ...[
            MfSectionHeader(title: title),
            const SizedBox(height: 12),
          ],
          LayoutBuilder(
            builder: (context, constraints) {
              const gap = 12.0;
              final tileWidth = (constraints.maxWidth - gap * (columns - 1)) / columns;
              return Wrap(
                spacing: gap,
                runSpacing: gap,
                children: [
                  for (final item in items)
                    SizedBox(
                      width: tileWidth,
                      child: _ModuleTile(
                        moduleKey: mfAsString(item['module'], 'food'),
                        label: ctx.resolve(item['label']),
                        subtitle: ctx.resolve(item['subtitle']),
                        badge: ctx.badgeOf?.call(mfAsString(item['module'], 'food')) ?? (item['badge'] == null ? null : ctx.resolve(item['badge'])),
                        available: mfAsBool(item['available'], true),
                        artKey: mfAsString(item['art'], mfAsString(item['module'], 'food')),
                        action: MfActionSpec.fromJson(mfAsMap(item['action'])),
                        ctx: ctx,
                      ),
                    ),
                  if (extra != null)
                    SizedBox(
                      width: columns == 2 ? tileWidth : constraints.maxWidth,
                      child: _ExtraTile(
                        label: ctx.resolve(extra['label']),
                        badge: extra['badge'] == null ? null : ctx.resolve(extra['badge']),
                        action: MfActionSpec.fromJson(mfAsMap(extra['action'])),
                        ctx: ctx,
                      ),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

class _ModuleTile extends StatelessWidget {
  const _ModuleTile({
    required this.moduleKey,
    required this.label,
    required this.subtitle,
    required this.badge,
    required this.available,
    required this.artKey,
    required this.action,
    required this.ctx,
  });

  final String moduleKey;
  final String label;
  final String subtitle;
  final String? badge;
  final bool available;
  final String artKey;
  final MfActionSpec action;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final style = MfModules.of(moduleKey);
    final bg = style.softFor(Theme.of(context).brightness);
    final ink = context.mfInk;
    final art = ctx.art?.call(context, artKey, 88) ?? Icon(style.icon, size: 54, color: style.accent);

    return Semantics(
      button: true,
      label: subtitle.isEmpty ? label : '$label, $subtitle',
      child: Material(
        color: bg,
        borderRadius: BorderRadius.circular(MfRadii.l + 2),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => ctx.onAction(action),
          child: SizedBox(
            height: 112,
            child: Stack(
              children: [
                Positioned(
                  right: -8,
                  bottom: -10,
                  child: IgnorePointer(
                    child: SizedBox(
                      width: 92,
                      height: 92,
                      child: Opacity(opacity: available ? 1 : 0.55, child: art),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.mfText.titleMedium?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w700, color: ink),
                      ),
                      const SizedBox(height: 2),
                      Padding(
                        padding: const EdgeInsets.only(right: 26),
                        child: Text(
                          subtitle,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: context.mfText.bodySmall?.copyWith(
                            fontSize: 11.5,
                            height: 1.28,
                            color: context.mfInkSoft,
                          ),
                        ),
                      ),
                      const Spacer(),
                      Row(
                        children: [
                          if (badge != null && badge!.isNotEmpty) MfPill(label: badge!, tone: _toneOf(style)),
                          const Spacer(),
                        ],
                      ),
                    ],
                  ),
                ),
                Positioned(
                  right: 10,
                  top: 10,
                  child: Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(color: style.accent, shape: BoxShape.circle),
                    child: const Icon(Icons.arrow_outward_rounded, size: 16, color: Colors.white),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  MfTone _toneOf(MfModuleStyle style) {
    switch (style.key) {
      case 'grocery':
        return MfTone.green;
      case 'ride':
        return MfTone.blue;
      case 'custom':
      case 'shops':
        return MfTone.violet;
      case 'parcel':
        return MfTone.brown;
      case 'pharmacy':
        return MfTone.skyBlue;
      case 'offers':
      case 'favourites':
        return MfTone.red;
      default:
        return MfTone.brand;
    }
  }
}

class _ExtraTile extends StatelessWidget {
  const _ExtraTile({required this.label, required this.badge, required this.action, required this.ctx});

  final String label;
  final String? badge;
  final MfActionSpec action;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final style = MfModules.of(action.ref == 'page.offers' || action.ref == 'offers' ? 'offers' : 'offers');
    final bg = style.softFor(Theme.of(context).brightness);
    final art = ctx.art?.call(context, 'offers', 66) ?? Icon(style.icon, color: style.accent, size: 42);
    return Material(
      color: bg,
      borderRadius: BorderRadius.circular(MfRadii.l + 2),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => ctx.onAction(action),
        child: SizedBox(
          height: 112,
          child: Stack(
            children: [
              Positioned(right: 4, bottom: -4, child: IgnorePointer(child: SizedBox(width: 72, height: 72, child: art))),
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 12, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: context.mfText.titleMedium?.copyWith(fontWeight: FontWeight.w700, fontSize: 15.5)),
                    const SizedBox(height: 4),
                    Text(
                      ctx.text('offersTileSub'),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, height: 1.3, color: context.mfInkSoft),
                    ),
                    const Spacer(),
                    if (badge != null && badge!.isNotEmpty) MfPill(label: badge!, tone: MfTone.red),
                  ],
                ),
              ),
              Positioned(
                right: 10,
                top: 10,
                child: Container(
                  width: 28,
                  height: 28,
                  decoration: BoxDecoration(color: style.accent, shape: BoxShape.circle),
                  child: const Icon(Icons.arrow_outward_rounded, size: 16, color: Colors.white),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Horizontal rail of rich gradient banners.
///
/// `data.items[]` = { title, subtitle, cta, tone, emoji, image, action }.
class MfBannerRailSection extends StatelessWidget {
  const MfBannerRailSection({super.key, required this.spec, required this.ctx});

  final MfSectionSpec spec;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final data = spec.data;
    final items = mfAsMapList(data['items']);
    if (items.isEmpty) return const SizedBox.shrink();
    final title = ctx.resolve(data['title']);
    final subtitle = ctx.resolve(data['subtitle']);
    final seeAll = spec.seeAll;

    return Padding(
      padding: EdgeInsets.only(top: spec.appearance.paddingTop, bottom: spec.appearance.paddingBottom),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (title.isNotEmpty)
            Padding(
              padding: EdgeInsets.symmetric(horizontal: ctx.pagePadding),
              child: MfSectionHeader(
                title: title,
                subtitle: subtitle.isEmpty ? null : subtitle,
                actionLabel: seeAll == null ? null : ctx.text('seeAll'),
                onAction: seeAll == null ? null : () => ctx.onAction(seeAll),
              ),
            ),
          if (title.isNotEmpty) const SizedBox(height: 12),
          SizedBox(
            height: 152,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: EdgeInsets.symmetric(horizontal: ctx.pagePadding),
              itemCount: items.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (context, index) => _BannerCard(item: items[index], ctx: ctx),
            ),
          ),
        ],
      ),
    );
  }
}

class _BannerCard extends StatelessWidget {
  const _BannerCard({required this.item, required this.ctx});

  final Map<String, dynamic> item;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final tone = mfToneColor(item['tone']?.toString());
    final darkTone = Color.lerp(tone, Colors.black, 0.30) ?? tone;
    final title = ctx.resolve(item['title']);
    final subtitle = ctx.resolve(item['subtitle']);
    final cta = ctx.resolve(item['cta']);
    final emoji = item['emoji']?.toString();
    final image = item['image']?.toString();
    final action = MfActionSpec.fromJson(mfAsMap(item['action']));

    return Semantics(
      button: true,
      label: title,
      child: Material(
        borderRadius: BorderRadius.circular(MfRadii.xl),
        clipBehavior: Clip.antiAlias,
        child: Ink(
          width: 292,
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [tone, darkTone],
            ),
          ),
          child: InkWell(
            onTap: () => ctx.onAction(action),
            child: Stack(
              children: [
                if (image != null && image.isNotEmpty)
                  Positioned(
                    right: -18,
                    bottom: -18,
                    child: Opacity(
                      opacity: 0.95,
                      child: Image.asset(
                        image,
                        width: 150,
                        height: 150,
                        fit: BoxFit.contain,
                        errorBuilder: (_, __, ___) => emoji == null
                            ? const SizedBox.shrink()
                            : SizedBox(width: 110, height: 110, child: Center(child: Text(emoji, style: const TextStyle(fontSize: 64)))),
                      ),
                    ),
                  )
                else if (emoji != null)
                  Positioned(
                    right: 6,
                    bottom: -6,
                    child: Text(emoji, style: const TextStyle(fontSize: 68, height: 1.1)),
                  ),
                Positioned(
                  right: -20,
                  top: -36,
                  child: Container(
                    width: 110,
                    height: 110,
                    decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.08)),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(18, 16, 100, 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontFamily: MfTheme.fontDisplay,
                          fontFamilyFallback: [MfTheme.fontBody],
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                          height: 1.22,
                          color: Colors.white,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Expanded(
                        child: Text(
                          subtitle,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontFamily: MfTheme.fontBody,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w400,
                            height: 1.35,
                            color: Color(0xE6FFFFFF),
                          ),
                        ),
                      ),
                      if (cta.isNotEmpty)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(MfRadii.pill)),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Flexible(
                                child: Text(
                                  cta,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontFamily: MfTheme.fontDisplay,
                                    fontFamilyFallback: const [MfTheme.fontBody],
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: darkTone,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 2),
                              Icon(Icons.arrow_forward_rounded, size: 14, color: darkTone),
                            ],
                          ),
                        ),
                    ],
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

/// 4-column grid of category shortcuts with a soft tinted icon well.
///
/// `data.items[]` = { id, label, emoji, image, action }.
class MfCategoryGridSection extends StatelessWidget {
  const MfCategoryGridSection({super.key, required this.spec, required this.ctx});

  final MfSectionSpec spec;
  final MfSectionContext ctx;

  static const _tones = [
    MfColors.brand,
    MfColors.grocery,
    MfColors.ride,
    MfColors.shops,
    MfColors.parcel,
    MfColors.red,
    MfColors.amber,
    MfColors.green,
  ];

  @override
  Widget build(BuildContext context) {
    final data = spec.data;
    final items = mfAsMapList(data['items']);
    if (items.isEmpty) return const SizedBox.shrink();
    final title = ctx.resolve(data['title']);
    final subtitle = ctx.resolve(data['subtitle']);
    final columns = mfAsInt(data['columns'], 4).clamp(3, 5);
    final seeAll = spec.seeAll;

    return Padding(
      padding: EdgeInsets.fromLTRB(ctx.pagePadding, spec.appearance.paddingTop, ctx.pagePadding, spec.appearance.paddingBottom),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (title.isNotEmpty) ...[
            MfSectionHeader(
              title: title,
              subtitle: subtitle.isEmpty ? null : subtitle,
              actionLabel: seeAll == null ? null : ctx.text('seeAll'),
              onAction: seeAll == null ? null : () => ctx.onAction(seeAll),
            ),
            const SizedBox(height: 12),
          ],
          LayoutBuilder(
            builder: (context, constraints) {
              const spacing = 8.0;
              final tileWidth = (constraints.maxWidth - spacing * (columns - 1)) / columns;
              // Square image + gap + one line of label (Bangla glyphs need the extra height).
              final labelHeight = 12 * 1.5 * MediaQuery.textScalerOf(context).scale(1) + 4;
              return GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                padding: EdgeInsets.zero,
                itemCount: items.length,
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: columns,
                  mainAxisSpacing: 10,
                  crossAxisSpacing: spacing,
                  mainAxisExtent: tileWidth + 6 + labelHeight,
                ),
                itemBuilder: (context, index) {
                  final item = items[index];
                  final tone = _tones[index % _tones.length];
                  return _CategoryTile(
                    label: ctx.resolve(item['label']),
                    emoji: item['emoji']?.toString(),
                    image: item['image']?.toString(),
                    tone: tone,
                    onTap: () => ctx.onAction(MfActionSpec.fromJson(mfAsMap(item['action']))),
                  );
                },
              );
            },
          ),
        ],
      ),
    );
  }
}

class _CategoryTile extends StatelessWidget {
  const _CategoryTile({required this.label, this.emoji, this.image, required this.tone, required this.onTap});

  final String label;
  final String? emoji;
  final String? image;
  final Color tone;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final soft = Color.lerp(tone, dark ? MfColors.darkSurface : Colors.white, dark ? 0.76 : 0.86) ?? tone;
    Widget fallback() => Center(child: Text(emoji ?? '🛍️', style: const TextStyle(fontSize: 28, height: 1.1)));
    return Semantics(
      button: true,
      label: label,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(MfRadii.l),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.start,
          children: [
            AspectRatio(
              aspectRatio: 1,
              child: Container(
                decoration: BoxDecoration(
                  color: soft,
                  borderRadius: BorderRadius.circular(MfRadii.l),
                  border: Border.all(color: tone.withValues(alpha: dark ? 0.25 : 0.12), width: 1),
                ),
                clipBehavior: Clip.antiAlias,
                child: (image != null && image!.isNotEmpty)
                    ? Image.asset(
                        image!,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => fallback(),
                      )
                    : fallback(),
              ),
            ),
            const SizedBox(height: 6),
            Flexible(
              child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: context.mfText.bodySmall?.copyWith(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: context.mfInk,
              ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Full-width promo block with a gradient and a big illustration/emoji.
///
/// `data` = { title, subtitle, cta, tone, emoji, image, action }.
class MfPromoBlockSection extends StatelessWidget {
  const MfPromoBlockSection({super.key, required this.spec, required this.ctx});

  final MfSectionSpec spec;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final data = spec.data;
    final tone = mfToneColor(data['tone']?.toString(), MfColors.green);
    final darkTone = Color.lerp(tone, Colors.black, 0.28) ?? tone;
    final title = ctx.resolve(data['title']);
    final subtitle = ctx.resolve(data['subtitle']);
    final cta = ctx.resolve(data['cta']);
    final emoji = data['emoji']?.toString();
    final image = data['image']?.toString();
    final action = MfActionSpec.fromJson(mfAsMap(data['action']));

    return Padding(
      padding: EdgeInsets.fromLTRB(ctx.pagePadding, spec.appearance.paddingTop, ctx.pagePadding, spec.appearance.paddingBottom),
      child: Material(
        borderRadius: BorderRadius.circular(MfRadii.xl),
        clipBehavior: Clip.antiAlias,
        child: Ink(
          decoration: BoxDecoration(
            gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [tone, darkTone]),
          ),
          child: InkWell(
            onTap: () => ctx.onAction(action),
            child: SizedBox(
              height: 132,
              child: Stack(
                children: [
                  if (image != null && image.isNotEmpty)
                    Positioned(
                      right: -8,
                      bottom: -12,
                      child: Image.asset(image, width: 150, height: 150, fit: BoxFit.contain,
                          errorBuilder: (_, __, ___) => emoji == null ? const SizedBox.shrink() : Text(emoji, style: const TextStyle(fontSize: 64))),
                    )
                  else if (emoji != null)
                    Positioned(right: 10, bottom: -8, child: Text(emoji, style: const TextStyle(fontSize: 68, height: 1.1))),
                  Positioned(
                    right: -24,
                    top: -40,
                    child: Container(width: 130, height: 130, decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.08))),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(18, 16, 120, 16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontFamily: MfTheme.fontDisplay,
                            fontFamilyFallback: [MfTheme.fontBody],
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            height: 1.22,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Expanded(
                          child: Text(
                            subtitle,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontFamily: MfTheme.fontBody,
                              fontSize: 12.5,
                              height: 1.35,
                              color: Color(0xE6FFFFFF),
                            ),
                          ),
                        ),
                        if (cta.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(MfRadii.pill)),
                            child: Text(
                              cta,
                              style: TextStyle(
                                fontFamily: MfTheme.fontDisplay,
                                fontFamilyFallback: const [MfTheme.fontBody],
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: darkTone,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
