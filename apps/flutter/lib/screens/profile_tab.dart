import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import 'dart:async';

import '../app.dart';
import '../core/app_state.dart';
import '../core/location.dart';
import '../core/nav.dart';
import '../core/permissions.dart';
import '../core/ui.dart';
import 'about_screen.dart';
import 'favourites_screen.dart';
import 'support_screen.dart';
import 'wallet_screen.dart';
import '../widgets/update_sheet.dart';
import '../core/updater.dart';
import 'web_portal_screen.dart';
import 'profile_edit_screen.dart';

/// Profile & settings tab: account, language, theme, area, partner portals
/// (Merchant / Rider) and help pages.
class ProfileTab extends StatefulWidget {
  const ProfileTab({super.key, required this.onRequireAuth});

  final VoidCallback onRequireAuth;

  static const String merchantUrl = 'https://meerafoodi.xyz/merchant';
  static const String riderUrl = 'https://meerafoodi.xyz/rider';
  static const String privacyUrl = 'https://meerafoodi.xyz/privacy';
  static const String termsUrl = 'https://meerafoodi.xyz/terms';

  @override
  State<ProfileTab> createState() => _ProfileTabState();
}

class _ProfileTabState extends State<ProfileTab> {
  @override
  void initState() {
    super.initState();
    // Pull the approved profile + latest change request whenever this tab opens.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(AppScope.read(context).refreshProfile());
    });
  }

  Future<void> _openEdit() async {
    await pushScreen(context, const ProfileEditScreen());
    if (!mounted) return;
    unawaited(AppScope.read(context).refreshProfile());
  }

  Future<void> _logout(BuildContext context, AppState state) async {
    final ok = await showMfConfirm(
      context: context,
      title: state.t('logoutConfirmTitle'),
      message: state.t('logoutConfirmMsg'),
      confirmLabel: state.t('logoutBtn'),
      cancelLabel: state.t('close'),
      destructive: true,
    );
    if (ok == true) {
      await state.logout();
    }
  }

  void _openWeb(BuildContext context, String titleKey, String url) {
    final state = AppScope.read(context);
    pushScreen(context, WebPortalScreen(title: state.t(titleKey), url: url));
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final dark = context.isDark;
    final session = state.session;
    final loggedIn = state.isLoggedIn;
    final approvedName = (state.customerProfile?.name ?? '').trim();
    final displayName = approvedName.isNotEmpty ? approvedName : session?.name.trim() ?? '';
    final name = loggedIn
        ? (displayName.isNotEmpty
            ? displayName
            : (isBn ? 'মীরা ফুডি ব্যবহারকারী' : 'Meera Foodi user'))
        : state.t('guestName');
    final pendingProfile = state.customerProfile?.request?.isPending ?? false;
    final contact = loggedIn ? digitsFor(isBn, session!.contact) : state.t('guestNote');

    return SingleChildScrollView(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [MfColors.brand, MfColors.brandBright],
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
                    width: 160,
                    height: 160,
                    decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.08)),
                  ),
                ),
                Padding(
                  padding: EdgeInsets.fromLTRB(16, MediaQuery.paddingOf(context).top + 18, 16, 22),
                  child: Row(
                    children: [
                      Container(
                        width: 62,
                        height: 62,
                        padding: const EdgeInsets.all(7),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Image.asset('assets/brand/icon-original.png', fit: BoxFit.contain),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontFamily: MfTheme.fontDisplay,
                                fontFamilyFallback: [MfTheme.fontBody],
                                fontSize: 19,
                                fontWeight: FontWeight.w700,
                                color: Colors.white,
                                height: 1.25,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              contact,
                              maxLines: loggedIn ? 1 : 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontFamily: MfTheme.fontBody,
                                fontSize: 12.5,
                                fontWeight: FontWeight.w500,
                                color: Color(0xD9FFFFFF),
                                height: 1.35,
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (!loggedIn) ...[
                        const SizedBox(width: 8),
                        Flexible(
                          child: MfButton(
                            label: state.t('loginNow'),
                            size: MfButtonSize.sm,
                            expanded: false,
                            color: Colors.white,
                            foreground: MfColors.brand,
                            onPressed: widget.onRequireAuth,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: _ServiceRow(
                    items: [
                      _QuickItem(
                        icon: Icons.account_balance_wallet_rounded,
                        label: state.t('mWallet'),
                        color: MfColors.green,
                        onTap: () => pushScreen(context, const WalletScreen()),
                      ),
                      _QuickItem(
                        icon: Icons.favorite_rounded,
                        label: state.t('mFavourites'),
                        color: MfColors.red,
                        onTap: () => pushScreen(context, const FavouritesScreen()),
                      ),
                      _QuickItem(
                        icon: Icons.chat_bubble_rounded,
                        label: state.t('mMessages'),
                        color: MfColors.ride,
                        onTap: () => pushMessages(context),
                      ),
                    ],
                  ),
                ),
                _Card(
                  child: Column(
                    children: [
                      if (loggedIn) ...[
                        _MenuRow(
                          icon: Icons.edit_rounded,
                          iconColor: MfColors.brand,
                          title: state.t('profileEditTitle'),
                          subtitle: pendingProfile
                              ? state.t('profileEditPendingMsg')
                              : (state.canEditProfile ? state.t('profileEditSub') : state.t('profileEditNoToken')),
                          onTap: _openEdit,
                        ),
                        Divider(height: 1, color: context.mfLine),
                      ],
                      Padding(
                        padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _SectionLabel(text: state.t('language'), icon: Icons.translate_rounded),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                MfChip(
                                  label: state.t('languageBn'),
                                  selected: isBn,
                                  icon: Icons.check_rounded,
                                  accent: MfColors.brand,
                                  onTap: () => state.setLang('bn'),
                                ),
                                MfChip(
                                  label: state.t('languageEn'),
                                  selected: !isBn,
                                  icon: Icons.check_rounded,
                                  accent: MfColors.brand,
                                  onTap: () => state.setLang('en'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _SectionLabel(text: state.t('theme'), icon: Icons.dark_mode_outlined),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                MfChip(
                                  label: state.t('themeSystem'),
                                  selected: state.themeCode == 'system',
                                  accent: MfColors.brand,
                                  onTap: () => state.setTheme('system'),
                                ),
                                MfChip(
                                  label: state.t('themeLight'),
                                  selected: state.themeCode == 'light',
                                  accent: MfColors.brand,
                                  onTap: () => state.setTheme('light'),
                                ),
                                MfChip(
                                  label: state.t('themeDark'),
                                  selected: state.themeCode == 'dark',
                                  accent: MfColors.brand,
                                  onTap: () => state.setTheme('dark'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.location_on_outlined,
                        iconColor: MfColors.ride,
                        title: state.t('locationSetting'),
                        subtitle: state.areaLabel.isEmpty ? state.t('chooseArea') : state.displayAddress,
                        onTap: () => pushLocation(context),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.system_update_rounded,
                        iconColor: MfColors.grocery,
                        title: state.t('appUpdate'),
                        subtitle: state.availableUpdate != null
                            ? '${state.t('newVersion')} v${state.availableUpdate!.version} · ${state.t('currentVersion')} ${state.currentVersion}'
                            : '${state.t('currentVersion')} ${state.currentVersion}',
                        onTap: () => showAppUpdateSheet(context, initialRelease: state.availableUpdate, manual: true),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.verified_user_outlined,
                        iconColor: MfColors.ride,
                        title: state.t('permissionsTitle'),
                        subtitle: state.t('permissionsHintShort'),
                        onTap: () => showMfSheet<void>(
                          context: context,
                          builder: (_) => _PermissionsSheet(state: state),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                _SectionLabel(text: state.t('partnerSection'), icon: Icons.handshake_outlined),
                const SizedBox(height: 8),
                _Card(
                  child: Column(
                    children: [
                      _MenuRow(
                        icon: Icons.storefront_rounded,
                        iconColor: MfColors.custom,
                        title: state.t('partnerMerchant'),
                        subtitle: state.t('partnerMerchantSub'),
                        onTap: () => _openWeb(context, 'partnerMerchant', ProfileTab.merchantUrl),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.two_wheeler_rounded,
                        iconColor: MfColors.ride,
                        title: state.t('partnerRider'),
                        subtitle: state.t('partnerRiderSub'),
                        onTap: () => _openWeb(context, 'partnerRider', ProfileTab.riderUrl),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                _Card(
                  child: Column(
                    children: [
                      _MenuRow(
                        icon: Icons.support_agent_rounded,
                        iconColor: MfColors.parcel,
                        title: state.t('helpSupport'),
                        onTap: () => pushScreen(context, const SupportScreen()),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.info_outline_rounded,
                        iconColor: MfColors.brand,
                        title: state.t('aboutApp'),
                        onTap: () => pushScreen(context, const AboutScreen()),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.privacy_tip_outlined,
                        iconColor: MfColors.grocery,
                        title: state.t('privacyPolicy'),
                        onTap: () => _openWeb(context, 'privacyPolicy', ProfileTab.privacyUrl),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.description_outlined,
                        iconColor: MfColors.muted,
                        title: state.t('termsOfUse'),
                        onTap: () => _openWeb(context, 'termsOfUse', ProfileTab.termsUrl),
                      ),
                    ],
                  ),
                ),
                if (loggedIn) ...[
                  const SizedBox(height: 18),
                  MfButton(
                    label: state.t('logout'),
                    icon: Icons.logout_rounded,
                    variant: MfButtonVariant.outline,
                    foreground: dark ? const Color(0xFFFF9AA3) : MfColors.danger,
                    onPressed: () => _logout(context, state),
                  ),
                ],
                const SizedBox(height: 22),
                Center(
                  child: Text(
                    'Meera Foodi · v$kAppVersion',
                    style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, letterSpacing: 0.4),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Permission sheet: live status of notifications, location and unknown-source
/// installs, each with an action. Re-checks automatically when the user
/// returns from Android settings so a denied permission never blocks the app.
class _PermissionsSheet extends StatefulWidget {
  const _PermissionsSheet({required this.state});

  final AppState state;

  @override
  State<_PermissionsSheet> createState() => _PermissionsSheetState();
}

class _PermissionsSheetState extends State<_PermissionsSheet> with WidgetsBindingObserver {
  MfPermissionStatus? _status;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(_load());
  }

  Future<void> _load() async {
    final st = await widget.state.refreshPermissions();
    if (!mounted) return;
    setState(() => _status = st);
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.state;
    final st = _status;
    return SafeArea(
      top: false,
      child: Container(
        margin: const EdgeInsets.fromLTRB(10, 0, 10, 10),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        decoration: BoxDecoration(
          color: context.mfSurface,
          borderRadius: BorderRadius.circular(MfRadii.l),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(color: context.mfLine, borderRadius: BorderRadius.circular(4)),
                ),
              ),
              const SizedBox(height: 14),
              Text(state.t('permissionsTitle'), style: context.mfText.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Text(
                state.t('permissionsHint'),
                style: context.mfText.bodySmall?.copyWith(color: context.mfInkSoft, height: 1.4),
              ),
              const SizedBox(height: 14),
              if (st == null)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 18),
                  child: Center(child: CircularProgressIndicator(strokeWidth: 2.4)),
                )
              else ...[
                _PermissionRow(
                  icon: Icons.notifications_active_rounded,
                  title: state.t('notificationPermissionOn'),
                  ok: st.notifications,
                  okLabel: state.t('notificationPermissionOn'),
                  offLabel: state.t('notificationPermissionOff'),
                  actionLabel: state.t('allowNotifications'),
                  busy: _busy,
                  onAction: () => _run(() async {
                    await state.requestNotifications();
                  }),
                ),
                Divider(height: 1, color: context.mfLine),
                _PermissionRow(
                  icon: Icons.my_location_rounded,
                  title: state.t('locationPermissionOn'),
                  ok: st.foregroundLocation,
                  okLabel: state.t('locationPermissionOn'),
                  offLabel: state.t('locationPermissionOff'),
                  actionLabel: state.t('allowLocation'),
                  busy: _busy,
                  onAction: () => _run(() async {
                    await MfLocator.ensurePermission();
                    await state.refreshPermissions();
                  }),
                ),
                Divider(height: 1, color: context.mfLine),
                _PermissionRow(
                  icon: Icons.install_mobile_rounded,
                  title: state.t('installPermissionOn'),
                  ok: st.canInstall,
                  okLabel: state.t('installPermissionOn'),
                  offLabel: state.t('installPermissionOff'),
                  actionLabel: state.t('allowInstall'),
                  busy: _busy,
                  onAction: () => _run(() async {
                    await MfPermissions.openInstallSettings();
                  }),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: () => MfPermissions.openNotificationSettings(),
                      icon: const Icon(Icons.notifications_none_rounded, size: 17),
                      label: Text(state.t('notificationSettingsOpen')),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => MfPermissions.openLocationSettings(),
                      icon: const Icon(Icons.map_rounded, size: 17),
                      label: Text(state.t('locationSettingsOpen')),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => MfPermissions.openAppSettings(),
                      icon: const Icon(Icons.settings_rounded, size: 17),
                      label: Text(state.t('openSettings')),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _PermissionRow extends StatelessWidget {
  const _PermissionRow({
    required this.icon,
    required this.title,
    required this.ok,
    required this.okLabel,
    required this.offLabel,
    required this.actionLabel,
    required this.busy,
    required this.onAction,
  });

  final IconData icon;
  final String title;
  final bool ok;
  final String okLabel;
  final String offLabel;
  final String actionLabel;
  final bool busy;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) {
    final color = ok ? MfColors.success : MfColors.danger;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 9),
      child: Row(
        children: [
          Icon(icon, size: 20, color: color),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w600)),
                Text(ok ? okLabel : offLabel, style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, color: color, fontWeight: FontWeight.w600)),
              ],
            ),
          ),
          if (!ok)
            TextButton(
              onPressed: busy ? null : onAction,
              child: Text(actionLabel, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
            ),
        ],
      ),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: child,
    );
  }
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel({required this.text, required this.icon});

  final String text;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 16, color: context.mfMuted),
        const SizedBox(width: 6),
        Text(
          text,
          style: context.mfText.labelMedium?.copyWith(
            fontSize: 12.5,
            fontWeight: FontWeight.w700,
            color: context.mfMuted,
            letterSpacing: 0.2,
          ),
        ),
      ],
    );
  }
}

class _MenuRow extends StatelessWidget {
  const _MenuRow({
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.onTap,
    this.subtitle,
  });

  final IconData icon;
  final Color iconColor;
  final String title;
  final String? subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 58),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
            child: Row(
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: iconColor.withValues(alpha: context.isDark ? 0.24 : 0.10),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(icon, size: 20, color: iconColor),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w600),
                      ),
                      if (subtitle != null && subtitle!.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 1),
                          child: Text(
                            subtitle!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                          ),
                        ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, size: 22, color: context.mfMuted),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _QuickItem {
  const _QuickItem({required this.icon, required this.label, required this.color, required this.onTap});

  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;
}

class _ServiceRow extends StatelessWidget {
  const _ServiceRow({required this.items});

  final List<_QuickItem> items;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) const SizedBox(width: 10),
          Expanded(child: _QuickTile(item: items[i])),
        ],
      ],
    );
  }
}

class _QuickTile extends StatelessWidget {
  const _QuickTile({required this.item});

  final _QuickItem item;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    return Material(
      color: item.color.withValues(alpha: dark ? 0.22 : 0.09),
      borderRadius: BorderRadius.circular(MfRadii.l),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: item.onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 6),
          child: Column(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: context.mfSurface,
                  shape: BoxShape.circle,
                  boxShadow: MfShadows.card(Theme.of(context).brightness),
                ),
                child: Icon(item.icon, color: item.color, size: 21),
              ),
              const SizedBox(height: 8),
              Text(
                item.label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: context.mfText.titleSmall?.copyWith(fontSize: 13, fontWeight: FontWeight.w700),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
