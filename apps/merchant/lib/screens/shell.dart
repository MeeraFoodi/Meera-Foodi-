import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_release.dart';
import '../core/theme.dart';
import '../core/workspace.dart';
import '../widgets/update_sheet.dart';
import 'earnings_tab.dart';
import 'home_tab.dart';
import 'orders_tab.dart';
import 'products_tab.dart';
import 'profile_tab.dart';

/// Root shell for an approved merchant: Home, Orders, Products, Earnings and
/// Profile, plus the launch update check and the persistent update banner.
class ShellScreen extends StatefulWidget {
  const ShellScreen({super.key});

  @override
  State<ShellScreen> createState() => _ShellScreenState();
}

class _ShellScreenState extends State<ShellScreen> {
  int _index = 0;
  MerchantWorkspace? _ws;
  Timer? _refreshTimer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_ws != null) return;
    final state = AppScope.read(context);
    _ws = MerchantWorkspace(state);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(_boot());
    });
    _refreshTimer = Timer.periodic(const Duration(seconds: 45), (_) {
      if (!mounted) return;
      final ws = _ws;
      if (ws == null || ws.homeLoading) return;
      unawaited(ws.refreshHome(silent: true).catchError((_) {}));
    });
  }

  Future<void> _boot() async {
    final state = AppScope.read(context);
    final ws = _ws;
    if (ws == null) return;
    unawaited(state.refreshMe(silent: true).catchError((_) => false));
    unawaited(ws.refreshHome().catchError((_) {}));
    await _autoCheckUpdate();
  }

  /// Silent launch check: if a newer Merchant APK is published, open the
  /// in-app update sheet once per app run; the banner above the bottom bar
  /// stays available if the merchant chooses "Later".
  Future<void> _autoCheckUpdate() async {
    if (!mounted) return;
    final state = AppScope.read(context);
    if (state.updatePrompted) return;
    state.markUpdatePrompted();
    if (state.availableUpdate != null) return;
    try {
      await state.refreshUpdate();
    } catch (_) {
      return;
    }
    if (!mounted) return;
    final update = state.availableUpdate;
    if (update == null) return;
    await showAppUpdateSheet(context, initialRelease: update);
  }

  @override
  void dispose() {
    _refreshTimer?.cancel();
    _ws?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ws = _ws;
    if (ws == null) return const SizedBox.shrink();
    return WorkspaceScope(
      workspace: ws,
      child: Builder(
        builder: (context) {
          final state = AppScope.of(context);
          final update = state.availableUpdate;
          final newOrders = WorkspaceScope.of(context).orderStats.newOrders;
          return Scaffold(
            body: Column(
              children: [
                Expanded(
                  child: IndexedStack(
                    index: _index,
                    children: [
                      HomeTab(onOpenTab: (i) => setState(() => _index = i)),
                      const OrdersTab(),
                      const ProductsTab(),
                      const EarningsTab(),
                      const ProfileTab(),
                    ],
                  ),
                ),
                if (update != null) _UpdateBanner(release: update),
              ],
            ),
            bottomNavigationBar: _MerchantBottomNav(
              index: _index,
              labels: [
                state.t('navHome'),
                state.t('navOrders'),
                state.t('navProducts'),
                state.t('navEarnings'),
                state.t('navProfile'),
              ],
              newOrders: newOrders,
              onSelected: (i) => setState(() => _index = i),
            ),
          );
        },
      ),
    );
  }
}

class _MerchantBottomNav extends StatelessWidget {
  const _MerchantBottomNav({
    required this.index,
    required this.labels,
    required this.newOrders,
    required this.onSelected,
  });

  final int index;
  final List<String> labels;
  final int newOrders;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final selectedColor = dark ? const Color(0xFFFFB38A) : MerchantColors.primary;
    final unselectedColor = context.mfMuted;

    NavigationDestination destination({
      required IconData outlined,
      required IconData filled,
      required String label,
      String? badge,
    }) {
      Widget wrap(IconData data) {
        final icon = Icon(data, size: 24);
        if (badge == null) return icon;
        return Badge(
          backgroundColor: MfColors.brand,
          label: Text(
            badge,
            style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w700, color: Colors.white),
          ),
          offset: const Offset(9, -6),
          child: icon,
        );
      }

      return NavigationDestination(icon: wrap(outlined), selectedIcon: wrap(filled), label: label);
    }

    return Container(
      decoration: BoxDecoration(
        color: context.mfSurface,
        border: Border(top: BorderSide(color: context.mfLine, width: 1.1)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: dark ? 0.35 : 0.06),
            blurRadius: 18,
            offset: const Offset(0, -4),
          ),
        ],
      ),
      child: NavigationBarTheme(
        data: NavigationBarThemeData(
          height: 66,
          backgroundColor: Colors.transparent,
          surfaceTintColor: Colors.transparent,
          elevation: 0,
          indicatorColor: dark ? MerchantColors.primary.withValues(alpha: 0.26) : MerchantColors.primarySoft,
          indicatorShape: const StadiumBorder(),
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          labelTextStyle: WidgetStateProperty.resolveWith(
            (states) => TextStyle(
              fontFamily: MfTheme.fontBody,
              fontSize: 11,
              fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
              color: states.contains(WidgetState.selected) ? selectedColor : unselectedColor,
              height: 1.3,
            ),
          ),
          iconTheme: WidgetStateProperty.resolveWith(
            (states) => IconThemeData(
              size: 24,
              color: states.contains(WidgetState.selected) ? selectedColor : unselectedColor,
            ),
          ),
        ),
        child: NavigationBar(
          selectedIndex: index,
          onDestinationSelected: onSelected,
          destinations: [
            destination(outlined: Icons.storefront_outlined, filled: Icons.storefront_rounded, label: labels[0]),
            destination(
              outlined: Icons.receipt_long_outlined,
              filled: Icons.receipt_long_rounded,
              label: labels[1],
              badge: newOrders > 0 ? (newOrders > 99 ? '99+' : '$newOrders') : null,
            ),
            destination(outlined: Icons.inventory_2_outlined, filled: Icons.inventory_2_rounded, label: labels[2]),
            destination(
              outlined: Icons.account_balance_wallet_outlined,
              filled: Icons.account_balance_wallet_rounded,
              label: labels[3],
            ),
            destination(outlined: Icons.person_outline_rounded, filled: Icons.person_rounded, label: labels[4]),
          ],
        ),
      ),
    );
  }
}

class _UpdateBanner extends StatelessWidget {
  const _UpdateBanner({required this.release});

  final MfAppRelease release;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final text = state.t('updateBannerText', args: {'v': release.version});
    return Material(
      color: MerchantColors.primary,
      child: InkWell(
        onTap: () => showAppUpdateSheet(context, initialRelease: release),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 8, 10, 8),
          child: Row(
            children: [
              const Icon(Icons.system_update_rounded, color: Colors.white, size: 20),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  text,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.titleSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13),
                ),
              ),
              const SizedBox(width: 8),
              DecoratedBox(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(MfRadii.pill),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  child: Text(
                    state.t('updateBannerAction'),
                    style: context.mfText.labelMedium?.copyWith(
                      color: MerchantColors.primary,
                      fontWeight: FontWeight.w700,
                      fontSize: 12,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
