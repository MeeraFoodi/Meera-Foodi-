import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/state.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import '../widgets/common.dart';
import '../widgets/header.dart';

/// Store insights computed by the Worker from real delivered orders
/// (`GET /v1/partner/insights?days=7|30`): order counts, gross sales,
/// estimated commission/net, daily sales chart and top selling items.
class InsightsScreen extends StatefulWidget {
  const InsightsScreen({super.key});

  @override
  State<InsightsScreen> createState() => _InsightsScreenState();
}

class _InsightsScreenState extends State<InsightsScreen> {
  int _days = 7;
  MfInsights? _data;
  Object? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load({bool silent = false}) async {
    if (!mounted) return;
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    final days = _days;
    try {
      final data = await ws.loadInsights(days);
      if (!mounted || days != _days) return;
      setState(() {
        _data = data;
        _error = null;
        _loading = false;
      });
    } on MerchantApiException catch (e) {
      if (!mounted || days != _days) return;
      if (e.isAuthError) return;
      setState(() {
        _loading = false;
        _error = e;
      });
    } catch (e) {
      if (!mounted || days != _days) return;
      setState(() {
        _loading = false;
        _error = state.t('serverError');
      });
    }
  }

  void _setDays(int days) {
    if (_days == days) return;
    setState(() {
      _days = days;
      _data = null;
      _error = null;
      _loading = true;
    });
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final data = _data;
    final err = _error;

    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('insightsTitle'),
            subtitle: state.t('insightsSub'),
            accent: MerchantColors.primary,
            onBack: () => Navigator.of(context).maybePop(),
          ),
          Expanded(
            child: RefreshIndicator(
              color: MerchantColors.primary,
              onRefresh: () => _load(silent: true),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
                children: [
                  Row(
                    children: [
                      MfChip(
                        label: state.t('insights7Days'),
                        selected: _days == 7,
                        accent: MerchantColors.primary,
                        onTap: () => _setDays(7),
                      ),
                      const SizedBox(width: 8),
                      MfChip(
                        label: state.t('insights30Days'),
                        selected: _days == 30,
                        accent: MerchantColors.primary,
                        onTap: () => _setDays(30),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  if (_loading && data == null)
                    MfLoadingBox(height: 320, label: state.t('refresh'))
                  else if (err != null && data == null)
                    MfSectionCard(
                      padding: const EdgeInsets.symmetric(vertical: 20),
                      child: MfEmptyState(
                        icon: Icons.wifi_off_rounded,
                        iconColor: MfColors.danger,
                        title: state.t('serverError'),
                        message: err is MerchantApiException ? merchantErrorText(state, err) : '$err',
                        actionLabel: state.t('retry'),
                        onAction: _load,
                        compact: true,
                      ),
                    )
                  else if (data != null) ...[
                    _statsGrid(context, state, data, isBn),
                    if (data.limited) ...[
                      const SizedBox(height: 10),
                      MfNotice(icon: Icons.info_outline_rounded, message: state.t('insightsLimited')),
                    ],
                    const SizedBox(height: 12),
                    _dailyCard(context, state, data, isBn),
                    const SizedBox(height: 12),
                    _topItemsCard(context, state, data, isBn),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _stat(BuildContext context, {required IconData icon, required String label, required String value, required Color color}) {
    return MfStatTile(icon: icon, label: label, value: value, color: color);
  }

  Widget _statsGrid(BuildContext context, MerchantState state, MfInsights data, bool isBn) {
    final s = data.stats;
    if (s.ordersPlaced == 0 && s.deliveredOrders == 0) {
      return MfSectionCard(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: MfEmptyState(
          icon: Icons.insights_rounded,
          iconColor: MerchantColors.primary,
          title: state.t('insightsEmptyTitle'),
          message: state.t('insightsEmptyMsg'),
          compact: true,
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: _stat(
                context,
                icon: Icons.receipt_long_outlined,
                label: state.t('insightsOrdersPlaced'),
                value: digitsFor(isBn, s.ordersPlaced),
                color: MerchantColors.primary,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _stat(
                context,
                icon: Icons.task_alt_rounded,
                label: state.t('insightsDelivered'),
                value: digitsFor(isBn, s.deliveredOrders),
                color: MfColors.success,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: _stat(
                context,
                icon: Icons.shopping_bag_outlined,
                label: state.t('insightsGross'),
                value: moneyGrouped(isBn, s.grossSales),
                color: MerchantColors.secondary,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _stat(
                context,
                icon: Icons.trending_up_rounded,
                label: state.t('insightsAvgOrder'),
                value: moneyFor(isBn, s.avgOrderValue),
                color: MfColors.ride,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: _stat(
                context,
                icon: Icons.percent_rounded,
                label: state.t('insightsCommission'),
                value: moneyGrouped(isBn, s.commissionEstimate),
                color: MfColors.parcel,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _stat(
                context,
                icon: Icons.savings_outlined,
                label: state.t('insightsNet'),
                value: moneyGrouped(isBn, s.netEstimate),
                color: MfColors.success,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: _stat(
                context,
                icon: Icons.inventory_rounded,
                label: state.t('insightsItemsSold'),
                value: countFor(isBn, s.itemsSold),
                color: MfColors.skyBlue,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _stat(
                context,
                icon: Icons.cancel_outlined,
                label: state.t('insightsCancelled'),
                value: digitsFor(isBn, s.cancelledOrders),
                color: MfColors.red,
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          '${state.t('insightsCommissionPct', args: {'p': pctFor(isBn, data.commissionPct)})} · ${state.t('insightsSub')}',
          style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted, height: 1.4),
        ),
      ],
    );
  }

  Widget _dailyCard(BuildContext context, MerchantState state, MfInsights data, bool isBn) {
    final points = data.byDay;
    final maxSales = points.fold<int>(0, (m, p) => math.max(m, p.sales));
    final dark = context.isDark;
    final barColor = MerchantColors.primary;
    return MfSectionCard(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.bar_chart_rounded, size: 19, color: MerchantColors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  state.t('insightsByDay'),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700),
                ),
              ),
              Text(
                moneyGrouped(isBn, data.stats.grossSales),
                style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w800, color: MerchantColors.primary),
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (maxSales <= 0)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 18),
              child: Text(
                state.t('insightsNoData'),
                textAlign: TextAlign.center,
                style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
              ),
            )
          else
            SizedBox(
              height: 150,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  for (var i = 0; i < points.length; i++)
                    Expanded(
                      child: Padding(
                        padding: EdgeInsets.symmetric(horizontal: points.length > 14 ? 1.2 : 4),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Expanded(
                              child: Align(
                                alignment: Alignment.bottomCenter,
                                child: FractionallySizedBox(
                                  heightFactor: points[i].sales <= 0 ? 0.035 : math.max(0.05, points[i].sales / maxSales),
                                  child: Container(
                                    constraints: const BoxConstraints(minHeight: 4),
                                    decoration: BoxDecoration(
                                      color: points[i].sales <= 0
                                          ? (dark ? MfColors.darkSurface3 : MfColors.line)
                                          : barColor.withValues(alpha: points.length > 14 ? 0.85 : 1),
                                      borderRadius: const BorderRadius.vertical(top: Radius.circular(5)),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 6),
                            if (points.length <= 10 || i % 5 == 0 || i == points.length - 1)
                              Text(
                                dayMonthFor(isBn, points[i].date),
                                maxLines: 1,
                                style: context.mfText.bodySmall?.copyWith(fontSize: 9.5, color: context.mfMuted),
                              )
                            else
                              const SizedBox(height: 12),
                          ],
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

  Widget _topItemsCard(BuildContext context, MerchantState state, MfInsights data, bool isBn) {
    return MfSectionCard(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.local_fire_department_rounded, size: 19, color: MerchantColors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  state.t('insightsTopItems'),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (data.topItems.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 14),
              child: Text(
                state.t('insightsNoData'),
                textAlign: TextAlign.center,
                style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
              ),
            )
          else
            for (var i = 0; i < data.topItems.length; i++) ...[
              if (i > 0) Divider(height: 1, color: context.mfLine),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 9),
                child: Row(
                  children: [
                    Container(
                      width: 26,
                      height: 26,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: i == 0
                            ? MerchantColors.primary.withValues(alpha: context.isDark ? 0.26 : 0.12)
                            : context.mfSurface2,
                        shape: BoxShape.circle,
                      ),
                      child: Text(
                        digitsFor(isBn, i + 1),
                        style: context.mfText.labelSmall?.copyWith(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: i == 0 ? MerchantColors.primary : context.mfInkSoft,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            data.topItems[i].name(isBn),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.bodyMedium?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            state.t('insightsQuantity', args: {'n': digitsFor(isBn, data.topItems[i].qty)}),
                            style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      moneyFor(isBn, data.topItems[i].sales),
                      style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w800),
                    ),
                  ],
                ),
              ),
            ],
        ],
      ),
    );
  }
}
