import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/state.dart';
import '../core/workspace.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import '../widgets/common.dart';
import '../widgets/order_card.dart';
import '../widgets/store_sheet.dart';
import 'insights_screen.dart';
import 'product_edit_screen.dart';

/// Dashboard tab: greeting + live store availability strip, today's order and
/// sales stats, pending-product reminder, quick actions, 7-day sales mini
/// chart and recent orders.
class HomeTab extends StatefulWidget {
  const HomeTab({super.key, required this.onOpenTab});

  /// Switches the shell to another bottom tab (0 Home, 1 Orders, 2 Products,
  /// 3 Earnings, 4 Profile).
  final ValueChanged<int> onOpenTab;

  @override
  State<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<HomeTab> {
  MfInsights? _insights;
  bool _insightsLoading = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final ws = WorkspaceScope.of(context);
      if (!ws.homeLoaded && !ws.homeLoading) unawaited(ws.refreshHome());
      unawaited(_loadInsights());
    });
  }

  Future<void> _loadInsights() async {
    if (_insightsLoading || !mounted) return;
    final ws = WorkspaceScope.of(context);
    setState(() => _insightsLoading = true);
    try {
      final data = await ws.loadInsights(7);
      if (!mounted) return;
      setState(() {
        _insights = data;
        _insightsLoading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _insightsLoading = false);
    }
  }

  Future<void> _refresh() async {
    if (!mounted) return;
    final ws = WorkspaceScope.of(context);
    await Future.wait([
      ws.refreshHome().catchError((_) {}),
      _loadInsights(),
    ]);
  }

  String _todayKey() {
    final dhaka = DateTime.now().toUtc().add(const Duration(hours: 6));
    String p(int n) => n.toString().padLeft(2, '0');
    return '${dhaka.year}-${p(dhaka.month)}-${p(dhaka.day)}';
  }

  int get _todaySales {
    final data = _insights;
    if (data == null) return 0;
    final key = _todayKey();
    for (final d in data.byDay) {
      if (d.date == key) return d.sales;
    }
    return 0;
  }

  Future<void> _addProduct() async {
    await Navigator.of(context).push(
      MaterialPageRoute<bool>(builder: (_) => const ProductEditScreen()),
    );
  }

  Future<void> _openInsights() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const InsightsScreen()),
    );
    if (mounted) unawaited(_loadInsights());
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final ws = WorkspaceScope.of(context);
    final app = state.application;
    final isBn = state.isBn;
    final dark = context.isDark;

    final rawName = (app?.ownerName.trim().isNotEmpty ?? false)
        ? app!.ownerName.trim()
        : ((app?.shopName.trim().isNotEmpty ?? false) ? app!.shopName.trim() : '');
    final name = rawName.isEmpty ? state.t('appName') : rawName.split(RegExp(r'\s+')).first;
    final loading = ws.homeLoading && !ws.homeLoaded && ws.orders.isEmpty && ws.store == null;
    final err = ws.homeError;
    final stats = ws.orderStats;

    return RefreshIndicator(
      color: MerchantColors.primary,
      onRefresh: _refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        children: [
          _header(context, state, ws, name, isBn, dark),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (loading)
                  MfLoadingBox(height: 300, label: state.t('refresh'))
                else ...[
                  if (err != null) ...[
                    MfSectionCard(
                      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          MfErrorLine(
                            message: err is MerchantApiException ? merchantErrorText(state, err) : state.t('serverError'),
                          ),
                          const SizedBox(height: 10),
                          MfButton(
                            label: state.t('retry'),
                            icon: Icons.refresh_rounded,
                            size: MfButtonSize.sm,
                            variant: MfButtonVariant.outline,
                            onPressed: () {
                              ws.refreshHome();
                              _loadInsights();
                            },
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],
                  _statsGrid(context, state, ws, stats, isBn),
                  if (ws.pendingProducts > 0) ...[
                    const SizedBox(height: 12),
                    Material(
                      color: Colors.transparent,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(MfRadii.m),
                        onTap: () => widget.onOpenTab(2),
                        child: MfNotice(
                          icon: Icons.pending_actions_rounded,
                          color: MfColors.parcel,
                          message: state.t('homePendingProductsMsg', args: {'n': digitsFor(isBn, ws.pendingProducts)}),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 18),
                  _sectionTitle(context, state.t('homeQuickTitle'), icon: Icons.bolt_rounded),
                  const SizedBox(height: 10),
                  _quickActions(context, state, isBn),
                  const SizedBox(height: 18),
                  _insightCard(context, state, isBn, dark),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Expanded(child: _sectionTitle(context, state.t('homeRecentOrders'), icon: Icons.receipt_long_rounded)),
                      TextButton(
                        onPressed: () => widget.onOpenTab(1),
                        style: TextButton.styleFrom(minimumSize: const Size(48, 36), padding: const EdgeInsets.symmetric(horizontal: 8)),
                        child: Text(state.t('homeSeeAll')),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  if (ws.orders.isEmpty)
                    MfSectionCard(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: MfEmptyState(
                        icon: Icons.receipt_long_outlined,
                        iconColor: MerchantColors.primary,
                        title: state.t('homeNoOrdersTitle'),
                        message: state.t('homeNoOrdersMsg'),
                        compact: true,
                      ),
                    )
                  else
                    for (final o in ws.orders.take(3)) ...[
                      OrderCard(
                        key: ValueKey('home-order-${o.id}'),
                        order: o,
                        detailed: false,
                        onTap: () => widget.onOpenTab(1),
                      ),
                      const SizedBox(height: 10),
                    ],
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _header(BuildContext context, MerchantState state, MerchantWorkspace ws, String name, bool isBn, bool dark) {
    final store = ws.store;
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [MerchantColors.primary, MfColors.brandBright],
        ),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(30)),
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
              decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.08)),
            ),
          ),
          Positioned(
            right: 80,
            bottom: 30,
            child: Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.06)),
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(16, MediaQuery.paddingOf(context).top + 14, 16, 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      width: 38,
                      height: 38,
                      padding: const EdgeInsets.all(5),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Image.asset('assets/brand/icon-original.png', fit: BoxFit.contain),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Meera Foodi',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontFamily: MfTheme.fontDisplay,
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                              height: 1.2,
                            ),
                          ),
                          Text(
                            state.t('appName'),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontFamily: MfTheme.fontBody,
                              fontSize: 11.5,
                              fontWeight: FontWeight.w500,
                              color: Color(0xD9FFFFFF),
                              height: 1.3,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    const MfLangButton(),
                  ],
                ),
                const SizedBox(height: 16),
                Text(
                  state.t('homeGreeting', args: {'name': name}),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontFamily: MfTheme.fontDisplay,
                    fontFamilyFallback: [MfTheme.fontBody],
                    fontSize: 22,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                    height: 1.25,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  state.t('homeSub'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontFamily: MfTheme.fontBody,
                    fontSize: 12.5,
                    fontWeight: FontWeight.w500,
                    color: Color(0xD9FFFFFF),
                    height: 1.35,
                  ),
                ),
                const SizedBox(height: 14),
                Material(
                  color: Colors.white.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(MfRadii.l),
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: store == null ? null : () => showStoreSheet(context),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
                      child: Row(
                        children: [
                          Container(
                            width: 34,
                            height: 34,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.92),
                              shape: BoxShape.circle,
                            ),
                            child: Icon(Icons.storefront_rounded, size: 19, color: MerchantColors.primary),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Container(
                                      width: 8,
                                      height: 8,
                                      decoration: BoxDecoration(
                                        color: store == null
                                            ? Colors.white70
                                            : (store.status == 'open' ? const Color(0xFF7BE495) : const Color(0xFFFFD166)),
                                        shape: BoxShape.circle,
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Flexible(
                                      child: Text(
                                        store == null ? state.t('homeStoreTitle') : storeStatusText(state, store),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontFamily: MfTheme.fontDisplay,
                                          fontFamilyFallback: [MfTheme.fontBody],
                                          fontSize: 14.5,
                                          fontWeight: FontWeight.w700,
                                          color: Colors.white,
                                          height: 1.25,
                                        ),
                                      ),
                                    ),
                                    if (store != null) ...[
                                      const SizedBox(width: 8),
                                      Text(
                                        state.t('homeStorePrepValue', args: {'m': digitsFor(isBn, store.prepMinutes)}),
                                        style: const TextStyle(
                                          fontFamily: MfTheme.fontBody,
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w600,
                                          color: Color(0xCCFFFFFF),
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                                const SizedBox(height: 1),
                                Text(
                                  store == null ? '—' : storeStatusHint(state, store),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontFamily: MfTheme.fontBody,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w500,
                                    color: Color(0xD9FFFFFF),
                                    height: 1.35,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 6),
                          Container(
                            width: 34,
                            height: 34,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.18),
                              borderRadius: BorderRadius.circular(11),
                            ),
                            child: const Icon(Icons.tune_rounded, size: 18, color: Colors.white),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _statsGrid(BuildContext context, MerchantState state, MerchantWorkspace ws, MfOrderStats stats, bool isBn) {
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: MfStatTile(
                icon: Icons.notifications_active_outlined,
                label: state.t('homeNewOrders'),
                value: digitsFor(isBn, stats.newOrders),
                color: MerchantColors.primary,
                onTap: () => widget.onOpenTab(1),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: MfStatTile(
                icon: Icons.local_shipping_outlined,
                label: state.t('homeActiveOrders'),
                value: digitsFor(isBn, stats.active),
                color: MfColors.ride,
                onTap: () => widget.onOpenTab(1),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: MfStatTile(
                icon: Icons.payments_outlined,
                label: state.t('homeTodaySales'),
                value: _insights == null ? '—' : moneyFor(isBn, _todaySales),
                color: MfColors.success,
                onTap: _openInsights,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: MfStatTile(
                icon: Icons.inventory_2_outlined,
                label: state.t('homeProductsCount'),
                value: digitsFor(isBn, ws.products.length),
                color: MerchantColors.secondary,
                onTap: () => widget.onOpenTab(2),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _sectionTitle(BuildContext context, String title, {required IconData icon}) {
    return Row(
      children: [
        Icon(icon, size: 18, color: MerchantColors.primary),
        const SizedBox(width: 7),
        Expanded(
          child: Text(
            title,
            style: context.mfText.titleSmall?.copyWith(fontSize: 15, fontWeight: FontWeight.w800),
          ),
        ),
      ],
    );
  }

  Widget _quickActions(BuildContext context, MerchantState state, bool isBn) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final w = (constraints.maxWidth - 10) / 2;
        return Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            SizedBox(
              width: w,
              child: _QuickTile(
                icon: Icons.receipt_long_rounded,
                label: state.t('homeQuickOrders'),
                color: MerchantColors.primary,
                badge: WorkspaceScope.of(context).orderStats.newOrders > 0
                    ? digitsFor(isBn, WorkspaceScope.of(context).orderStats.newOrders)
                    : null,
                onTap: () => widget.onOpenTab(1),
              ),
            ),
            SizedBox(
              width: w,
              child: _QuickTile(
                icon: Icons.add_box_rounded,
                label: state.t('homeQuickProducts'),
                color: MfColors.success,
                onTap: _addProduct,
              ),
            ),
            SizedBox(
              width: w,
              child: _QuickTile(
                icon: Icons.insights_rounded,
                label: state.t('homeQuickInsights'),
                color: MerchantColors.secondary,
                onTap: _openInsights,
              ),
            ),
            SizedBox(
              width: w,
              child: _QuickTile(
                icon: Icons.account_balance_wallet_rounded,
                label: state.t('homeQuickEarnings'),
                color: MfColors.ride,
                onTap: () => widget.onOpenTab(3),
              ),
            ),
            SizedBox(
              width: w,
              child: _QuickTile(
                icon: Icons.tune_rounded,
                label: state.t('homeQuickStore'),
                color: MfColors.parcel,
                onTap: () => showStoreSheet(context),
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _insightCard(BuildContext context, MerchantState state, bool isBn, bool dark) {
    final data = _insights;
    final points = data?.byDay ?? const <MfDayPoint>[];
    final maxSales = points.fold<int>(0, (m, p) => math.max(m, p.sales));
    return MfSectionCard(
      onTap: _openInsights,
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.bar_chart_rounded, size: 19, color: MerchantColors.primary),
              const SizedBox(width: 7),
              Expanded(
                child: Text(
                  state.t('homeInsightsTitle'),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700),
                ),
              ),
              if (data != null)
                Text(
                  moneyGrouped(isBn, data.stats.grossSales),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w800, color: MerchantColors.primary),
                ),
              const SizedBox(width: 2),
              Icon(Icons.chevron_right_rounded, size: 20, color: context.mfMuted),
            ],
          ),
          const SizedBox(height: 12),
          if (data == null)
            SizedBox(height: 56, child: MfLoadingBox(height: 56))
          else if (maxSales <= 0)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(
                state.t('insightsNoData'),
                style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
              ),
            )
          else
            SizedBox(
              height: 62,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  for (final p in points)
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 3),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Expanded(
                              child: Align(
                                alignment: Alignment.bottomCenter,
                                child: FractionallySizedBox(
                                  heightFactor: p.sales <= 0 ? 0.06 : math.max(0.08, p.sales / maxSales),
                                  child: Container(
                                    constraints: const BoxConstraints(minHeight: 4),
                                    decoration: BoxDecoration(
                                      color: p.sales <= 0
                                          ? (dark ? MfColors.darkSurface3 : MfColors.line)
                                          : MerchantColors.primary.withValues(alpha: 0.88),
                                      borderRadius: const BorderRadius.vertical(top: Radius.circular(5)),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              dayMonthFor(isBn, p.date),
                              maxLines: 1,
                              style: context.mfText.bodySmall?.copyWith(fontSize: 9.5, color: context.mfMuted),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          if (data != null && data.stats.deliveredOrders > 0) ...[
            const SizedBox(height: 8),
            Text(
              '${state.t('insightsDelivered')}: ${digitsFor(isBn, data.stats.deliveredOrders)} · '
              '${state.t('insightsAvgOrder')}: ${moneyFor(isBn, data.stats.avgOrderValue)}',
              style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
            ),
          ],
        ],
      ),
    );
  }
}

class _QuickTile extends StatelessWidget {
  const _QuickTile({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
    this.badge,
  });

  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;
  final String? badge;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    return Material(
      color: context.mfSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 11, 10, 11),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: dark ? 0.24 : 0.11),
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Icon(icon, size: 20, color: color),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  label,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.titleSmall?.copyWith(fontSize: 13, fontWeight: FontWeight.w700, height: 1.3),
                ),
              ),
              if (badge != null) ...[
                const SizedBox(width: 4),
                MfCountBadge(label: badge!),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
