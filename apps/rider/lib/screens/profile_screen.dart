import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/permissions.dart';
import '../core/state.dart';
import '../core/strings.dart';
import '../core/ui.dart';
import '../widgets/update_sheet.dart';
import '../core/theme.dart';
import 'profile_edit_screen.dart';

/// Profile tab: rider identity, vehicle, payout account, language, theme,
/// in-app update, rider portal link and logout.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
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
    } on RiderApiException catch (e) {
      if (mounted && !silent) showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
    } catch (_) {
      // Keep the cached profile; the next pull-to-refresh retries.
    }
    if (mounted) setState(() => _refreshing = false);
  }

  Future<void> _logout() async {
    final state = AppScope.read(context);
    final ok = await showMfConfirm(
      context: context,
      title: state.t('logoutTitle'),
      message: state.t('logoutMsg'),
      confirmLabel: state.t('logoutConfirm'),
      cancelLabel: state.t('cancel'),
      destructive: true,
    );
    if (ok == true) {
      await state.logout();
    }
  }

  Future<void> _openPermissions() async {
    final state = AppScope.read(context);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _PermissionsSheet(state: state),
    );
  }

  Future<void> _openPortal() async {
    if (_openingPortal) return;
    final state = AppScope.read(context);
    setState(() => _openingPortal = true);
    var ok = false;
    try {
      ok = await launchUrl(Uri.parse(state.portalUrl), mode: LaunchMode.externalApplication);
    } catch (_) {
      ok = false;
    }
    if (!mounted) return;
    setState(() => _openingPortal = false);
    if (!ok) showMfToast(context, state.t('openFailed'), tone: MfToastTone.error);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final p = state.profile;
    final name = (p?.fullName.trim().isNotEmpty ?? false) ? p!.fullName.trim() : state.t('appName');
    final initial = name.characters.first.toUpperCase();
    final online = state.online;
    return RefreshIndicator(
      color: RiderColors.primary,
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
                colors: [RiderColors.primary, RiderColors.secondary],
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
                  padding: EdgeInsets.fromLTRB(16, MediaQuery.paddingOf(context).top + 14, 16, 18),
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
                            tooltip: state.t('languageLabel'),
                            size: 40,
                            iconSize: 19,
                            onPressed: () => state.setLang(isBn ? MfStrings.enCode : MfStrings.bnCode),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Stack(
                            children: [
                              Container(
                                width: 62,
                                height: 62,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(20),
                                ),
                                child: Text(
                                  initial,
                                  style: const TextStyle(
                                    fontFamily: MfTheme.fontDisplay,
                                    fontSize: 27,
                                    fontWeight: FontWeight.w800,
                                    color: RiderColors.primary,
                                  ),
                                ),
                              ),
                              Positioned(
                                right: -2,
                                bottom: -2,
                                child: Container(
                                  width: 18,
                                  height: 18,
                                  decoration: BoxDecoration(
                                    color: online ? MfColors.success : MfColors.muted,
                                    shape: BoxShape.circle,
                                    border: Border.all(color: Colors.white, width: 2.5),
                                  ),
                                ),
                              ),
                            ],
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
                                const SizedBox(height: 2),
                                Text(
                                  [
                                    if (p != null && p.phone.isNotEmpty) digitsFor(isBn, p.phone),
                                    if (p != null && p.email.isNotEmpty) p.email,
                                  ].join(' · '),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontFamily: MfTheme.fontBody,
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w500,
                                    color: Color(0xD9FFFFFF),
                                  ),
                                ),
                                const SizedBox(height: 5),
                                Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: Colors.white.withValues(alpha: 0.2),
                                        borderRadius: BorderRadius.circular(MfRadii.pill),
                                      ),
                                      child: Text(
                                        state.t('approvedRider'),
                                        style: const TextStyle(
                                          fontFamily: MfTheme.fontBody,
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w700,
                                          color: Colors.white,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: Colors.white.withValues(alpha: 0.2),
                                        borderRadius: BorderRadius.circular(MfRadii.pill),
                                      ),
                                      child: Text(
                                        state.t(online ? 'online' : 'offline'),
                                        style: const TextStyle(
                                          fontFamily: MfTheme.fontBody,
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w700,
                                          color: Colors.white,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(MfRadii.l),
                        ),
                        child: Row(
                          children: [
                            _HeaderStat(
                              value: ratingFor(isBn, p?.rating ?? 5),
                              label: state.t('ratingLabel'),
                              icon: Icons.star_rounded,
                            ),
                            _headerDivider(),
                            _HeaderStat(
                              value: countFor(isBn, p?.trips ?? 0),
                              label: state.t('tripsCount'),
                              icon: Icons.route_rounded,
                            ),
                            _headerDivider(),
                            _HeaderStat(
                              value: digitsFor(isBn, p?.ratingCount ?? 0),
                              label: state.t('ratingGiven'),
                              icon: Icons.rate_review_rounded,
                            ),
                          ],
                        ),
                      ),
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
                _SectionLabel(text: state.t('vehicleTitle'), icon: Icons.two_wheeler_rounded),
                const SizedBox(height: 8),
                _Card(
                  child: Column(
                    children: [
                      _InfoRow(
                        icon: Icons.directions_car_rounded,
                        color: RiderColors.primary,
                        label: state.t('vehicleType'),
                        value: p == null || p.vehicleType.isEmpty ? '—' : serviceLabel(state, p.vehicleType),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _InfoRow(
                        icon: Icons.build_circle_rounded,
                        color: RiderColors.primary,
                        label: state.t('vehicleModel'),
                        value: p == null || p.vehicleModel.isEmpty ? '—' : p.vehicleModel,
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _InfoRow(
                        icon: Icons.pin_rounded,
                        color: RiderColors.primary,
                        label: state.t('vehicleReg'),
                        value: p == null || p.vehicleReg.isEmpty ? '—' : digitsFor(isBn, p.vehicleReg),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _InfoRow(
                        icon: Icons.badge_rounded,
                        color: RiderColors.primary,
                        label: state.t('licenceLabel'),
                        value: p == null || p.licenceNumber.isEmpty ? '—' : digitsFor(isBn, p.licenceNumber),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                _SectionLabel(text: state.t('payoutTitle'), icon: Icons.account_balance_rounded),
                const SizedBox(height: 8),
                _Card(
                  child: _InfoRow(
                    icon: Icons.account_balance_wallet_rounded,
                    color: RiderColors.primary,
                    label: state.t('payoutTitle'),
                    value: p == null || p.payoutAccount.isEmpty ? state.t('payoutNotSet') : p.payoutAccount.label,
                    valueSub: p == null || p.payoutAccount.name.isEmpty ? null : p.payoutAccount.name,
                  ),
                ),
                const SizedBox(height: 18),
                _Card(
                  child: Column(
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            _SectionLabel(text: state.t('languageLabel'), icon: Icons.translate_rounded),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                MfChip(
                                  label: state.t('bangla'),
                                  selected: isBn,
                                  icon: Icons.check_rounded,
                                  accent: RiderColors.primary,
                                  onTap: () => state.setLang(MfStrings.bnCode),
                                ),
                                MfChip(
                                  label: state.t('english'),
                                  selected: !isBn,
                                  icon: Icons.check_rounded,
                                  accent: RiderColors.primary,
                                  onTap: () => state.setLang(MfStrings.enCode),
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
                            _SectionLabel(text: state.t('themeLabel'), icon: Icons.dark_mode_outlined),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                MfChip(
                                  label: state.t('themeSystem'),
                                  selected: state.themeCode == 'system',
                                  accent: RiderColors.primary,
                                  onTap: () => state.setTheme('system'),
                                ),
                                MfChip(
                                  label: state.t('themeLight'),
                                  selected: state.themeCode == 'light',
                                  accent: RiderColors.primary,
                                  onTap: () => state.setTheme('light'),
                                ),
                                MfChip(
                                  label: state.t('themeDark'),
                                  selected: state.themeCode == 'dark',
                                  accent: RiderColors.primary,
                                  onTap: () => state.setTheme('dark'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                _Card(
                  child: Column(
                    children: [
                      _MenuRow(
                        icon: Icons.edit_rounded,
                        iconColor: RiderColors.primary,
                        title: state.t('profileEditTitle'),
                        subtitle: (p?.profileRequest?.isPending ?? false)
                            ? state.t('profileEditPendingTile')
                            : ((p?.profileRequest?.isRejected ?? false) ? state.t('profileEditRejected') : state.t('profileEditSub')),
                        onTap: _openEdit,
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.system_update_rounded,
                        iconColor: RiderColors.primary,
                        title: state.t('appUpdate'),
                        subtitle: state.availableUpdate != null
                            ? '${state.t('newVersion')} v${state.availableUpdate!.version} · ${state.t('currentVersion')} ${state.currentVersion}'
                            : '${state.t('currentVersion')} ${state.currentVersion}',
                        onTap: () => showAppUpdateSheet(context, initialRelease: state.availableUpdate, manual: true),
                      ),
                      Divider(height: 1, color: context.mfLine),
                      _MenuRow(
                        icon: Icons.language_rounded,
                        iconColor: RiderColors.primary,
                        title: state.t('portalLink'),
                        subtitle: state.portalUrl.replaceFirst(RegExp(r'^https?://'), ''),
                        onTap: _openPortal,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                _Card(
                  child: _MenuRow(
                    icon: Icons.location_on_rounded,
                    iconColor: RiderColors.primary,
                    title: state.t('permissionsTitle'),
                    subtitle: state.t('permissionsHint'),
                    onTap: _openPermissions,
                  ),
                ),
                const SizedBox(height: 18),
                MfButton(
                  label: state.t('logout'),
                  icon: Icons.logout_rounded,
                  variant: MfButtonVariant.outline,
                  foreground: MfColors.danger,
                  onPressed: _logout,
                ),
                const SizedBox(height: 14),
                Center(
                  child: Text(
                    '${state.t('appName')} · v${state.currentVersion}',
                    style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _headerDivider() => Container(width: 1, height: 28, color: Colors.white.withValues(alpha: 0.22));
}

class _HeaderStat extends StatelessWidget {
  const _HeaderStat({required this.value, required this.label, required this.icon});

  final String value;
  final String label;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 14, color: Colors.white70),
              const SizedBox(width: 3),
              Text(
                value,
                style: const TextStyle(
                  fontFamily: MfTheme.fontDisplay,
                  fontFamilyFallback: [MfTheme.fontBody],
                  fontSize: 15,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
            ],
          ),
          const SizedBox(height: 1),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontFamily: MfTheme.fontBody,
              fontSize: 10.5,
              fontWeight: FontWeight.w600,
              color: Color(0xCCFFFFFF),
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

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.icon,
    required this.color,
    required this.label,
    required this.value,
    this.valueSub,
  });

  final IconData icon;
  final Color color;
  final String label;
  final String value;
  final String? valueSub;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: color.withValues(alpha: context.isDark ? 0.24 : 0.10),
              shape: BoxShape.circle,
            ),
            child: Icon(icon, size: 20, color: color),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
                ),
                Text(
                  value,
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w600),
                ),
                if (valueSub != null && valueSub!.isNotEmpty)
                  Text(
                    valueSub!,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfInkSoft),
                  ),
              ],
            ),
          ),
        ],
      ),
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
                        Text(
                          subtitle!,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                        ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Icon(Icons.chevron_right_rounded, size: 20, color: context.mfMuted),
              ],
            ),
          ),
        ),
      ),
    );
  }
}


/// Permission & location sheet: live status of foreground location, background
/// ("all the time") location and notifications, each with its own action.
/// Re-checks automatically when the rider returns from Android settings.
class _PermissionsSheet extends StatefulWidget {
  const _PermissionsSheet({required this.state});

  final RiderState state;

  @override
  State<_PermissionsSheet> createState() => _PermissionsSheetState();
}

class _PermissionsSheetState extends State<_PermissionsSheet> with WidgetsBindingObserver {
  RiderPermissionStatus? _status;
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
    if (state == AppLifecycleState.resumed) {
      unawaited(_load());
      unawaited(widget.state.recheckLocationPermissions());
    }
  }

  Future<void> _load() async {
    final st = await widget.state.permissionStatus();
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
                icon: Icons.my_location_rounded,
                title: state.t('locationPermissionOn'),
                ok: st.foregroundLocation || st.backgroundLocation,
                okLabel: state.t('locationPermissionOn'),
                offLabel: state.t('locationPermissionOff'),
                actionLabel: state.t('allowLocation'),
                busy: _busy,
                onAction: () => _run(() async {
                  state.tracker.stop();
                  await state.tracker.start();
                }),
              ),
              Divider(height: 1, color: context.mfLine),
              _PermissionRow(
                icon: Icons.location_searching_rounded,
                title: state.t('bgPermissionOn'),
                ok: st.backgroundLocation,
                okLabel: state.t('bgPermissionOn'),
                offLabel: state.t('bgPermissionOff'),
                actionLabel: state.t('bgLocationAllow'),
                busy: _busy,
                onAction: () => _run(() async {
                  await state.requestBackgroundLocation();
                }),
              ),
              Divider(height: 1, color: context.mfLine),
              _PermissionRow(
                icon: Icons.notifications_active_rounded,
                title: state.t('notificationPermissionOn'),
                ok: st.notifications,
                okLabel: state.t('notificationPermissionOn'),
                offLabel: state.t('notificationPermissionOff'),
                actionLabel: state.t('allowNotifications'),
                busy: _busy,
                onAction: () => _run(() async {
                  await RiderPermissions.requestNotifications();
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
                  await RiderPermissions.openInstallSettings();
                }),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  OutlinedButton.icon(
                    onPressed: () => RiderPermissions.openNotificationSettings(),
                    icon: const Icon(Icons.notifications_none_rounded, size: 17),
                    label: Text(state.t('notificationSettingsOpen')),
                  ),
                  OutlinedButton.icon(
                    onPressed: () => RiderPermissions.openLocationSettings(),
                    icon: const Icon(Icons.map_rounded, size: 17),
                    label: Text(state.t('locationSettingsOpen')),
                  ),
                  OutlinedButton.icon(
                    onPressed: () => RiderPermissions.openAppSettings(),
                    icon: const Icon(Icons.settings_rounded, size: 17),
                    label: Text(state.t('openSettings')),
                  ),
                ],
              ),
            ],
          ],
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
