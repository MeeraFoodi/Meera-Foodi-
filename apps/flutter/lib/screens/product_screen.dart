import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_state.dart';
import '../core/catalog.dart';
import '../core/nav.dart';
import '../core/ui.dart';
import 'store_screen.dart';

/// Product detail page with bundled photo, size / variant chips, quantity
/// stepper and add-to-cart bar. The selected variant is stored with the cart
/// line and priced by the Worker at checkout.
class ProductScreen extends StatefulWidget {
  const ProductScreen({super.key, required this.productId});

  final String productId;

  @override
  State<ProductScreen> createState() => _ProductScreenState();
}

class _ProductScreenState extends State<ProductScreen> {
  int _variant = 0;

  Color _accentFor(MfStore? store) => switch (store?.service) {
        'grocery' => MfColors.grocery,
        'shop' => MfColors.shops,
        _ => MfColors.brand,
      };

  String? _serviceLabel(AppState state, MfStore? store) => switch (store?.service) {
        'food' => state.t('mFood'),
        'grocery' => state.t('mGrocery'),
        'shop' => state.t('mShops'),
        _ => null,
      };

  MfTone _serviceTone(MfStore? store) => switch (store?.service) {
        'grocery' => MfTone.green,
        'shop' => MfTone.violet,
        _ => MfTone.brand,
      };

  int _variantIndexFor(AppState state) {
    final product = state.catalog.product(widget.productId);
    final len = product?.variants.length ?? 0;
    return len == 0 ? 0 : _variant.clamp(0, len - 1);
  }

  Future<void> _add(BuildContext context) async {
    final state = AppScope.read(context);
    final product = state.catalog.product(widget.productId);
    if (product == null || product.outOfStock) return;
    await state.addToCart(widget.productId, variant: _variantIndexFor(state));
    if (!context.mounted) return;
    showMfToast(context, state.t('itemAdded'), tone: MfToastTone.success);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final dark = context.isDark;
    final product = state.catalog.product(widget.productId);
    if (product == null) {
      return Scaffold(
        appBar: AppBar(),
        body: MfEmptyState(
          icon: Icons.search_off_rounded,
          title: state.t('notFoundTitle'),
          message: state.t('notFoundMsg'),
        ),
      );
    }
    final store = state.catalog.store(product.storeId);
    final accent = _accentFor(store);
    final image = state.images.product(product.id);
    final variants = product.variants;
    final variantIndex = variants.isEmpty ? 0 : _variant.clamp(0, variants.length - 1);
    final delta = variants.isEmpty ? 0 : variants[variantIndex].delta;
    final price = product.price + delta;
    final oldPrice = mfOldPriceFor(product);
    final qty = state.qtyOf(product.id, variant: variantIndex);
    final fav = state.isFavourite(product.id);
    final topInset = MediaQuery.paddingOf(context).top;

    return Scaffold(
      body: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              padding: EdgeInsets.zero,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SizedBox(
                    height: 290,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        ClipRRect(
                          borderRadius: const BorderRadius.vertical(bottom: Radius.circular(30)),
                          child: ColoredBox(
                            color: accent.withValues(alpha: dark ? 0.20 : 0.10),
                            child: image != null
                                ? Image.asset(
                                    image,
                                    fit: BoxFit.cover,
                                    semanticLabel: product.label(isBn),
                                    errorBuilder: (_, __, ___) => _BigEmoji(emoji: product.emoji),
                                  )
                                : product.imageUrl.isNotEmpty
                                    ? Image.network(
                                        product.imageUrl,
                                        fit: BoxFit.cover,
                                        semanticLabel: product.label(isBn),
                                        errorBuilder: (_, __, ___) => _BigEmoji(emoji: product.emoji),
                                      )
                                    : _BigEmoji(emoji: product.emoji),
                          ),
                        ),
                        Positioned(
                          top: topInset + 8,
                          left: 12,
                          right: 12,
                          child: Row(
                            children: [
                              MfIconButton(
                                icon: Icons.arrow_back_rounded,
                                tooltip: state.t('back'),
                                background: context.mfSurface,
                                foreground: context.mfInk,
                                onPressed: () => Navigator.of(context).maybePop(),
                                size: 44,
                              ),
                              const Spacer(),
                              MfIconButton(
                                icon: fav ? Icons.favorite_rounded : Icons.favorite_border_rounded,
                                tooltip: state.t('favTitle'),
                                background: context.mfSurface,
                                foreground: fav ? MfColors.red : context.mfInk,
                                onPressed: () => toggleFavourite(context, product.id),
                                size: 44,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (store != null)
                          GestureDetector(
                            onTap: () => pushScreen(context, StoreScreen(storeId: store.id)),
                            behavior: HitTestBehavior.opaque,
                            child: Row(
                              children: [
                                Icon(Icons.storefront_rounded, size: 17, color: accent),
                                const SizedBox(width: 6),
                                Flexible(
                                  child: Text(
                                    store.label(isBn),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: context.mfText.labelLarge?.copyWith(fontSize: 13.5, color: accent),
                                  ),
                                ),
                                Icon(Icons.chevron_right_rounded, size: 18, color: accent),
                              ],
                            ),
                          ),
                        const SizedBox(height: 6),
                        Text(
                          product.label(isBn),
                          style: context.mfText.displaySmall?.copyWith(fontSize: 23, height: 1.25),
                        ),
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          children: [
                            if (product.tag == 'best')
                              MfPill(label: state.t('badgeBest'), tone: MfTone.brand, icon: Icons.star_rounded),
                            if (product.tag == 'new')
                              MfPill(label: state.t('badgeNew'), tone: MfTone.green, icon: Icons.auto_awesome_rounded),
                            if (_serviceLabel(state, store) != null)
                              MfPill(label: _serviceLabel(state, store)!, tone: _serviceTone(store)),
                            if (product.outOfStock)
                              MfPill(label: state.t('stockOut'), tone: MfTone.red),
                            MfPill(label: state.catalog.catLabel(product.cat, isBn), tone: MfTone.neutral),
                          ],
                        ),
                        const SizedBox(height: 14),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              moneyFor(isBn, price),
                              style: context.mfText.displaySmall?.copyWith(
                                fontSize: 25,
                                fontWeight: FontWeight.w800,
                                color: accent,
                                height: 1.1,
                              ),
                            ),
                            if (oldPrice != null) ...[
                              const SizedBox(width: 8),
                              Padding(
                                padding: const EdgeInsets.only(bottom: 3),
                                child: Text(
                                  moneyFor(isBn, oldPrice),
                                  style: context.mfText.bodyMedium?.copyWith(
                                    fontSize: 14,
                                    color: context.mfMuted,
                                    decoration: TextDecoration.lineThrough,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        if (variants.isNotEmpty) ...[
                          const SizedBox(height: 18),
                          Text(
                            state.t('variantLabel'),
                            style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              for (var i = 0; i < variants.length; i++)
                                MfChip(
                                  label: variants[i].delta > 0
                                      ? '${variants[i].label(isBn)} · +${moneyFor(isBn, variants[i].delta)}'
                                      : variants[i].label(isBn),
                                  selected: i == variantIndex,
                                  accent: accent,
                                  onTap: () => setState(() => _variant = i),
                                ),
                            ],
                          ),
                        ],
                        const SizedBox(height: 18),
                        Text(
                          state.t('aboutProduct'),
                          style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          product.desc(isBn),
                          style: context.mfText.bodyMedium?.copyWith(fontSize: 14.5, height: 1.6, color: context.mfInkSoft),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          Container(
            decoration: BoxDecoration(
              color: context.mfSurface,
              border: Border(top: BorderSide(color: context.mfLine, width: 1.1)),
              boxShadow: MfShadows.floating(Theme.of(context).brightness),
            ),
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                child: product.outOfStock
                    ? MfButton(
                        label: state.t('stockOut'),
                        icon: Icons.remove_shopping_cart_rounded,
                        color: MfColors.muted,
                        onPressed: null,
                      )
                    : qty == 0
                    ? MfButton(
                        label: state.t('addToCart'),
                        icon: Icons.add_shopping_cart_rounded,
                        color: accent,
                        onPressed: () => _add(context),
                      )
                    : Row(
                        children: [
                          MfQtyStepper(
                            qty: qty,
                            onAdd: () => state.addToCart(product.id, variant: variantIndex),
                            onRemove: () => state.removeFromCart(product.id, variant: variantIndex),
                            accent: accent,
                            height: 48,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: MfButton(
                              label: '${state.t('viewCart')} · ${moneyFor(isBn, price * qty)}',
                              icon: Icons.shopping_bag_rounded,
                              color: accent,
                              onPressed: () => goTab(context, kTabCart),
                            ),
                          ),
                        ],
                      ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _BigEmoji extends StatelessWidget {
  const _BigEmoji({required this.emoji});

  final String emoji;

  @override
  Widget build(BuildContext context) {
    return Center(child: Text(emoji, style: const TextStyle(fontSize: 120, height: 1.1)));
  }
}
