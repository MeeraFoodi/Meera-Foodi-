import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_state.dart';
import '../core/catalog.dart';
import '../core/nav.dart';
import '../core/ui.dart';
import '../widgets/order_parts.dart';
import '../widgets/route_parts.dart';
import 'order_track_screen.dart';
import 'product_screen.dart';

/// Cart tab: items stored on this device grouped by store with variant-aware
/// quantity steppers, a bill summary and real cash-on-delivery checkout.
/// A single store uses `POST /v1/orders`; multiple stores are checked out
/// together with `POST /v1/orders/multi` (one order per store).
class CartTab extends StatelessWidget {
  const CartTab({super.key, required this.onRequireAuth});

  final VoidCallback onRequireAuth;

  Color _accentFor(MfProduct product, AppState state) {
    final store = state.catalog.store(product.storeId);
    return mfOrderAccent(store?.service ?? 'food');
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

  Future<void> _checkout(BuildContext context, AppState state) async {
    if (state.cartStoreIds.isEmpty) return;
    final orders = await showMfOrderCheckoutSheet(context);
    if (orders == null || orders.isEmpty || !context.mounted) return;
    if (orders.length == 1) {
      showMfToast(context, state.t('orderPlacedToast'), tone: MfToastTone.success);
      await pushScreen<void>(context, OrderTrackScreen(orderId: orders.first.id));
      return;
    }
    final anyApplied = orders.any((o) => o.discount > 0);
    final anySkipped = orders.any((o) => o.couponSkipped.isNotEmpty);
    showMfToast(
      context,
      anySkipped && !anyApplied
          ? state.t('orderMultiPlacedOneCouponSkipped')
          : state.t('orderMultiPlacedToast').replaceAll('{n}', digitsFor(state.isBn, orders.length)),
      tone: MfToastTone.success,
    );
    goTab(context, kTabOrders);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final lines = state.cartLines;
    final ids = lines.map((l) => l.key).toList(growable: false);
    final subtotal = state.cartSubtotal;
    final delivery = state.cartDelivery;
    final total = subtotal + delivery;
    final count = lines.fold<int>(0, (sum, l) => sum + l.qty);
    final storeIds = state.cartStoreIds;
    final groups = state.cartGroups;
    final mixed = groups.length > 1;

    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
            child: Row(
              children: [
                Flexible(
                  child: Text(
                    state.t('cartTitle'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.displaySmall?.copyWith(fontSize: 22),
                  ),
                ),
                if (count > 0) ...[
                  const SizedBox(width: 8),
                  MfPill(label: digitsFor(isBn, count), tone: MfTone.brand),
                ],
                const Spacer(),
                if (ids.isNotEmpty)
                  IconButton(
                    tooltip: state.t('clearCart'),
                    onPressed: () => _clearCart(context, state),
                    icon: const Icon(Icons.delete_sweep_outlined),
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
                      if (groups.length > 1) ...[
                        MfNoticeBanner(
                          message: '${state.t('orderMixedStoreTitle')} — ${state.t('orderMixedStoreMsg')}',
                          icon: Icons.storefront_rounded,
                          color: MfColors.amber,
                        ),
                        const SizedBox(height: 10),
                      ],
                      for (var gi = 0; gi < groups.length; gi++) ...[
                        if (groups.length > 1) ...[
                          Row(
                            children: [
                              Text(
                                state.catalog.store(groups[gi].storeId)?.emoji ?? '🏪',
                                style: const TextStyle(fontSize: 16, height: 1.1),
                              ),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  state.catalog.storeName(groups[gi].storeId, isBn),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w800),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Text(
                                groups[gi].deliveryFee == 0
                                    ? state.t('freeDelivery')
                                    : '${state.t('cartDelivery')}: ${moneyFor(isBn, groups[gi].deliveryFee)}',
                                style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted, fontWeight: FontWeight.w600),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                        ],
                        for (final line in groups[gi].lines) ...[
                          _CartRow(
                            line: line,
                            storeName: state.catalog.storeName(line.product.storeId, isBn),
                            accent: _accentFor(line.product, state),
                            image: state.images.product(line.product.id),
                            onAdd: () => state.addToCart(line.product.id, variant: line.variantIndex),
                            onRemove: () => state.removeFromCart(line.product.id, variant: line.variantIndex),
                            onDelete: () => state.removeLineFromCart(line.key),
                            onOpen: () => pushScreen(context, ProductScreen(productId: line.product.id)),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (gi < groups.length - 1) const SizedBox(height: 4),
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
                        message: state.t('orderCashNote'),
                        icon: Icons.payments_rounded,
                        color: state.catalog.store(storeIds.first)?.service == 'grocery'
                            ? MfColors.grocery
                            : MfColors.brand,
                      ),
                    ],
                  ),
          ),
          if (ids.isNotEmpty)
            MfSummaryFooter(
              label: state.t('cartTotal'),
              value: moneyFor(isBn, total),
              caption: isBn ? '${digitsFor(true, count)} টি পণ্য' : '$count items',
              actionLabel: mixed
                  ? state.t('orderMultiStoresSubtitle').replaceAll('{n}', digitsFor(isBn, groups.length))
                  : state.t('checkout'),
              actionIcon: mixed ? Icons.storefront_rounded : Icons.arrow_forward_rounded,
              onAction: () => _checkout(context, state),
            ),
        ],
      ),
    );
  }
}

class _CartRow extends StatelessWidget {
  const _CartRow({
    required this.line,
    required this.storeName,
    required this.accent,
    required this.image,
    required this.onAdd,
    required this.onRemove,
    required this.onDelete,
    required this.onOpen,
  });

  final MfCartLine line;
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
    final product = line.product;
    final variant = line.variantLabel(isBn);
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
                  variant.isEmpty ? storeName : '$storeName · $variant',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Text(
                      moneyFor(isBn, line.lineTotal),
                      style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700, color: accent),
                    ),
                    const Spacer(),
                    MfQtyStepper(
                      qty: line.qty,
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

  Widget _emoji() => Text(line.product.emoji, style: const TextStyle(fontSize: 30, height: 1.1));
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
