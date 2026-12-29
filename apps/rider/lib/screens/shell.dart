import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_release.dart';
import '../widgets/update_sheet.dart';
import 'earnings_screen.dart';
import 'home_screen.dart';
import 'profile_screen.dart';
import 'trips_screen.dart';
import '../core/theme.dart';

/// Root shell for a signed-in, approved rider: Home (map, online switch,
/// requests, active trip), Trips, Earnings and Profile.
class ShellScreen extends StatefulWidget {
  const ShellScreen({super.key, required this.onPaused, required this.onResumed});

  final void Function(DateTime at) onPaused;
  final void Function(DateTime at) onResumed;

  @override
  State<ShellScreen> createState() => _ShellScreenState();
}

class _ShellScreenState extends State<ShellScreen> {
  int _index = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _autoCheckUpdate());
  }

  /// Silent launch check: if a newer Rider APK is published, open the in-app
  /// update sheet once per app run; the persistent banner above the bottom bar
  /// stays available if the rider chooses "Later".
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
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final update = state.availableUpdate;
    final active = state.active;
    return Scaffold(
      body: Column(
        children: [
          Expanded(
            child: IndexedStack(
              index: _index,
              children: [
                HomeScreen(onPaused: widget.onPaused, onResumed: widget.onResumed),
                const TripsScreen(),
                const EarningsScreen(),
                const ProfileScreen(),
              ],
            ),
          ),
          if (update != null) _UpdateBanner(release: update),
        ],
      ),
      bottomNavigationBar: _RiderBottomNav(
        index: _index,
        isBn: state.isBn,
        labels: [
          state.t('navHome'),
          state.t('navTrips'),
          state.t('navEarnings'),
          state.t('navProfile'),
        ],
        hasActiveTrip: active != null,
        onSelected: (i) => setState(() => _index = i),
      ),
    );
  }
}

class _RiderBottomNav extends StatelessWidget {
  const _RiderBottomNav({
    required this.index,
    required this.isBn,
    required this.labels,
    required this.hasActiveTrip,
    required this.onSelected,
  });

  final int index;
  final bool isBn;
  final List<String> labels;
  final bool hasActiveTrip;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final selectedColor = dark ? RiderColors.onPrimarySoftDark : RiderColors.primary;
    final unselectedColor = context.mfMuted;

    NavigationDestination destination({required IconData outlined, required IconData filled, required String label, bool dot = false}) {
      Widget wrap(IconData data) {
        final icon = Icon(data, size: 24);
        if (!dot) return icon;
        return Badge(
          backgroundColor: MfColors.success,
          smallSize: 9,
          offset: const Offset(7, -5),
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
          indicatorColor: dark ? RiderColors.primary.withValues(alpha: 0.26) : RiderColors.primarySoft,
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
            destination(outlined: Icons.map_outlined, filled: Icons.map_rounded, label: labels[0], dot: hasActiveTrip),
            destination(outlined: Icons.receipt_long_outlined, filled: Icons.receipt_long_rounded, label: labels[1]),
            destination(outlined: Icons.account_balance_wallet_outlined, filled: Icons.account_balance_wallet_rounded, label: labels[2]),
            destination(outlined: Icons.person_outline_rounded, filled: Icons.person_rounded, label: labels[3]),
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
      color: RiderColors.primary,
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
                      color: RiderColors.primary,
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
