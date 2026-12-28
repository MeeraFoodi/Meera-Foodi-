import 'package:flutter/material.dart';

import '../theme.dart';
import '../tokens.dart';
import 'pills.dart';

/// Product tile used in rails, module pages and search results.
///
/// Either [imageAsset] (bundled photo) or [emoji] is shown in the media area.
class MfProductCard extends StatelessWidget {
  const MfProductCard({
    super.key,
    required this.title,
    required this.price,
    this.subtitle,
    this.imageAsset,
    this.imageUrl,
    this.emoji,
    this.accent = MfColors.brand,
    this.oldPrice,
    this.rating,
    this.badge,
    this.qty = 0,
    this.onTap,
    this.onAdd,
    this.onRemove,
    this.width = 168,
    this.favourite = false,
    this.onToggleFavourite,
    this.outOfStock = false,
  });

  final String title;
  final String price;
  final String? subtitle;
  final String? imageAsset;
  final String? imageUrl;
  final String? emoji;
  final Color accent;
  final String? oldPrice;
  final double? rating;
  final String? badge;
  final int qty;
  final VoidCallback? onTap;
  final VoidCallback? onAdd;
  final VoidCallback? onRemove;
  final double width;
  final bool favourite;
  final VoidCallback? onToggleFavourite;
  final bool outOfStock;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final media = Container(
      height: 108,
      width: double.infinity,
      color: dark ? accent.withValues(alpha: 0.16) : accent.withValues(alpha: 0.09),
      child: _buildMedia(context, accent),
    );

    return SizedBox(
      width: width,
      child: Material(
        color: context.mfSurface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(MfRadii.l),
          side: BorderSide(color: context.mfLine, width: 1.1),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Stack(
                children: [
                  media,
                  if (badge != null)
                    Positioned(
                      left: 8,
                      top: 8,
                      child: MfPill(label: badge!, tone: _toneFor(accent), filled: true),
                    ),
                  if (onToggleFavourite != null)
                    Positioned(
                      right: 6,
                      top: 6,
                      child: Material(
                        color: dark ? const Color(0x99000000) : const Color(0xCCFFFFFF),
                        shape: const CircleBorder(),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: onToggleFavourite,
                          child: SizedBox(
                            width: 36,
                            height: 36,
                            child: Icon(
                              favourite ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                              size: 18,
                              color: favourite ? MfColors.red : context.mfInkSoft,
                            ),
                          ),
                        ),
                      ),
                    ),
                  if (outOfStock)
                    Positioned.fill(
                      child: Container(
                        color: (dark ? Colors.black : Colors.white).withValues(alpha: 0.55),
                        alignment: Alignment.center,
                        child: MfPill(label: 'Stock out', tone: MfTone.red),
                      ),
                    ),
                ],
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 10, 10, 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, height: 1.3),
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.mfText.bodySmall?.copyWith(color: context.mfMuted, fontSize: 11.5),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              MfPriceText(price: price, oldPrice: oldPrice, size: 14.5, color: accent),
                              if (rating != null)
                                Padding(
                                  padding: const EdgeInsets.only(top: 4),
                                  child: MfRatingPill(rating: rating!, compact: true),
                                ),
                            ],
                          ),
                        ),
                        if (onAdd != null)
                          _AddButton(qty: qty, accent: accent, onAdd: onAdd, onRemove: onRemove, enabled: !outOfStock),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  MfTone _toneFor(Color accent) {
    if (accent == MfColors.grocery) return MfTone.green;
    if (accent == MfColors.ride) return MfTone.blue;
    if (accent == MfColors.shops) return MfTone.violet;
    if (accent == MfColors.parcel) return MfTone.brown;
    if (accent == MfColors.red) return MfTone.red;
    return MfTone.brand;
  }

  Widget _buildMedia(BuildContext context, Color accent) {
    Widget fallback() {
      if (emoji != null) {
        return Center(child: Text(emoji!, style: const TextStyle(fontSize: 46, height: 1.1)));
      }
      return Center(child: Icon(Icons.restaurant_menu_rounded, size: 40, color: accent.withValues(alpha: 0.75)));
    }

    final provider = imageUrl != null && imageUrl!.startsWith('http')
        ? NetworkImage(imageUrl!)
        : (imageAsset != null && imageAsset!.isNotEmpty ? AssetImage(imageAsset!) as ImageProvider : null);
    if (provider == null) return fallback();
    return Image(
      image: provider,
      fit: BoxFit.cover,
      width: double.infinity,
      height: 108,
      errorBuilder: (_, __, ___) => fallback(),
      frameBuilder: (context, child, frame, wasSync) {
        if (wasSync) return child;
        return AnimatedOpacity(
          opacity: frame == null ? 0 : 1,
          duration: MfDurations.normal,
          child: child,
        );
      },
    );
  }
}

class _AddButton extends StatelessWidget {
  const _AddButton({required this.qty, required this.accent, this.onAdd, this.onRemove, this.enabled = true});

  final int qty;
  final Color accent;
  final VoidCallback? onAdd;
  final VoidCallback? onRemove;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    if (qty <= 0) {
      return SizedBox(
        width: 40,
        height: 40,
        child: Material(
          color: enabled ? accent : accent.withValues(alpha: 0.4),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: enabled ? onAdd : null,
            child: const Icon(Icons.add_rounded, size: 22, color: Colors.white),
          ),
        ),
      );
    }
    return Container(
      height: 40,
      decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(12)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _step(context, Icons.remove_rounded, onRemove),
          SizedBox(
            width: 24,
            child: Text(
              '$qty',
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontFamily: MfTheme.fontDisplay,
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: Colors.white,
              ),
            ),
          ),
          _step(context, Icons.add_rounded, onAdd),
        ],
      ),
    );
  }

  Widget _step(BuildContext context, IconData icon, VoidCallback? onTap) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: SizedBox(width: 34, height: 40, child: Icon(icon, size: 18, color: Colors.white)),
      ),
    );
  }
}

/// Larger quantity stepper used on product detail and cart rows.
class MfQtyStepper extends StatelessWidget {
  const MfQtyStepper({
    super.key,
    required this.qty,
    required this.onAdd,
    required this.onRemove,
    this.accent = MfColors.brand,
    this.min = 0,
    this.height = 44,
  });

  final int qty;
  final VoidCallback onAdd;
  final VoidCallback onRemove;
  final Color accent;
  final int min;
  final double height;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    return Container(
      height: height,
      decoration: BoxDecoration(
        color: dark ? accent.withValues(alpha: 0.22) : accent.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(MfRadii.s),
        border: Border.all(color: accent.withValues(alpha: 0.35), width: 1.1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _btn(Icons.remove_rounded, qty > min ? onRemove : null, accent),
          SizedBox(
            width: 30,
            child: Text(
              '$qty',
              textAlign: TextAlign.center,
              style: context.mfText.titleMedium?.copyWith(color: accent, fontSize: 15),
            ),
          ),
          _btn(Icons.add_rounded, onAdd, accent),
        ],
      ),
    );
  }

  Widget _btn(IconData icon, VoidCallback? onTap, Color accent) {
    return Material(
      color: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.s)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: SizedBox(
          width: 42,
          height: height,
          child: Icon(icon, size: 20, color: onTap == null ? accent.withValues(alpha: 0.35) : accent),
        ),
      ),
    );
  }
}
