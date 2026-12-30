import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/nav.dart';
import '../core/updater.dart';
import '../widgets/page_header.dart';
import 'web_portal_screen.dart';

/// About page with the app story, service list and legal links.
class AboutScreen extends StatelessWidget {
  const AboutScreen({super.key});

  static const String version = kAppVersion;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    const modules = ['food', 'grocery', 'ride', 'custom', 'parcel', 'pharmacy'];

    return Scaffold(
      body: SingleChildScrollView(
        padding: EdgeInsets.zero,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfBandHeader(title: state.t('aboutTitle'), accent: MfColors.brand),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Column(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: context.mfSurface,
                            borderRadius: BorderRadius.circular(28),
                            boxShadow: MfShadows.card(Theme.of(context).brightness),
                          ),
                          child: Image.asset('assets/brand/icon-original.png', width: 84, height: 84, fit: BoxFit.contain),
                        ),
                        const SizedBox(height: 12),
                        Text('Meera Foodi', style: context.mfText.displaySmall?.copyWith(fontSize: 23)),
                        const SizedBox(height: 4),
                        Text(
                          '${state.t('versionLabel')} $version',
                          style: context.mfText.labelSmall?.copyWith(letterSpacing: 0.6),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: context.mfSurface,
                      borderRadius: BorderRadius.circular(MfRadii.l),
                      border: Border.all(color: context.mfLine, width: 1.1),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(state.t('aboutBody'), style: context.mfText.bodyMedium?.copyWith(height: 1.6)),
                        const SizedBox(height: 10),
                        Text(
                          state.t('aboutNote'),
                          style: context.mfText.bodySmall?.copyWith(height: 1.55, color: context.mfMuted),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      const gap = 8.0;
                      final width = (constraints.maxWidth - gap * 2) / 3;
                      return Wrap(
                        spacing: gap,
                        runSpacing: gap,
                        children: [
                          for (final m in modules)
                            SizedBox(
                              width: width,
                              child: Container(
                                padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
                                decoration: BoxDecoration(
                                  color: MfModules.of(m).softFor(Theme.of(context).brightness),
                                  borderRadius: BorderRadius.circular(MfRadii.m),
                                ),
                                child: Column(
                                  children: [
                                    Image.asset(
                                      'assets/art/module_$m.png',
                                      width: 40,
                                      height: 40,
                                      fit: BoxFit.contain,
                                      errorBuilder: (_, __, ___) => Icon(
                                        MfModules.of(m).icon,
                                        color: MfModules.of(m).accent,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      MfModules.of(m).label(isBn),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: context.mfText.labelSmall?.copyWith(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                        color: context.mfInk,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                        ],
                      );
                    },
                  ),
                  const SizedBox(height: 16),
                  _LinkTile(
                    icon: Icons.privacy_tip_outlined,
                    label: state.t('privacyPolicy'),
                    onTap: () => pushScreen(
                      context,
                      WebPortalScreen(title: state.t('privacyPolicy'), url: 'https://meerafoodi.xyz/privacy'),
                    ),
                  ),
                  const SizedBox(height: 8),
                  _LinkTile(
                    icon: Icons.description_outlined,
                    label: state.t('termsOfUse'),
                    onTap: () => pushScreen(
                      context,
                      WebPortalScreen(title: state.t('termsOfUse'), url: 'https://meerafoodi.xyz/terms'),
                    ),
                  ),
                  const SizedBox(height: 18),
                  Center(
                    child: Text(
                      '© ${DateTime.now().year} Meera Foodi · meerafoodi.xyz',
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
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

class _LinkTile extends StatelessWidget {
  const _LinkTile({required this.icon, required this.label, required this.onTap});

  final IconData icon;
  final String label;
  final VoidCallback onTap;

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
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          child: Row(
            children: [
              Icon(icon, size: 20, color: context.mfInkSoft),
              const SizedBox(width: 12),
              Expanded(
                child: Text(label, style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w600)),
              ),
              Icon(Icons.chevron_right_rounded, color: context.mfMuted, size: 22),
            ],
          ),
        ),
      ),
    );
  }
}
