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
import '../widgets/order_card.dart';

/// Orders tab: every order for this store from the Worker with live status
/// filters and the merchant workflow (accept → preparing → ready / reject).
class OrdersTab extends StatefulWidget {
  const OrdersTab({super.key});

  @override
  State<OrdersTab> createState() => _OrdersTabState();
}

class _OrdersTabState extends State<OrdersTab> {
  String _filter = 'all';
  Timer? _poll;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final ws = WorkspaceScope.of(context);
      if (!ws.ordersLoaded && !ws.ordersLoading && !ws.homeLoading) {
        unawaited(ws.refreshOrders().catchError((_) {}));
      } else if (!ws.ordersLoaded && !ws.homeLoading) {
        unawaited(ws.refreshOrders().catchError((_) {}));
      }
    });
    _poll = Timer.periodic(const Duration(seconds: 30), (_) {
      if (!mounted) return;
      final ws = WorkspaceScope.of(context);
      if (ws.ordersLoading || ws.homeLoading) return;
      unawaited(ws.refreshOrders(silent: true).catchError((_) {}));
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  bool _matches(MfOrder o, String f) {
    switch (f) {
      case 'new':
        return o.merchantStatus == 'new' && !o.isTerminal;
      case 'preparing':
        return (o.merchantStatus == 'accepted' || o.merchantStatus == 'preparing') && !o.isTerminal;
      case 'ready':
        return o.merchantStatus == 'ready' && !o.isTerminal;
      case 'delivered':
        return o.isDelivered;
      case 'cancelled':
        return o.isCancelled || o.merchantStatus == 'rejected';
      default:
        return true;
    }
  }

  int _count(List<MfOrder> orders, String f) => orders.where((o) => _matches(o, f)).length;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final ws = WorkspaceScope.of(context);
    final isBn = state.isBn;
    final orders = ws.orders;
    final filtered = orders.where((o) => _matches(o, _filter)).toList(growable: false);
    final loading = ws.ordersLoading && !ws.ordersLoaded && orders.isEmpty;
    final err = ws.ordersError;

    final filters = <(String, String)>[
      ('all', state.t('ordersFilterAll')),
      ('new', state.t('ordersFilterNew')),
      ('preparing', state.t('ordersFilterPreparing')),
      ('ready', state.t('ordersFilterReady')),
      ('delivered', state.t('ordersFilterDelivered')),
      ('cancelled', state.t('ordersFilterCancelled')),
    ];

    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('ordersTitle'),
            subtitle: state.t('ordersSub'),
            accent: MerchantColors.primary,
            showBack: false,
            bottomPadding: 16,
            trailing: MfIconButton(
              icon: Icons.refresh_rounded,
              foreground: Colors.white,
              background: Colors.white.withValues(alpha: 0.16),
              tooltip: state.t('refresh'),
              size: 42,
              iconSize: 20,
              onPressed: ws.ordersLoading ? null : () => ws.refreshOrders(),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              color: MerchantColors.primary,
              onRefresh: () => ws.refreshOrders(),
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
                            label: _count(orders, code) > 0 || code == 'all'
                                ? '$label · ${digitsFor(isBn, _count(orders, code))}'
                                : label,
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
                        if (ws.ordersLimited) ...[
                          MfNotice(icon: Icons.info_outline_rounded, message: state.t('insightsLimited')),
                          const SizedBox(height: 10),
                        ],
                        if (err != null && orders.isNotEmpty) ...[
                          MfNotice(
                            icon: Icons.wifi_off_rounded,
                            color: MfColors.red,
                            message: err is MerchantApiException ? merchantErrorText(state, err) : state.t('serverError'),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (loading)
                          MfLoadingBox(height: 300, label: state.t('refresh'))
                        else if (err != null && orders.isEmpty)
                          MfSectionCard(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            child: MfEmptyState(
                              icon: Icons.wifi_off_rounded,
                              iconColor: MfColors.danger,
                              title: state.t('ordersTitle'),
                              message: err is MerchantApiException
                                  ? merchantErrorText(state, err)
                                  : state.t('serverError'),
                              actionLabel: state.t('retry'),
                              onAction: () => ws.refreshOrders(),
                              compact: true,
                            ),
                          )
                        else if (orders.isEmpty)
                          MfSectionCard(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: MfEmptyState(
                              icon: Icons.receipt_long_outlined,
                              iconColor: MerchantColors.primary,
                              title: state.t('orderEmptyTitle'),
                              message: state.t('orderEmptyMsg'),
                              compact: true,
                            ),
                          )
                        else if (filtered.isEmpty)
                          MfSectionCard(
                            padding: const EdgeInsets.symmetric(vertical: 8),
                            child: MfEmptyState(
                              icon: Icons.filter_alt_off_outlined,
                              iconColor: MerchantColors.primary,
                              title: state.t('orderEmptyTitle'),
                              message: state.t('orderEmptyFilterMsg'),
                              compact: true,
                            ),
                          )
                        else
                          for (final o in filtered) ...[
                            OrderCard(
                              key: ValueKey('order-${o.id}-${o.merchantStatus}-${o.status}'),
                              order: o,
                            ),
                            const SizedBox(height: 10),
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
