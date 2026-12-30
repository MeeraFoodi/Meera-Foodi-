import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_release.dart';
import '../core/ui.dart';
import '../widgets/update_sheet.dart';
import 'cart_tab.dart';
import 'home_tab.dart';
import 'offers_tab.dart';
import 'orders_tab.dart';
import 'profile_tab.dart';

/// Root shell with the five bottom-navigation tabs:
/// Home, Offers, Cart, Orders and Profile.
class ShellScreen extends StatefulWidget {
  const ShellScreen({super.key, required this.onRequireAuth});

  /// Called when a guest taps a tab that needs a logged-in account.
  final VoidCallback onRequireAuth;

  @override
  State<ShellScreen> createState() => _ShellScreenState();
}

class _ShellScreenState extends State<ShellScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _autoCheckUpdate();
      _refreshCatalog();
    });
  }

  /// Silent catalogue refresh: adds approved merchant storefronts/products
  /// from the Worker; failures keep the bundled catalogue.
  Future<void> _refreshCatalog() async {
    if (!mounted) return;
    final state = AppScope.read(context);
    try {
      await Future.wait([state.refreshCatalog(), state.refreshOffers()]);
    } catch (_) {
      // Offline or server issue: keep the current catalogue / offers.
    }
  }

  /// Silent launch check: if a newer APK is published, open the in-app update
  /// sheet once per app run; the persistent banner above the bottom bar stays
  /// available if the user chooses "Later".
  Future<void> _autoCheckUpdate() async {
    if (!mounted) return;
    final state = AppScope.read(context);
    if (state.updatePrompted) return;
    state.markUpdatePrompted();
    if (state.availableUpdate != null) return;
    try {
      await state.refreshUpdate();
    } catch (_) {
      return; // Offline / server issue: banner simply stays hidden.
    }
    if (!mounted) return;
    final update = state.availableUpdate;
    if (update == null) return;
    await showAppUpdateSheet(context, initialRelease: update);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final index = state.tabIndex.clamp(0, 4);
    final update = state.availableUpdate;

    return Scaffold(
      body: Column(
        children: [
          Expanded(
            child: IndexedStack(
              index: index,
              children: [
                const HomeTab(),
                const OffersScreen(),
                CartTab(onRequireAuth: widget.onRequireAuth),
                const OrdersTab(),
                ProfileTab(onRequireAuth: widget.onRequireAuth),
              ],
            ),
          ),
          if (update != null) _UpdateBanner(release: update),
        ],
      ),
      bottomNavigationBar: _MfBottomNav(
        index: index,
        cartCount: state.cartCount,
        isBn: state.isBn,
        labels: [
          state.t('tabHome'),
          state.t('tabOffers'),
          state.t('tabCart'),
          state.t('tabOrders'),
          state.t('tabProfile'),
        ],
        onSelected: state.selectTab,
      ),
    );
  }
}

class _MfBottomNav extends StatelessWidget {
  const _MfBottomNav({
    required this.index,
    required this.cartCount,
    required this.isBn,
    required this.labels,
    required this.onSelected,
  });

  final int index;
  final int cartCount;
  final bool isBn;
  final List<String> labels;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final selectedColor = dark ? const Color(0xFFFFA26B) : MfColors.brand;
    final unselectedColor = context.mfMuted;

    NavigationDestination destination({
      required IconData outlined,
      required IconData filled,
      required String label,
      int badge = 0,
    }) {
      Widget wrap(IconData data) {
        final icon = Icon(data, size: 24);
        if (badge <= 0) return icon;
        return Badge(
          backgroundColor: MfColors.red,
          textColor: Colors.white,
          offset: const Offset(8, -6),
          label: Text(
            digitsFor(isBn, badge > 99 ? '99+' : badge),
            style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w700, height: 1.2),
          ),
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
          indicatorColor: dark ? MfColors.brand.withValues(alpha: 0.26) : MfColors.brandSoft,
          indicatorShape: const StadiumBorder(),
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          labelTextStyle: WidgetStateProperty.resolveWith(
            (states) => TextStyle(
              fontFamily: MfTheme.fontBody,
              fontSize: 11.5,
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
            destination(outlined: Icons.home_outlined, filled: Icons.home_rounded, label: labels[0]),
            destination(
              outlined: Icons.local_offer_outlined,
              filled: Icons.local_offer_rounded,
              label: labels[1],
            ),
            destination(
              outlined: Icons.shopping_bag_outlined,
              filled: Icons.shopping_bag_rounded,
              label: labels[2],
              badge: cartCount,
            ),
            destination(
              outlined: Icons.receipt_long_outlined,
              filled: Icons.receipt_long_rounded,
              label: labels[3],
            ),
            destination(
              outlined: Icons.person_outline_rounded,
              filled: Icons.person_rounded,
              label: labels[4],
            ),
          ],
        ),
      ),
    );
  }
}


/// Persistent "new update available" bar above the bottom navigation; tap to
/// open the in-app download/install sheet.
class _UpdateBanner extends StatelessWidget {
  const _UpdateBanner({required this.release});

  final MfAppRelease release;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final text = state.t('updateBannerText').replaceAll('{v}', release.version);
    return Material(
      color: MfColors.brand,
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
                      color: MfColors.brand,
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
