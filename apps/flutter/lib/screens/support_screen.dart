import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../widgets/page_header.dart';

/// Help & support: real contact channels (email / phone), common questions
/// and an honest note that in-app tickets are not live yet.
class SupportScreen extends StatelessWidget {
  const SupportScreen({super.key});

  static const String supportEmail = 'support@meerafoodi.xyz';
  static const String supportPhone = '+8801700000000';

  Future<void> _open(BuildContext context, Uri uri) async {
    final ok = await launchUrl(uri);
    if (!ok && context.mounted) {
      showMfToast(context, AppScope.read(context).t('openFailed'), tone: MfToastTone.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final faqs = [
      (state.t('faq1Q'), state.t('faq1A')),
      (state.t('faq2Q'), state.t('faq2A')),
      (state.t('faq3Q'), state.t('faq3A')),
    ];

    return Scaffold(
      body: SingleChildScrollView(
        padding: EdgeInsets.zero,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfBandHeader(
              title: state.t('supportTitle'),
              subtitle: state.t('supportSub'),
              accent: MfColors.parcel,
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _ContactTile(
                    icon: Icons.mail_outline_rounded,
                    label: state.t('supportEmail'),
                    value: supportEmail,
                    color: MfColors.brand,
                    onTap: () => _open(context, Uri(scheme: 'mailto', path: supportEmail)),
                  ),
                  const SizedBox(height: 10),
                  _ContactTile(
                    icon: Icons.call_outlined,
                    label: state.t('supportPhone'),
                    value: state.isBn ? '০১৭০০-০০০০০০' : '+880 1700-000000',
                    hint: state.t('supportHours'),
                    color: MfColors.grocery,
                    onTap: () => _open(context, Uri(scheme: 'tel', path: supportPhone)),
                  ),
                  const SizedBox(height: 16),
                  MfComingSoon(
                    title: state.t('supportSoonTitle'),
                    message: state.t('supportSoonMsg'),
                    icon: Icons.confirmation_number_outlined,
                    accent: MfColors.parcel,
                  ),
                  const SizedBox(height: 18),
                  Text(state.t('supportFaqTitle'), style: context.mfText.headlineSmall?.copyWith(fontSize: 17.5)),
                  const SizedBox(height: 10),
                  Container(
                    decoration: BoxDecoration(
                      color: context.mfSurface,
                      borderRadius: BorderRadius.circular(MfRadii.l),
                      border: Border.all(color: context.mfLine, width: 1.1),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      children: [
                        for (var i = 0; i < faqs.length; i++) ...[
                          if (i > 0) Divider(height: 1, color: context.mfLine),
                          Theme(
                            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                            child: ExpansionTile(
                              tilePadding: const EdgeInsets.symmetric(horizontal: 14),
                              childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
                              iconColor: MfColors.brand,
                              collapsedIconColor: context.mfMuted,
                              shape: const Border(),
                              collapsedShape: const Border(),
                              title: Text(
                                faqs[i].$1,
                                style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w600),
                              ),
                              children: [
                                Align(
                                  alignment: Alignment.centerLeft,
                                  child: Text(
                                    faqs[i].$2,
                                    style: context.mfText.bodySmall?.copyWith(fontSize: 13, height: 1.55),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ContactTile extends StatelessWidget {
  const _ContactTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.color,
    required this.onTap,
    this.hint,
  });

  final IconData icon;
  final String label;
  final String value;
  final Color color;
  final VoidCallback onTap;
  final String? hint;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: context.mfSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: context.isDark ? 0.24 : 0.10),
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: color, size: 22),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 1),
                    Text(value, style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700)),
                    if (hint != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(hint!, style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted)),
                      ),
                  ],
                ),
              ),
              Icon(Icons.open_in_new_rounded, size: 18, color: context.mfMuted),
            ],
          ),
        ),
      ),
    );
  }
}
