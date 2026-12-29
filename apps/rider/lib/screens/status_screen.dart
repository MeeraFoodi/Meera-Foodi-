import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/strings.dart';
import '../core/ui.dart';
import '../widgets/header.dart';
import '../core/theme.dart';

/// Shown when a rider signs in with a verified number / email that does not
/// (yet) belong to an approved rider: explains the application status and
/// links to the rider portal on meerafoodi.xyz.
class StatusScreen extends StatefulWidget {
  const StatusScreen({super.key});

  @override
  State<StatusScreen> createState() => _StatusScreenState();
}

class _StatusScreenState extends State<StatusScreen> {
  bool _refreshing = false;

  Future<void> _refresh() async {
    if (_refreshing) return;
    final state = AppScope.read(context);
    setState(() => _refreshing = true);
    try {
      final code = await state.refreshStatus();
      if (!mounted) return;
      setState(() => _refreshing = false);
      if (code.isEmpty) return; // Approved — root switches to the home shell.
      showMfToast(context, '${state.t('statusRefresh')}: ${state.t('statusTitle')}', tone: MfToastTone.info);
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() => _refreshing = false);
      showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
    }
  }

  Future<void> _openPortal() async {
    final state = AppScope.read(context);
    var ok = false;
    try {
      ok = await launchUrl(Uri.parse(state.portalUrl), mode: LaunchMode.externalApplication);
    } catch (_) {
      ok = false;
    }
    if (!ok && mounted) {
      showMfToast(context, state.t('openFailed'), tone: MfToastTone.error);
    }
  }

  (String titleKey, String msgKey, IconData icon, Color color) _view(String? code) {
    switch (code) {
      case 'application_pending':
        return ('statusPendingTitle', 'statusPendingMsg', Icons.hourglass_top_rounded, RiderColors.secondary);
      case 'application_needs_info':
        return ('statusNeedsInfoTitle', 'statusNeedsInfoMsg', Icons.info_rounded, RiderColors.secondary);
      case 'application_rejected':
        return ('statusRejectedTitle', 'statusRejectedMsg', Icons.cancel_rounded, MfColors.danger);
      case 'not_applied':
        return ('statusNotAppliedTitle', 'statusNotAppliedMsg', Icons.person_search_rounded, RiderColors.primary);
      default:
        return ('statusNotApprovedTitle', 'statusNotApprovedMsg', Icons.lock_rounded, MfColors.danger);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final code = state.blockCode;
    final app = state.application;
    final view = _view(code);
    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('statusTitle'),
            subtitle: state.t('appName'),
            accent: RiderColors.primary,
            showBack: false,
            bottomPadding: 16,
            trailing: TextButton(
              onPressed: () => state.setLang(state.isBn ? MfStrings.enCode : MfStrings.bnCode),
              style: TextButton.styleFrom(
                foregroundColor: Colors.white,
                backgroundColor: Colors.white.withValues(alpha: 0.16),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                minimumSize: const Size(44, 40),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.pill)),
              ),
              child: Text(state.isBn ? 'EN' : 'বাং', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(18, 18, 18, 28),
              children: [
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: context.mfSurface,
                    borderRadius: BorderRadius.circular(MfRadii.xl),
                    border: Border.all(color: context.mfLine, width: 1.1),
                  ),
                  child: Column(
                    children: [
                      Container(
                        width: 66,
                        height: 66,
                        decoration: BoxDecoration(
                          color: view.$4.withValues(alpha: context.isDark ? 0.22 : 0.12),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(view.$3, size: 34, color: view.$4),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        state.t(view.$1),
                        textAlign: TextAlign.center,
                        style: context.mfText.titleLarge?.copyWith(fontSize: 19, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        state.t(view.$2),
                        textAlign: TextAlign.center,
                        style: context.mfText.bodyMedium?.copyWith(fontSize: 13.5, color: context.mfInkSoft, height: 1.5),
                      ),
                    ],
                  ),
                ),
                if (app != null) ...[
                  const SizedBox(height: 12),
                  _ApplicationCard(application: app, accent: view.$4),
                ],
                const SizedBox(height: 16),
                MfButton(
                  label: state.t('statusRefresh'),
                  icon: Icons.refresh_rounded,
                  color: RiderColors.primary,
                  loading: _refreshing,
                  onPressed: _refreshing ? null : _refresh,
                ),
                const SizedBox(height: 10),
                MfButton(
                  label: state.t(code == 'not_applied' ? 'statusApply' : 'statusPortal'),
                  icon: Icons.open_in_new_rounded,
                  variant: MfButtonVariant.outline,
                  onPressed: _openPortal,
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _refreshing
                      ? null
                      : () async {
                          await state.clearBlock();
                        },
                  child: Text(state.t('statusSwitchAccount')),
                ),
                const SizedBox(height: 6),
                Text(
                  state.portalUrl,
                  textAlign: TextAlign.center,
                  style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ApplicationCard extends StatelessWidget {
  const _ApplicationCard({required this.application, required this.accent});

  final MfApplication application;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final a = application;
    final rows = <(String, String)>[
      if (a.fullName.isNotEmpty) (state.t('customerLabel'), a.fullName),
      if (a.vehicleType.isNotEmpty) (state.t('vehicleType'), '${serviceLabel(state, a.vehicleType)}${a.vehicleModel.isEmpty ? '' : ' · ${a.vehicleModel}'}'),
      if (a.vehicleReg.isNotEmpty) (state.t('vehicleReg'), a.vehicleReg),
      if (a.submittedAt > 0) (state.t('statusSubmitted'), dateTimeFor(state.isBn, a.submittedAt)),
    ];
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.badge_rounded, size: 18, color: accent),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  state.t('statusTitle'),
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                ),
              ),
              if (a.id.isNotEmpty)
                Text(digitsFor(state.isBn, a.id), style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted)),
            ],
          ),
          for (final r in rows) ...[
            const SizedBox(height: 8),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                  width: 108,
                  child: Text(r.$1, style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted)),
                ),
                Expanded(
                  child: Text(r.$2, style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w600)),
                ),
              ],
            ),
          ],
          if (a.issues.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(
              state.t('statusIssuesTitle'),
              style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700, color: MfColors.danger),
            ),
            const SizedBox(height: 4),
            for (final issue in a.issues)
              Padding(
                padding: const EdgeInsets.only(bottom: 3),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Padding(
                      padding: EdgeInsets.only(top: 2),
                      child: Icon(Icons.circle, size: 6, color: MfColors.danger),
                    ),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Text(issue, style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.35)),
                    ),
                  ],
                ),
              ),
          ],
          if (a.reviewNote.isNotEmpty) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: context.mfSurface2,
                borderRadius: BorderRadius.circular(MfRadii.m),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    state.t('statusReviewNote'),
                    style: context.mfText.labelSmall?.copyWith(fontSize: 11, fontWeight: FontWeight.w700, color: context.mfMuted),
                  ),
                  const SizedBox(height: 3),
                  Text(a.reviewNote, style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.4)),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
