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
import 'registration_screen.dart';

/// Shown for a signed-in merchant whose application is not approved yet
/// (`pending_review`, `needs_info` or `rejected`). The dashboard stays locked
/// until an admin approves; the merchant can re-check the status, fix and
/// resubmit the application, or switch account.
class StatusScreen extends StatefulWidget {
  const StatusScreen({super.key});

  @override
  State<StatusScreen> createState() => _StatusScreenState();
}

class _StatusScreenState extends State<StatusScreen> {
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      // Silent check on entry so an approval made while the app was closed is
      // picked up immediately.
      unawaited(_refresh(silent: true));
    });
  }

  Future<void> _refresh({bool silent = false}) async {
    if (_busy) return;
    final state = AppScope.read(context);
    setState(() => _busy = true);
    try {
      await state.refreshStatus();
      if (!mounted) return;
      setState(() => _busy = false);
      if (!silent && state.hasSession && !state.isApproved) {
        showMfToast(context, state.t('statusUpdated'), tone: MfToastTone.success);
      }
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      if (e.isAuthError) return; // state cleared → root shows login
      if (!silent) showMfToast(context, merchantErrorText(state, e), tone: MfToastTone.error);
    } catch (_) {
      if (!mounted) return;
      setState(() => _busy = false);
      if (!silent) showMfToast(context, state.t('serverError'), tone: MfToastTone.error);
    }
  }

  Future<void> _editApplication(MfApplication app) async {
    final state = AppScope.read(context);
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => RegistrationScreen(application: app),
      ),
    );
    if (!mounted) return;
    // After a successful resubmit the root switches to this status screen
    // with the new application; refresh quietly to confirm.
    if (state.hasSession && !state.isApproved) unawaited(_refresh(silent: true));
  }

  Future<void> _switchAccount() async {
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

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final app = state.application;
    if (app == null) return const SizedBox.shrink();
    final isBn = state.isBn;
    final dark = context.isDark;

    final (String title, String msg, IconData icon, Color accent) = switch (app.status) {
      'needs_info' => (
          state.t('statusNeedsInfoTitle'),
          state.t('statusNeedsInfoMsg'),
          Icons.info_outline_rounded,
          MfColors.parcel,
        ),
      'rejected' => (
          state.t('statusRejectedTitle'),
          state.t('statusRejectedMsg'),
          Icons.cancel_outlined,
          MfColors.red,
        ),
      _ => (
          state.t('statusPendingTitle'),
          state.t('statusPendingMsg'),
          Icons.hourglass_top_rounded,
          MerchantColors.primary,
        ),
    };

    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('statusTitle'),
            subtitle: app.shopName.isNotEmpty ? app.shopName : state.t('appName'),
            showBack: false,
            accent: MerchantColors.primary,
            trailing: const MfLangButton(),
          ),
          Expanded(
            child: RefreshIndicator(
              color: MerchantColors.primary,
              onRefresh: () => _refresh(),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
                children: [
                  MfSectionCard(
                    padding: const EdgeInsets.fromLTRB(18, 20, 18, 18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Center(
                          child: Container(
                            width: 74,
                            height: 74,
                            decoration: BoxDecoration(
                              color: accent.withValues(alpha: dark ? 0.24 : 0.11),
                              shape: BoxShape.circle,
                            ),
                            child: Icon(icon, size: 36, color: accent),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Text(
                          title,
                          textAlign: TextAlign.center,
                          style: context.mfText.titleLarge?.copyWith(fontSize: 20, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          msg,
                          textAlign: TextAlign.center,
                          style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.5),
                        ),
                        const SizedBox(height: 14),
                        Center(
                          child: MfPill(
                            label: appStatusText(state, app.status),
                            tone: appStatusTone(app.status),
                            icon: icon,
                          ),
                        ),
                        if (app.status == 'pending_review' && app.reviewDueAt > app.submittedAt) ...[
                          const SizedBox(height: 10),
                          Center(
                            child: Text(
                              '${state.t('statusReviewDue')} · ${dateTimeFor(isBn, app.reviewDueAt, short: true)}',
                              style: context.mfText.bodySmall?.copyWith(color: context.mfMuted, fontSize: 12),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  if (app.issues.isNotEmpty || app.reviewNote.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    MfSectionCard(
                      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
                      borderColor: app.issues.isNotEmpty ? MfColors.red.withValues(alpha: 0.35) : null,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (app.issues.isNotEmpty) ...[
                            Row(
                              children: [
                                const Icon(Icons.error_outline_rounded, size: 19, color: MfColors.red),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    state.t('statusIssuesTitle'),
                                    style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            for (final issue in app.issues)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 5),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Padding(
                                      padding: const EdgeInsets.only(top: 6),
                                      child: Container(
                                        width: 5,
                                        height: 5,
                                        decoration: const BoxDecoration(color: MfColors.red, shape: BoxShape.circle),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        issueText(state, issue),
                                        style: context.mfText.bodySmall?.copyWith(fontSize: 13, height: 1.45, color: context.mfInkSoft),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                          ],
                          if (app.reviewNote.isNotEmpty) ...[
                            if (app.issues.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Divider(height: 1, color: context.mfLine),
                              const SizedBox(height: 10),
                            ],
                            Text(
                              state.t('statusReviewNote'),
                              style: context.mfText.labelMedium?.copyWith(color: context.mfMuted, fontWeight: FontWeight.w600),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              app.reviewNote,
                              style: context.mfText.bodyMedium?.copyWith(height: 1.45, color: context.mfInkSoft),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  MfSectionCard(
                    padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        MfInfoRow(label: state.t('statusAppId'), value: app.id),
                        Divider(height: 1, color: context.mfLine),
                        MfInfoRow(label: state.t('statusShopName'), value: app.shopName.isEmpty ? '—' : app.shopName),
                        Divider(height: 1, color: context.mfLine),
                        MfInfoRow(label: state.t('statusOwnerName'), value: app.ownerName.isEmpty ? '—' : app.ownerName),
                        Divider(height: 1, color: context.mfLine),
                        MfInfoRow(
                          label: state.t('statusCategory'),
                          value: app.category.isEmpty ? '—' : categoryName(state, app.category),
                        ),
                        Divider(height: 1, color: context.mfLine),
                        MfInfoRow(
                          label: state.t('statusArea'),
                          value: app.areaId.isEmpty ? '—' : areaLabel(state, app.areaId),
                        ),
                        Divider(height: 1, color: context.mfLine),
                        MfInfoRow(
                          label: state.t('statusSubmitted'),
                          value: dateTimeFor(isBn, app.submittedAt),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  MfButton(
                    label: state.t('statusRefresh'),
                    icon: Icons.refresh_rounded,
                    loading: _busy,
                    onPressed: _busy ? null : () => _refresh(),
                  ),
                  if (app.canResubmit) ...[
                    const SizedBox(height: 10),
                    MfButton(
                      label: state.t('statusResubmit'),
                      icon: Icons.edit_note_rounded,
                      variant: MfButtonVariant.outline,
                      onPressed: _busy ? null : () => _editApplication(app),
                    ),
                  ],
                  const SizedBox(height: 8),
                  Center(
                    child: TextButton.icon(
                      onPressed: _busy ? null : _switchAccount,
                      icon: const Icon(Icons.switch_account_outlined, size: 18),
                      label: Text(state.t('statusSwitchAccount')),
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
