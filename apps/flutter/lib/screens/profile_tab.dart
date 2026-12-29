import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_state.dart';
import '../core/nav.dart';
import '../core/ui.dart';
import 'about_screen.dart';
import 'favourites_screen.dart';
import 'support_screen.dart';
import 'wallet_screen.dart';
import '../widgets/update_sheet.dart';
import '../core/updater.dart';
import 'web_portal_screen.dart';

/// Profile & settings tab: account, language, theme, area, partner portals
/// (Merchant / Rider) and help pages.
class ProfileTab extends StatelessWidget {
  const ProfileTab({super.key, required this.onRequireAuth});

  final VoidCallback onRequireAuth;

  static const String merchantUrl = 'https://meerafoodi.xyz/merchant';
  static const String riderUrl = 'https://meerafoodi.xyz/rider';
  static const String privacyUrl = 'https://meerafoodi.xyz/privacy';
  static const String termsUrl = 'https://meerafoodi.xyz/terms';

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
    final name = loggedIn
        ? (session!.name.trim().isNotEmpty
            ? session.name.trim()
            : (isBn ? 'মীরা ফুডি ব্যবহারকারী' : 'Meera Foodi user'))
        : state.t('guestName');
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
                            onPressed: onRequireAuth,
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
                        iconColor: MfColors.shops,
                        title: state.t('partnerMerchant'),
                        subtitle: state.t('partnerMerchantSub'),
                        onTap: () => _openWeb(context, 'partnerMerchant', merchantUrl),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.two_wheeler_rounded,
                        iconColor: MfColors.ride,
                        title: state.t('partnerRider'),
                        subtitle: state.t('partnerRiderSub'),
                        onTap: () => _openWeb(context, 'partnerRider', riderUrl),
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
                        onTap: () => _openWeb(context, 'privacyPolicy', privacyUrl),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.description_outlined,
                        iconColor: MfColors.muted,
                        title: state.t('termsOfUse'),
                        onTap: () => _openWeb(context, 'termsOfUse', termsUrl),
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
