import 'package:flutter/material.dart';
import 'package:meera_screens/meera_screens.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/ui.dart';

/// Store page: hero band with the store's colours, promo, full product grid
/// and key info (rating, delivery time, fee).
class StoreScreen extends StatelessWidget {
  const StoreScreen({super.key, required this.storeId});

  final String storeId;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final store = state.catalog.store(storeId);
    if (store == null) {
      return Scaffold(
        appBar: AppBar(),
        body: MfEmptyState(
          icon: Icons.storefront_outlined,
          title: state.t('notFoundTitle'),
          message: state.t('notFoundMsg'),
        ),
      );
    }
    final isBn = state.isBn;
    final c1 = mfHexColor(store.c1) ?? MfColors.brand;
    final c2 = mfHexColor(store.c2) ?? MfColors.amber;
    final accent = switch (store.service) {
      'grocery' => MfColors.grocery,
      'shop' => MfColors.shops,
      'pharmacy' => MfColors.skyBlue,
      _ => MfColors.brand,
    };
    final products = state.catalog.productsOfStore(store.id);
    final ctx = mfSectionContext(context);
    final topInset = MediaQuery.paddingOf(context).top;

    return Scaffold(
      body: SingleChildScrollView(
        padding: EdgeInsets.zero,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [c1, c2],
                ),
                borderRadius: const BorderRadius.vertical(bottom: Radius.circular(30)),
              ),
              clipBehavior: Clip.antiAlias,
              child: Stack(
                children: [
                  Positioned(
                    right: -40,
                    top: -50,
                    child: Container(
                      width: 170,
                      height: 170,
                      decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.10)),
                    ),
                  ),
                  Padding(
                    padding: EdgeInsets.fromLTRB(12, topInset + 8, 16, 20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        MfIconButton(
                          icon: Icons.arrow_back_rounded,
                          foreground: Colors.white,
                          background: Colors.black.withValues(alpha: 0.18),
                          tooltip: state.t('back'),
                          onPressed: () => Navigator.of(context).maybePop(),
                          size: 44,
                        ),
                        const SizedBox(height: 10),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 72,
                              height: 72,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(22),
                              ),
                              child: Text(store.emoji, style: const TextStyle(fontSize: 38, height: 1.1)),
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    store.label(isBn),
                                    style: const TextStyle(
                                      fontFamily: MfTheme.fontDisplay,
                                      fontFamilyFallback: [MfTheme.fontBody],
                                      fontSize: 22,
                                      fontWeight: FontWeight.w800,
                                      color: Colors.white,
                                      height: 1.2,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    store.tags(isBn).join(' · '),
                                    style: const TextStyle(
                                      fontFamily: MfTheme.fontBody,
                                      fontSize: 13,
                                      fontWeight: FontWeight.w500,
                                      color: Color(0xE6FFFFFF),
                                      height: 1.35,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      if (store.reviews > 0)
                                        _GlassPill(
                                          icon: Icons.star_rounded,
                                          label:
                                              '${ratingFor(isBn, store.rating)} (${countFor(isBn, store.reviews)})',
                                        ),
                                      _GlassPill(
                                        icon: Icons.schedule_rounded,
                                        label: '${digitsFor(isBn, store.etaMin)}–${digitsFor(isBn, store.etaMax)} ${isBn ? 'মিনিট' : 'min'}',
                                      ),
                                      _GlassPill(
                                        icon: Icons.delivery_dining_rounded,
                                        label: moneyFor(isBn, store.fee),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            if (!store.isOpen || store.status == 'paused' || store.status == 'busy' || store.status == 'closed')
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                child: Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: MfColors.danger.withValues(alpha: context.isDark ? 0.2 : 0.08),
                    borderRadius: BorderRadius.circular(MfRadii.m),
                    border: Border.all(color: MfColors.danger.withValues(alpha: 0.35)),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(Icons.storefront_rounded, size: 20, color: MfColors.danger),
                      const SizedBox(width: 9),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              state.t(store.status == 'busy' ? 'storeBusyTitle' : (store.status == 'paused' ? 'storePausedTitle' : 'storeClosedTitle')),
                              style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w800, color: MfColors.danger),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              state.t(store.status == 'busy' ? 'storeBusyMsg' : 'storeClosedMsg'),
                              style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.4, color: context.mfInkSoft),
                            ),
                            if (store.notice(isBn).isNotEmpty) ...[
                              const SizedBox(height: 4),
                              Text(
                                store.notice(isBn),
                                style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.4, fontWeight: FontWeight.w600),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            if (store.notice(isBn).isNotEmpty && store.isOpen && store.status != 'busy')
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  decoration: BoxDecoration(
                    color: c1.withValues(alpha: context.isDark ? 0.22 : 0.09),
                    borderRadius: BorderRadius.circular(MfRadii.m),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.campaign_rounded, size: 18, color: c1),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          store.notice(isBn),
                          style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            if (store.promoBn.isNotEmpty || store.promoEn.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  decoration: BoxDecoration(
                    color: c1.withValues(alpha: context.isDark ? 0.22 : 0.09),
                    borderRadius: BorderRadius.circular(MfRadii.m),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.local_offer_rounded, size: 18, color: c1),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          isBn ? store.promoBn : store.promoEn,
                          style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            if (products.isEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 24, 16, 0),
                child: MfEmptyState(
                  icon: Icons.inventory_2_outlined,
                  iconColor: accent,
                  title: state.t('searchEmptyTitle'),
                  message: state.t('searchEmptyMsg'),
                  compact: true,
                ),
              )
            else
              MfSectionHost(
                spec: MfSectionSpec(
                  id: 'store_products',
                  type: 'product_grid',
                  appearance: const MfAppearance(paddingTop: 16, paddingBottom: 4),
                  data: {
                    'title': state.t('storeProducts'),
                    'columns': 2,
                    'accent': store.c1,
                    'items': [
                      for (final p in products)
                        mfProductItem(p, catalog: state.catalog, images: state.images),
                    ],
                  },
                ),
                ctx: ctx,
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 26),
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: context.mfSurface,
                  borderRadius: BorderRadius.circular(MfRadii.l),
                  border: Border.all(color: context.mfLine, width: 1.1),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(state.t('storeInfo'), style: context.mfText.titleMedium?.copyWith(fontSize: 15)),
                    const SizedBox(height: 10),
                    _InfoRow(
                      icon: Icons.delivery_dining_rounded,
                      label: state.t('deliveryFee'),
                      value: moneyFor(isBn, store.fee),
                    ),
                    _InfoRow(
                      icon: Icons.schedule_rounded,
                      label: state.t('timeLabel'),
                      value: '${digitsFor(isBn, store.etaMin)}–${digitsFor(isBn, store.etaMax)} ${isBn ? 'মিনিট' : 'min'}',
                    ),
                    if (store.prepMinutes > 0)
                      _InfoRow(
                        icon: Icons.soup_kitchen_rounded,
                        label: state.t('storePrepTime'),
                        value: '${digitsFor(isBn, store.prepMinutes)} ${isBn ? 'মিনিট' : 'min'}',
                      ),
                    if (store.openHours.isNotEmpty)
                      _InfoRow(
                        icon: Icons.access_time_rounded,
                        label: state.t('storeOpenHours'),
                        value: store.openHours,
                      ),
                    _InfoRow(
                      icon: Icons.star_rounded,
                      label: state.t('storeProducts'),
                      value: '${digitsFor(isBn, products.length)} ${isBn ? 'টি' : 'items'}',
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _GlassPill extends StatelessWidget {
  const _GlassPill({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(MfRadii.pill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: Colors.white),
          const SizedBox(width: 4),
          Text(
            label,
            style: const TextStyle(
              fontFamily: MfTheme.fontDisplay,
              fontFamilyFallback: [MfTheme.fontBody],
              fontSize: 11.5,
              fontWeight: FontWeight.w600,
              color: Colors.white,
              height: 1.2,
            ),
          ),
        ],
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.icon, required this.label, required this.value});

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        children: [
          Icon(icon, size: 18, color: context.mfMuted),
          const SizedBox(width: 8),
          Expanded(
            child: Text(label, style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft)),
          ),
          Text(value, style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
