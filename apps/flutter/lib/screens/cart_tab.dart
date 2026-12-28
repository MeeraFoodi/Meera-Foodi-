import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_state.dart';
import '../core/catalog.dart';
import '../core/nav.dart';
import '../core/ui.dart';
import '../widgets/route_parts.dart';
import 'product_screen.dart';

/// Cart tab: items stored on this device with quantity steppers, a bill
/// summary and an honest "checkout coming soon" sheet (no order endpoint on
/// the Worker yet).
class CartTab extends StatelessWidget {
  const CartTab({super.key, required this.onRequireAuth});

  final VoidCallback onRequireAuth;

  Color _accentFor(MfCatalog catalog, MfProduct product) {
    final store = catalog.store(product.storeId);
    return switch (store?.service) {
      'grocery' => MfColors.grocery,
      'shop' => MfColors.shops,
      _ => MfColors.brand,
    };
  }

  Future<void> _clearCart(BuildContext context, AppState state) async {
    final ok = await showMfConfirm(
      context: context,
      title: state.t('clearCart'),
      message: state.t('clearCartConfirm'),
      confirmLabel: state.t('clearCart'),
      cancelLabel: state.t('close'),
      destructive: true,
    );
    if (ok == true) {
      await state.clearCart();
    }
  }

  void _checkout(BuildContext context, AppState state) {
    showComingSoonSheet(
      context,
      title: state.t('checkoutSoonTitle'),
      message: state.t('checkoutSoonMsg'),
      closeLabel: state.t('close'),
      icon: Icons.shopping_bag_rounded,
      accent: MfColors.brand,
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final cart = state.cart;
    final products = state.cartProducts;
    final ids = cart.keys.where(products.containsKey).toList(growable: false);
    final subtotal = state.cartSubtotal;
    final delivery = state.cartDelivery;
    final total = subtotal + delivery;
    final count = ids.fold<int>(0, (sum, id) => sum + (cart[id] ?? 0));

    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
            child: Row(
              children: [
                Text(state.t('cartTitle'), style: context.mfText.displaySmall?.copyWith(fontSize: 22)),
                if (count > 0) ...[
                  const SizedBox(width: 8),
                  MfPill(label: digitsFor(isBn, count), tone: MfTone.brand),
                ],
                const Spacer(),
                if (ids.isNotEmpty)
                  TextButton.icon(
                    onPressed: () => _clearCart(context, state),
                    icon: const Icon(Icons.delete_sweep_outlined, size: 18),
                    label: Text(state.t('clearCart')),
                  ),
              ],
            ),
          ),
          Expanded(
            child: ids.isEmpty
                ? MfEmptyState(
                    icon: Icons.shopping_bag_outlined,
                    iconColor: MfColors.brand,
                    title: state.t('cartEmptyTitle'),
                    message: state.t('cartEmptyMsg'),
                    actionLabel: state.t('browseNow'),
                    onAction: () => goTab(context, kTabHome),
                  )
                : ListView(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
                    children: [
                      for (final id in ids) ...[
                        _CartRow(
                          product: products[id]!,
                          qty: cart[id] ?? 0,
                          storeName: state.catalog.storeName(products[id]!.storeId, isBn),
                          accent: _accentFor(state.catalog, products[id]!),
                          image: state.images.product(id),
                          onAdd: () => state.addToCart(id),
                          onRemove: () => state.removeFromCart(id),
                          onDelete: () => state.removeProductFromCart(id),
                          onOpen: () => pushScreen(context, ProductScreen(productId: id)),
                        ),
                        const SizedBox(height: 10),
                      ],
                      const SizedBox(height: 6),
                      _BillCard(
                        subtotal: subtotal,
                        delivery: delivery,
                        total: total,
                        isBn: isBn,
                        strings: state.t,
                      ),
                      const SizedBox(height: 12),
                      MfNoticeBanner(
                        message: state.t('checkoutSoonMsg'),
                        icon: Icons.info_outline_rounded,
                        color: MfColors.brand,
                      ),
                    ],
                  ),
          ),
          if (ids.isNotEmpty)
            MfSummaryFooter(
              label: state.t('cartTotal'),
              value: moneyFor(isBn, total),
              caption: isBn ? '${digitsFor(true, count)} টি পণ্য' : '$count items',
              actionLabel: state.t('checkout'),
              actionIcon: Icons.arrow_forward_rounded,
              onAction: () => _checkout(context, state),
            ),
        ],
      ),
    );
  }
}

class _CartRow extends StatelessWidget {
  const _CartRow({
    required this.product,
    required this.qty,
    required this.storeName,
    required this.accent,
    required this.image,
    required this.onAdd,
    required this.onRemove,
    required this.onDelete,
    required this.onOpen,
  });

  final MfProduct product;
  final int qty;
  final String storeName;
  final Color accent;
  final String? image;
  final VoidCallback onAdd;
  final VoidCallback onRemove;
  final VoidCallback onDelete;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final isBn = AppScope.of(context).isBn;
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(MfRadii.m),
            child: Container(
              width: 68,
              height: 68,
              color: accent.withValues(alpha: context.isDark ? 0.22 : 0.10),
              alignment: Alignment.center,
              child: image != null
                  ? Image.asset(image!, width: 68, height: 68, fit: BoxFit.cover, errorBuilder: (_, __, ___) => _emoji())
                  : _emoji(),
            ),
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
                      child: GestureDetector(
                        onTap: onOpen,
                        behavior: HitTestBehavior.opaque,
                        child: Text(
                          product.label(isBn),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: context.mfText.titleMedium?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700, height: 1.3),
                        ),
                      ),
                    ),
                    InkWell(
                      onTap: onDelete,
                      borderRadius: BorderRadius.circular(20),
                      child: Padding(
                        padding: const EdgeInsets.all(4),
                        child: Icon(Icons.close_rounded, size: 18, color: context.mfMuted),
                      ),
                    ),
                  ],
                ),
                Text(
                  storeName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Text(
                      moneyFor(isBn, product.price * qty),
                      style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700, color: accent),
                    ),
                    const Spacer(),
                    MfQtyStepper(
                      qty: qty,
                      onAdd: onAdd,
                      onRemove: onRemove,
                      accent: accent,
                      height: 38,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _emoji() => Text(product.emoji, style: const TextStyle(fontSize: 30, height: 1.1));
}

class _BillCard extends StatelessWidget {
  const _BillCard({
    required this.subtotal,
    required this.delivery,
    required this.total,
    required this.isBn,
    required this.strings,
  });

  final int subtotal;
  final int delivery;
  final int total;
  final bool isBn;
  final String Function(String key) strings;

  @override
  Widget build(BuildContext context) {
    Widget row(String label, String value, {bool strong = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 5),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: context.mfText.bodyMedium?.copyWith(
                    fontWeight: strong ? FontWeight.w700 : FontWeight.w400,
                    color: strong ? context.mfInk : context.mfInkSoft,
                  ),
                ),
              ),
              Text(
                value,
                style: context.mfText.titleSmall?.copyWith(
                  fontSize: strong ? 16 : 14,
                  fontWeight: strong ? FontWeight.w700 : FontWeight.w600,
                ),
              ),
            ],
          ),
        );

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          row(strings('cartSubtotal'), moneyFor(isBn, subtotal)),
          row(
            strings('cartDelivery'),
            delivery == 0 ? strings('freeDelivery') : moneyFor(isBn, delivery),
          ),
          const Padding(padding: EdgeInsets.symmetric(vertical: 6), child: MfDashedDivider()),
          row(strings('cartTotal'), moneyFor(isBn, total), strong: true),
        ],
      ),
    );
  }
}
