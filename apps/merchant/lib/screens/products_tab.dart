import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import '../widgets/common.dart';
import '../widgets/header.dart';
import 'product_edit_screen.dart';

/// Products tab: the shop catalogue managed by the merchant. New or edited
/// products go to admin moderation (`pending`) and only appear in the
/// customer app once approved.
class ProductsTab extends StatefulWidget {
  const ProductsTab({super.key});

  @override
  State<ProductsTab> createState() => _ProductsTabState();
}

class _ProductsTabState extends State<ProductsTab> {
  String _filter = 'all';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final ws = WorkspaceScope.of(context);
      if (!ws.productsLoaded && !ws.homeLoading) {
        unawaited(ws.refreshProducts().catchError((_) {}));
      }
    });
  }

  bool _matches(MfProduct p, String f) {
    if (f == 'all') return true;
    if (f == 'pending') return p.status != 'approved' && p.status != 'rejected';
    return p.status == f;
  }

  Future<void> _edit([MfProduct? product]) async {
    await Navigator.of(context).push(
      MaterialPageRoute<bool>(builder: (_) => ProductEditScreen(product: product)),
    );
  }

  Future<void> _delete(MfProduct p) async {
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    final ok = await showMfConfirm(
      context: context,
      title: state.t('productDeleteTitle'),
      message: state.t('productDeleteMsg', args: {'name': p.displayName(state.isBn)}),
      confirmLabel: state.t('productDeleteConfirm'),
      cancelLabel: state.t('cancel'),
      destructive: true,
    );
    if (ok != true || !mounted) return;
    try {
      await ws.deleteProduct(p.id);
      if (!mounted) return;
      showMfToast(context, state.t('productDeleted'), tone: MfToastTone.success);
    } on MerchantApiException catch (e) {
      if (!mounted || e.isAuthError) return;
      showMfToast(context, merchantErrorText(state, e), tone: MfToastTone.error);
    } catch (_) {
      if (!mounted) return;
      showMfToast(context, state.t('unknownError'), tone: MfToastTone.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final ws = WorkspaceScope.of(context);
    final isBn = state.isBn;
    final products = ws.products;
    final filtered = products.where((p) => _matches(p, _filter)).toList(growable: false);
    final loading = ws.productsLoading && !ws.productsLoaded && products.isEmpty;
    final err = ws.productsError;
    final atLimit = products.length >= ws.productLimit;

    final filters = <(String, String)>[
      ('all', state.t('productsFilterAll')),
      ('pending', state.t('productsFilterPending')),
      ('approved', state.t('productsFilterApproved')),
      ('rejected', state.t('productsFilterRejected')),
    ];

    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('productsTitle'),
            subtitle: state.t('productsCount', args: {'n': digitsFor(isBn, products.length)}),
            accent: MerchantColors.primary,
            showBack: false,
            bottomPadding: 16,
            trailing: MfIconButton(
              icon: Icons.add_rounded,
              foreground: Colors.white,
              background: Colors.white.withValues(alpha: 0.16),
              tooltip: state.t('productsAdd'),
              size: 42,
              iconSize: 24,
              onPressed: atLimit ? null : () => _edit(),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              color: MerchantColors.primary,
              onRefresh: () => ws.refreshProducts(),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(0, 12, 0, 28),
                children: [
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Row(
                      children: [
                        for (final (code, label) in filters) ...[
                          MfChip(
                            label: '$label · ${digitsFor(isBn, products.where((p) => _matches(p, code)).length)}',
                            selected: _filter == code,
                            accent: MerchantColors.primary,
                            onTap: () => setState(() => _filter = code),
                          ),
                          if (code != filters.last.$1) const SizedBox(width: 8),
                        ],
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        MfNotice(icon: Icons.verified_outlined, message: state.t('productsSub')),
                        if (atLimit) ...[
                          const SizedBox(height: 10),
                          MfNotice(
                            icon: Icons.warning_amber_rounded,
                            color: MfColors.parcel,
                            message: state.t('productLimit'),
                          ),
                        ],
                        const SizedBox(height: 12),
                        if (err != null && products.isNotEmpty) ...[
                          MfNotice(
                            icon: Icons.wifi_off_rounded,
                            color: MfColors.red,
                            message: err is MerchantApiException ? merchantErrorText(state, err) : state.t('serverError'),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (loading)
                          MfLoadingBox(height: 280, label: state.t('refresh'))
                        else if (err != null && products.isEmpty)
                          MfSectionCard(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            child: MfEmptyState(
                              icon: Icons.wifi_off_rounded,
                              iconColor: MfColors.danger,
                              title: state.t('productsTitle'),
                              message: err is MerchantApiException
                                  ? merchantErrorText(state, err)
                                  : state.t('serverError'),
                              actionLabel: state.t('retry'),
                              onAction: () => ws.refreshProducts(),
                              compact: true,
                            ),
                          )
                        else if (products.isEmpty)
                          MfSectionCard(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: MfEmptyState(
                              icon: Icons.inventory_2_outlined,
                              iconColor: MerchantColors.primary,
                              title: state.t('productsEmptyTitle'),
                              message: state.t('productsEmptyMsg'),
                              actionLabel: atLimit ? null : state.t('productsAdd'),
                              onAction: atLimit ? null : () => _edit(),
                              compact: true,
                            ),
                          )
                        else if (filtered.isEmpty)
                          MfSectionCard(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: MfEmptyState(
                              icon: Icons.filter_alt_off_outlined,
                              iconColor: MerchantColors.primary,
                              title: state.t('productsEmptyTitle'),
                              message: state.t('orderEmptyFilterMsg'),
                              compact: true,
                            ),
                          )
                        else ...[
                          for (final p in filtered) ...[
                            _ProductCard(
                              key: ValueKey('product-${p.id}-${p.status}-${p.updatedAt}'),
                              product: p,
                              onEdit: () => _edit(p),
                              onDelete: () => _delete(p),
                            ),
                            const SizedBox(height: 10),
                          ],
                          if (!atLimit) ...[
                            const SizedBox(height: 2),
                            MfButton(
                              label: state.t('productsAdd'),
                              icon: Icons.add_rounded,
                              variant: MfButtonVariant.outline,
                              onPressed: () => _edit(),
                            ),
                          ],
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ProductCard extends StatelessWidget {
  const _ProductCard({super.key, required this.product, required this.onEdit, required this.onDelete});

  final MfProduct product;
  final VoidCallback onEdit;
  final VoidCallback onDelete;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final dark = context.isDark;
    final p = product;
    final imageSrc = p.imageUrl.isNotEmpty ? p.imageUrl : mediaUrl(state, p.image);
    final stockText = p.stock == null
        ? state.t('productNoLimit')
        : (p.stock! <= 0 ? state.t('productStockOut') : state.t('productStockLeft', args: {'n': digitsFor(isBn, p.stock!)}));

    return MfSectionCard(
      onTap: onEdit,
      padding: const EdgeInsets.fromLTRB(12, 12, 10, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(MfRadii.m),
                child: SizedBox(
                  width: 74,
                  height: 74,
                  child: imageSrc.isEmpty
                      ? Container(
                          color: context.mfSurface2,
                          child: Icon(Icons.image_outlined, size: 28, color: context.mfMuted),
                        )
                      : Image.network(
                          imageSrc,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => Container(
                            color: context.mfSurface2,
                            child: Icon(Icons.image_outlined, size: 28, color: context.mfMuted),
                          ),
                        ),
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
                          child: Text(
                            p.displayName(isBn),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700, height: 1.3),
                          ),
                        ),
                        const SizedBox(width: 6),
                        MfPill(
                          label: productStatusText(state, p.status),
                          tone: productTone(p.status),
                        ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      [
                        categoryName(state, p.category),
                        if (p.unit.isNotEmpty) p.unit,
                      ].join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Text(
                          moneyFor(isBn, p.price),
                          style: context.mfText.titleSmall?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w800, color: MerchantColors.primary),
                        ),
                        const SizedBox(width: 8),
                        Container(width: 3, height: 3, decoration: BoxDecoration(color: context.mfMuted, shape: BoxShape.circle)),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            stockText,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.bodySmall?.copyWith(
                              fontSize: 12,
                              color: p.stock != null && p.stock! <= 0 ? MfColors.red : context.mfInkSoft,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (p.status == 'rejected' && p.rejectReason.isNotEmpty) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
              decoration: BoxDecoration(
                color: dark ? const Color(0xFF3A1A1D) : MfColors.redSoft,
                borderRadius: BorderRadius.circular(MfRadii.s),
              ),
              child: Text(
                state.t('productRejectReason', args: {'r': p.rejectReason}),
                style: context.mfText.bodySmall?.copyWith(
                  fontSize: 12,
                  height: 1.4,
                  color: dark ? const Color(0xFFFFB4BA) : const Color(0xFF9B1C27),
                ),
              ),
            ),
          ],
          if (p.status != 'approved' && p.status != 'rejected') ...[
            const SizedBox(height: 8),
            Row(
              children: [
                Icon(Icons.hourglass_top_rounded, size: 14, color: context.mfMuted),
                const SizedBox(width: 5),
                Expanded(
                  child: Text(
                    state.t('productPendingNote'),
                    style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                  ),
                ),
              ],
            ),
          ],
          const SizedBox(height: 8),
          Divider(height: 1, color: context.mfLine),
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: Text(
                  p.description,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                ),
              ),
              TextButton.icon(
                onPressed: onEdit,
                icon: const Icon(Icons.edit_outlined, size: 16),
                label: Text(state.t('edit')),
                style: TextButton.styleFrom(
                  minimumSize: const Size(48, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  visualDensity: VisualDensity.compact,
                ),
              ),
              TextButton.icon(
                onPressed: onDelete,
                icon: const Icon(Icons.delete_outline_rounded, size: 16),
                label: Text(state.t('delete')),
                style: TextButton.styleFrom(
                  foregroundColor: MfColors.red,
                  minimumSize: const Size(48, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  visualDensity: VisualDensity.compact,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
