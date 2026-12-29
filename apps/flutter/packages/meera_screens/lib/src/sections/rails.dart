import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../context.dart';
import '../models.dart';
import 'home_sections.dart' show mfToneColor;

/// Horizontal rail of product cards.
///
/// `data.items[]` = { id, title, subtitle, price, old_price, emoji, image,
/// rating, badge, out_of_stock, action }.
class MfProductRailSection extends StatelessWidget {
  const MfProductRailSection({super.key, required this.spec, required this.ctx});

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
    final accent = mfHexColor(data['accent']?.toString()) ??
        spec.appearance.backgroundValue ??
        MfColors.brand;

    return Padding(
      padding: EdgeInsets.only(top: spec.appearance.paddingTop, bottom: spec.appearance.paddingBottom + 4),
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
            height: 248,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: EdgeInsets.symmetric(horizontal: ctx.pagePadding),
              itemCount: items.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (context, index) {
                final item = items[index];
                final id = mfAsString(item['id']);
                return MfProductCard(
                  title: ctx.resolve(item['title']),
                  subtitle: item['subtitle'] == null ? null : ctx.resolve(item['subtitle']),
                  price: _priceText(ctx, item['price']),
                  oldPrice: item['old_price'] == null ? null : _priceText(ctx, item['old_price']),
                  emoji: item['emoji']?.toString(),
                  imageAsset: item['image']?.toString(),
                  imageUrl: item['image_url']?.toString(),
                  rating: item['rating'] == null ? null : mfAsDouble(item['rating']),
                  badge: item['badge'] == null ? null : ctx.resolve(item['badge']),
                  accent: accent,
                  outOfStock: mfAsBool(item['out_of_stock']),
                  qty: ctx.qtyOf?.call(id) ?? 0,
                  favourite: ctx.favouriteOf?.call(id) ?? false,
                  onToggleFavourite: ctx.onToggleFavourite == null ? null : () => ctx.onToggleFavourite!(id),
                  onTap: () => ctx.onAction(MfActionSpec(type: 'product', ref: id)),
                  onAdd: () {
                    final action = mfAsMap(item['action']);
                    ctx.onAction(action.isNotEmpty
                        ? MfActionSpec.fromJson(action)
                        : MfActionSpec(type: 'cart.add', ref: id));
                  },
                  onRemove: () => ctx.onAction(MfActionSpec(type: 'cart.remove', ref: id)),
                  width: 162,
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Vertical list of store cards.
///
/// `data.items[]` = { id, name, subtitle, rating, reviews, eta, fee, emoji,
/// image, badge, open, action }.
class MfStoreListSection extends StatelessWidget {
  const MfStoreListSection({super.key, required this.spec, required this.ctx});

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
      padding: EdgeInsets.fromLTRB(ctx.pagePadding, spec.appearance.paddingTop, ctx.pagePadding, spec.appearance.paddingBottom + 4),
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
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const SizedBox(height: 12),
            _StoreCard(item: items[i], ctx: ctx),
          ],
        ],
      ),
    );
  }
}

class _StoreCard extends StatelessWidget {
  const _StoreCard({required this.item, required this.ctx});

  final Map<String, dynamic> item;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final id = mfAsString(item['id']);
    final tone = mfToneColor(item['tone']?.toString(), MfColors.brand);
    final dark = context.isDark;
    final open = mfAsBool(item['open'], true);
    final action = mfAsMap(item['action']);
    final image = item['image']?.toString();
    final emoji = item['emoji']?.toString() ?? '🍽️';
    final rating = item['rating'] == null ? null : mfAsDouble(item['rating']);
    final reviews = item['reviews'] == null ? null : mfAsInt(item['reviews']);
    final eta = item['eta_min'] is num && item['eta_max'] is num
        ? ctx.eta(mfAsInt(item['eta_min']), mfAsInt(item['eta_max']))
        : ctx.resolve(item['eta']);
    final fee = item['fee'] is num ? ctx.money(item['fee'] as num) : ctx.resolve(item['fee']);
    final badge = item['badge'] == null ? null : ctx.resolve(item['badge']);
    final soft = Color.lerp(tone, dark ? MfColors.darkSurface : Colors.white, dark ? 0.74 : 0.86) ?? tone;

    Widget fallback() => Center(child: Text(emoji, style: const TextStyle(fontSize: 38, height: 1.1)));

    return Material(
      color: context.mfSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => ctx.onAction(action.isNotEmpty ? MfActionSpec.fromJson(action) : MfActionSpec(type: 'store', ref: id)),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 84,
                height: 84,
                decoration: BoxDecoration(color: soft, borderRadius: BorderRadius.circular(MfRadii.m)),
                clipBehavior: Clip.antiAlias,
                child: (image != null && image.isNotEmpty)
                    ? Image.asset(image, fit: BoxFit.cover, errorBuilder: (_, __, ___) => fallback())
                    : fallback(),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Text(
                            ctx.resolve(item['name']),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleMedium?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w700),
                          ),
                        ),
                        if (badge != null && badge.isNotEmpty) ...[
                          const SizedBox(width: 6),
                          Flexible(child: MfPill(label: badge, tone: MfTone.brand)),
                        ],
                      ],
                    ),
                    if (item['subtitle'] != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        ctx.resolve(item['subtitle']),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.mfText.bodySmall?.copyWith(color: context.mfMuted, fontSize: 12.5),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        if (rating != null) MfRatingPill(rating: rating, count: reviews, compact: true),
                        if (eta.isNotEmpty) MfEtaPill(label: eta),
                        if (fee.isNotEmpty)
                          Text(
                            fee,
                            style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft, fontWeight: FontWeight.w500),
                          ),
                      ],
                    ),
                    if (!open) ...[
                      const SizedBox(height: 8),
                      MfPill(label: ctx.text('closedNow'), tone: MfTone.red, icon: Icons.do_not_disturb_on_rounded),
                    ],
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(left: 4, top: 28),
                child: Icon(Icons.chevron_right_rounded, color: context.mfMuted, size: 22),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Grid of product cards for module pages and search results.
///
/// `data.items[]` has the same shape as [MfProductRailSection].
class MfProductGridSection extends StatelessWidget {
  const MfProductGridSection({super.key, required this.spec, required this.ctx});

  final MfSectionSpec spec;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final data = spec.data;
    final items = mfAsMapList(data['items']);
    if (items.isEmpty) return const SizedBox.shrink();
    final title = ctx.resolve(data['title']);
    final subtitle = ctx.resolve(data['subtitle']);
    final columns = mfAsInt(data['columns'], 2).clamp(2, 3);
    final accent = mfHexColor(data['accent']?.toString()) ?? spec.appearance.backgroundValue ?? MfColors.brand;

    return Padding(
      padding: EdgeInsets.fromLTRB(ctx.pagePadding, spec.appearance.paddingTop, ctx.pagePadding, spec.appearance.paddingBottom),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (title.isNotEmpty) ...[
            MfSectionHeader(title: title, subtitle: subtitle.isEmpty ? null : subtitle),
            const SizedBox(height: 12),
          ],
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            padding: EdgeInsets.zero,
            itemCount: items.length,
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: columns,
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
              mainAxisExtent: 232,
            ),
            itemBuilder: (context, index) {
              final item = items[index];
              final id = mfAsString(item['id']);
              return MfProductCard(
                title: ctx.resolve(item['title']),
                subtitle: item['subtitle'] == null ? null : ctx.resolve(item['subtitle']),
                price: _priceText(ctx, item['price']),
                oldPrice: item['old_price'] == null ? null : _priceText(ctx, item['old_price']),
                emoji: item['emoji']?.toString(),
                imageAsset: item['image']?.toString(),
                imageUrl: item['image_url']?.toString(),
                rating: item['rating'] == null ? null : mfAsDouble(item['rating']),
                badge: item['badge'] == null ? null : ctx.resolve(item['badge']),
                accent: accent,
                outOfStock: mfAsBool(item['out_of_stock']),
                qty: ctx.qtyOf?.call(id) ?? 0,
                favourite: ctx.favouriteOf?.call(id) ?? false,
                onToggleFavourite: ctx.onToggleFavourite == null ? null : () => ctx.onToggleFavourite!(id),
                onTap: () => ctx.onAction(MfActionSpec(type: 'product', ref: id)),
                onAdd: () => ctx.onAction(MfActionSpec(type: 'cart.add', ref: id)),
                onRemove: () => ctx.onAction(MfActionSpec(type: 'cart.remove', ref: id)),
                width: double.infinity,
              );
            },
          ),
        ],
      ),
    );
  }
}

String _priceText(MfSectionContext ctx, Object? raw) {
  if (raw is num) return ctx.money(raw);
  return ctx.resolve(raw);
}
