import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_state.dart';
import '../core/nav.dart';
import '../core/order.dart';
import '../core/ui.dart';
import '../widgets/order_parts.dart';
import 'custom_order_track_screen.dart';
import 'order_track_screen.dart';

/// Orders tab: device-known orders (latest server view cached locally),
/// refreshed from `POST /v1/orders/list` when the tab is opened. Every active
/// order (a multi-store checkout creates several at once) gets a resume card;
/// finished ones show status, store and total.
class OrdersTab extends StatefulWidget {
  const OrdersTab({super.key});

  @override
  State<OrdersTab> createState() => _OrdersTabState();
}

class _OrdersTabState extends State<OrdersTab> {
  bool _refreshing = false;
  bool _scheduled = false;
  String _lastKey = '';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = AppScope.of(context);
    if (state.tabIndex == kTabOrders) _scheduleRefresh(state);
  }

  void _scheduleRefresh(AppState state) {
    if (_scheduled) return;
    final ids = _knownIds(state);
    final key = '${state.tabIndex}|${ids.join(",")}|${state.isBn}';
    if (key == _lastKey) return;
    _lastKey = key;
    _scheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      _scheduled = false;
      if (!mounted) return;
      await _refresh();
    });
  }

  List<String> _knownIds(AppState state) {
    final ids = <String>[];
    final active = state.activeOrderId;
    if (active != null) ids.add(active);
    for (final o in state.orderHistory) {
      if (!ids.contains(o.id)) ids.add(o.id);
    }
    return ids;
  }

  Future<void> _refresh() async {
    if (_refreshing || !mounted) return;
    final state = AppScope.read(context);
    final ids = _knownIds(state);
    if (ids.isEmpty) return;
    setState(() => _refreshing = true);
    try {
      final orders = await state.api.listOrders(ids);
      if (!mounted) return;
      for (final o in orders) {
        await state.saveOrder(o);
      }
      if (!mounted) return;
      setState(() => _refreshing = false);
    } catch (_) {
      // Offline / server issue: the cached device view stays visible.
      if (mounted) setState(() => _refreshing = false);
    }
  }

  Future<void> _open(MfOrder order) async {
    await pushScreen<void>(
      context,
      order.isCustom
          ? CustomOrderTrackScreen(orderId: order.id)
          : OrderTrackScreen(orderId: order.id),
    );
    if (!mounted) return;
    _lastKey = '';
    _scheduleRefresh(AppScope.read(context));
  }

  String _dateLabel(bool isBn, int ms) {
    if (ms <= 0) return '';
    final d = DateTime.fromMillisecondsSinceEpoch(ms);
    String two(int v) => v.toString().padLeft(2, '0');
    return digitsFor(isBn, '${two(d.day)}/${two(d.month)}/${d.year}');
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final orders = state.orderHistory;
    final activeOrders = orders.where((o) => o.isActive).toList(growable: false);
    if (state.tabIndex == kTabOrders) _scheduleRefresh(state);

    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    state.t('ordersTitle'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.displaySmall?.copyWith(fontSize: 22),
                  ),
                ),
                if (orders.isNotEmpty)
                  MfPill(label: digitsFor(isBn, orders.length), tone: MfTone.brand),
                const SizedBox(width: 4),
                IconButton(
                  tooltip: state.t('ordersRefresh'),
                  onPressed: _refreshing ? null : _refresh,
                  icon: _refreshing
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.refresh_rounded),
                ),
              ],
            ),
          ),
          Expanded(
            child: orders.isEmpty
                ? Column(
                    children: [
                      const Expanded(
                        child: SizedBox.shrink(),
                      ),
                      MfEmptyState(
                        icon: Icons.receipt_long_rounded,
                        iconColor: MfColors.grocery,
                        title: state.t('ordersEmptyTitle'),
                        message: state.t('ordersEmptyMsg'),
                        actionLabel: state.t('browseNow'),
                        onAction: () => goTab(context, kTabHome),
                      ),
                      const Expanded(child: SizedBox.shrink()),
                    ],
                  )
                : RefreshIndicator(
                    onRefresh: _refresh,
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                      children: [
                        if (activeOrders.length > 1) ...[
                          Padding(
                            padding: const EdgeInsets.only(bottom: 8, left: 2),
                            child: Text(
                              state.t('orderMultiActiveCount').replaceAll('{n}', digitsFor(isBn, activeOrders.length)),
                              style: context.mfText.labelLarge?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w800, color: context.mfMuted),
                            ),
                          ),
                        ],
                        for (final active in activeOrders) ...[
                          _ActiveOrderCard(order: active, onOpen: () => _open(active)),
                          const SizedBox(height: 10),
                        ],
                        if (activeOrders.isNotEmpty) const SizedBox(height: 4),
                        for (final o in orders) ...[
                          _OrderCard(
                            order: o,
                            dateLabel: _dateLabel(isBn, o.createdAt),
                            onTap: () => _open(o),
                          ),
                          const SizedBox(height: 10),
                        ],
                      ],
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _ActiveOrderCard extends StatelessWidget {
  const _ActiveOrderCard({required this.order, required this.onOpen});

  final MfOrder order;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final accent = mfOrderAccent(order.service);
    return Material(
      color: accent.withValues(alpha: context.isDark ? 0.18 : 0.08),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: accent.withValues(alpha: 0.45), width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(color: accent, shape: BoxShape.circle),
                child: Icon(mfOrderIcon(order.service), color: Colors.white, size: 21),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      state.t('ordersActive'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: accent, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      mfOrderStatusText(state, order),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      '${order.store.label(state.isBn)} · ${moneyFor(state.isBn, order.total)}'
                      '${order.batchId.isEmpty ? '' : ' · ${state.t('orderBatchLabel')}'}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(MfRadii.pill)),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      state.t('ordersResume'),
                      style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(width: 2),
                    const Icon(Icons.chevron_right_rounded, color: Colors.white, size: 16),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _OrderCard extends StatelessWidget {
  const _OrderCard({required this.order, required this.dateLabel, required this.onTap});

  final MfOrder order;
  final String dateLabel;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final accent = mfOrderAccent(order.service);
    final color = order.isCompleted
        ? MfColors.success
        : (order.isActive ? accent : (order.status == 'expired' ? MfColors.parcel : MfColors.danger));
    final countText = state.t('orderItemCount').replaceAll('{n}', digitsFor(isBn, order.itemCount));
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
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              Container(
                width: 46,
                height: 46,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: context.isDark ? 0.22 : 0.10),
                  borderRadius: BorderRadius.circular(MfRadii.m),
                ),
                child: Text(order.store.emoji, style: const TextStyle(fontSize: 24, height: 1.1)),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      order.store.label(isBn),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 4),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                        decoration: BoxDecoration(
                          color: color.withValues(alpha: context.isDark ? 0.24 : 0.1),
                          borderRadius: BorderRadius.circular(MfRadii.pill),
                        ),
                        child: Text(
                          mfOrderStatusText(state, order),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: context.mfText.labelSmall?.copyWith(fontSize: 10, fontWeight: FontWeight.w700, color: color),
                        ),
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      '$countText · ${moneyFor(isBn, order.total)}${dateLabel.isEmpty ? '' : ' · $dateLabel'}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      digitsFor(isBn, order.id),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 4),
              Icon(Icons.chevron_right_rounded, size: 20, color: context.mfMuted),
            ],
          ),
        ),
      ),
    );
  }
}
