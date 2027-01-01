import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/strings.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import '../widgets/account_sheet.dart';
import '../widgets/common.dart';
import '../widgets/store_sheet.dart';
import '../widgets/update_sheet.dart';
import 'profile_edit_screen.dart';

/// Profile tab: shop identity, approval status, store settings, payout
/// account, language, theme, in-app update check, web portal link and logout.
class ProfileTab extends StatefulWidget {
  const ProfileTab({super.key});

  @override
  State<ProfileTab> createState() => _ProfileTabState();
}

class _ProfileTabState extends State<ProfileTab> {
  bool _refreshing = false;
  bool _openingPortal = false;

  @override
  void initState() {
    super.initState();
    // Refresh the approved profile + latest change request when the tab opens.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(_refresh(silent: true));
    });
  }

  Future<void> _openEdit() async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute<void>(builder: (_) => const ProfileEditScreen()),
    );
    if (!mounted) return;
    await _refresh(silent: true);
  }

  Future<void> _refresh({bool silent = false}) async {
    if (_refreshing) return;
    final state = AppScope.read(context);
    setState(() => _refreshing = true);
    try {
      await state.refreshMe(silent: true);
    } on MerchantApiException catch (e) {
      if (mounted && !silent) showMfToast(context, merchantErrorText(state, e), tone: MfToastTone.error);
    } catch (_) {
      if (mounted && !silent) showMfToast(context, state.t('serverError'), tone: MfToastTone.error);
    }
    if (mounted) setState(() => _refreshing = false);
  }

  Future<void> _openPortal() async {
    if (_openingPortal) return;
    final state = AppScope.read(context);
    setState(() => _openingPortal = true);
    var ok = false;
    try {
      ok = await launchUrl(Uri.parse('https://meerafoodi.xyz/merchant'), mode: LaunchMode.externalApplication);
    } catch (_) {
      ok = false;
    }
    if (!mounted) return;
    setState(() => _openingPortal = false);
    if (!ok) showMfToast(context, state.t('openFailed'), tone: MfToastTone.error);
  }

  Future<void> _logout() async {
    final state = AppScope.read(context);
    final ok = await showMfConfirm(
      context: context,
      title: state.t('profileLogoutTitle'),
      message: state.t('profileLogoutMsg'),
      confirmLabel: state.t('profileLogoutConfirm'),
      cancelLabel: state.t('cancel'),
      destructive: true,
    );
    if (ok == true) await state.logout();
  }

  Future<void> _checkUpdate() async {
    await showAppUpdateSheet(context, manual: true);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final app = state.application;
    final isBn = state.isBn;
    final dark = context.isDark;
    final shop = app?.shopName.trim().isNotEmpty == true ? app!.shopName.trim() : state.t('appName');
    final owner = app?.ownerName.trim() ?? '';
    final initial = shop.characters.first.toUpperCase();

    return RefreshIndicator(
      color: MerchantColors.primary,
      onRefresh: _refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        children: [
          Container(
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
                Padding(
                  padding: EdgeInsets.fromLTRB(16, MediaQuery.paddingOf(context).top + 14, 16, 20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Text(
                            state.t('profileTitle'),
                            style: context.mfText.titleMedium?.copyWith(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 17),
                          ),
                          const Spacer(),
                          MfIconButton(
                            icon: Icons.translate_rounded,
                            foreground: Colors.white,
                            background: Colors.white.withValues(alpha: 0.16),
                            tooltip: state.t('profileLanguage'),
                            size: 40,
                            iconSize: 19,
                            onPressed: () => state.setLang(isBn ? MfStrings.enCode : MfStrings.bnCode),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          Container(
                            width: 58,
                            height: 58,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: Colors.white,
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white.withValues(alpha: 0.6), width: 2),
                            ),
                            child: Text(
                              initial,
                              style: const TextStyle(
                                fontFamily: MfTheme.fontDisplay,
                                fontFamilyFallback: [MfTheme.fontBody],
                                fontSize: 26,
                                fontWeight: FontWeight.w800,
                                color: MerchantColors.primary,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  shop,
                                  maxLines: 2,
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
                                if (owner.isNotEmpty) ...[
                                  const SizedBox(height: 2),
                                  Text(
                                    owner,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontFamily: MfTheme.fontBody,
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w500,
                                      color: Color(0xD9FFFFFF),
                                    ),
                                  ),
                                ],
                                const SizedBox(height: 6),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.18),
                                    borderRadius: BorderRadius.circular(MfRadii.pill),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(Icons.verified_rounded, size: 13, color: Colors.white),
                                      const SizedBox(width: 4),
                                      Flexible(
                                        child: Text(
                                          state.t('profileApproved'),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontFamily: MfTheme.fontBody,
                                            fontSize: 11.5,
                                            fontWeight: FontWeight.w700,
                                            color: Colors.white,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _sectionTitle(context, state.t('profileShopSection'), Icons.storefront_rounded),
                const SizedBox(height: 9),
                MfSectionCard(
                  padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
                  child: Column(
                    children: [
                      MfInfoRow(label: state.t('profileApplicationId'), value: app?.id ?? '—'),
                      Divider(height: 1, color: context.mfLine),
                      MfInfoRow(label: state.t('profileOwner'), value: owner.isEmpty ? '—' : owner),
                      Divider(height: 1, color: context.mfLine),
                      MfInfoRow(label: state.t('profilePhone'), value: displayPhone(app?.phone ?? '')),
                      if ((app?.email ?? '').isNotEmpty) ...[
                        Divider(height: 1, color: context.mfLine),
                        MfInfoRow(label: state.t('profileEmail'), value: app!.email),
                      ],
                      Divider(height: 1, color: context.mfLine),
                      MfInfoRow(
                        label: state.t('profileCategory'),
                        value: (app?.category ?? '').isEmpty ? '—' : categoryName(state, app!.category),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      MfInfoRow(
                        label: state.t('profileAddress'),
                        value: [
                          if ((app?.areaId ?? '').isNotEmpty) areaLabel(state, app!.areaId),
                          if ((app?.addressLine ?? '').isNotEmpty) app!.addressLine,
                        ].join(', ').isEmpty
                            ? '—'
                            : [
                                if ((app?.areaId ?? '').isNotEmpty) areaLabel(state, app!.areaId),
                                if ((app?.addressLine ?? '').isNotEmpty) app!.addressLine,
                              ].join(', '),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                _sectionTitle(context, state.t('profileSettings'), Icons.settings_rounded),
                const SizedBox(height: 9),
                MfSectionCard(
                  padding: const EdgeInsets.fromLTRB(8, 4, 8, 4),
                  child: Column(
                    children: [
                      _tile(
                        context,
                        icon: Icons.edit_rounded,
                        color: MerchantColors.primary,
                        label: state.t('profileEditTitle'),
                        value: app?.profileRequest?.isPending == true
                            ? state.t('profileEditPendingTile')
                            : (app?.profileRequest?.isRejected == true ? state.t('profileEditRejected') : null),
                        onTap: _openEdit,
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _tile(
                        context,
                        icon: Icons.storefront_rounded,
                        color: MerchantColors.primary,
                        label: state.t('profileStoreSettings'),
                        onTap: () => showStoreSheet(context),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _tile(
                        context,
                        icon: Icons.account_balance_wallet_rounded,
                        color: MfColors.success,
                        label: state.t('profilePayoutAccount'),
                        value: app != null && app.payoutAccount.isComplete
                            ? payoutMethodText(state, app.payoutAccount.method)
                            : state.t('earningsAccountNone'),
                        onTap: () => showPayoutAccountSheet(context),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _tile(
                        context,
                        icon: Icons.system_update_rounded,
                        color: MfColors.ride,
                        label: state.t('profileAppUpdate'),
                        value: 'v${state.currentVersion}',
                        onTap: _checkUpdate,
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _tile(
                        context,
                        icon: Icons.language_rounded,
                        color: MfColors.parcel,
                        label: state.t('profileLanguage'),
                        value: isBn ? 'বাংলা' : 'English',
                        onTap: () => state.setLang(isBn ? MfStrings.enCode : MfStrings.bnCode),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(8, 10, 8, 10),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Container(
                                  width: 36,
                                  height: 36,
                                  decoration: BoxDecoration(
                                    color: MfColors.custom.withValues(alpha: dark ? 0.24 : 0.11),
                                    borderRadius: BorderRadius.circular(11),
                                  ),
                                  child: const Icon(Icons.palette_outlined, size: 19, color: MfColors.custom),
                                ),
                                const SizedBox(width: 10),
                                Text(
                                  state.t('profileTheme'),
                                  style: context.mfText.bodyMedium?.copyWith(fontSize: 14, fontWeight: FontWeight.w600),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                for (final code in const ['system', 'light', 'dark']) ...[
                                  Expanded(
                                    child: MfChip(
                                      label: state.t(
                                        code == 'dark'
                                            ? 'profileDark'
                                            : (code == 'light' ? 'profileLight' : 'profileSystem'),
                                      ),
                                      selected: state.themeCode == code,
                                      accent: MerchantColors.primary,
                                      onTap: () => state.setTheme(code),
                                    ),
                                  ),
                                  if (code != 'dark') const SizedBox(width: 8),
                                ],
                              ],
                            ),
                          ],
                        ),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _tile(
                        context,
                        icon: Icons.public_rounded,
                        color: MfColors.skyBlue,
                        label: state.t('profilePortal'),
                        value: 'meerafoodi.xyz/merchant',
                        busy: _openingPortal,
                        onTap: _openPortal,
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _tile(
                        context,
                        icon: Icons.info_outline_rounded,
                        color: context.mfMuted,
                        label: state.t('profileVersion'),
                        value: 'v${state.currentVersion}',
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                MfButton(
                  label: state.t('profileLogout'),
                  icon: Icons.logout_rounded,
                  variant: MfButtonVariant.outline,
                  foreground: MfColors.red,
                  onPressed: _logout,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _sectionTitle(BuildContext context, String title, IconData icon) {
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

  Widget _tile(
    BuildContext context, {
    required IconData icon,
    required Color color,
    required String label,
    String? value,
    VoidCallback? onTap,
    bool busy = false,
  }) {
    final dark = context.isDark;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(MfRadii.m),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 10, 6, 10),
          child: Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: dark ? 0.24 : 0.11),
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Icon(icon, size: 19, color: color),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  label,
                  style: context.mfText.bodyMedium?.copyWith(fontSize: 14, fontWeight: FontWeight.w600),
                ),
              ),
              if (value != null)
                Flexible(
                  child: Text(
                    value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.right,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                  ),
                ),
              if (busy)
                const Padding(
                  padding: EdgeInsets.only(left: 6),
                  child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                )
              else if (onTap != null)
                Padding(
                  padding: const EdgeInsets.only(left: 2),
                  child: Icon(Icons.chevron_right_rounded, size: 20, color: context.mfMuted),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
