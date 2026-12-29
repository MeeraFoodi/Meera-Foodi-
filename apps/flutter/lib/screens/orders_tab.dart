import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/nav.dart';
import '../core/ui.dart';

/// Orders tab. Online ordering is not connected to the Worker yet, so this
/// tab shows an honest empty state instead of simulated orders.
class OrdersTab extends StatelessWidget {
  const OrdersTab({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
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
                const SizedBox(width: 8),
                Flexible(child: MfPill(label: state.t('comingSoon'), tone: MfTone.amber, icon: Icons.schedule_rounded)),
              ],
            ),
          ),
          Expanded(
            child: MfComingSoon(
              title: state.t('ordersEmptyTitle'),
              message: state.t('ordersEmptyMsg'),
              note: state.t('ordersComingNote'),
              icon: Icons.receipt_long_rounded,
              accent: MfColors.grocery,
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: MfButton(
              label: state.t('browseNow'),
              icon: Icons.storefront_rounded,
              variant: MfButtonVariant.soft,
              onPressed: () => goTab(context, kTabHome),
            ),
          ),
        ],
      ),
    );
  }
}
