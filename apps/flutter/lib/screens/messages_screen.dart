import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/updater.dart';
import '../widgets/page_header.dart';
import '../widgets/route_parts.dart';
import 'support_screen.dart';

/// Messages / notifications. Server-side notification sync is not live yet,
/// so the screen shows the welcome note plus an honest coming-soon note.
class MessagesScreen extends StatelessWidget {
  const MessagesScreen({super.key, this.title});

  final String? title;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return Scaffold(
      body: SingleChildScrollView(
        padding: EdgeInsets.zero,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfBandHeader(
              title: title ?? state.t('messagesTitle'),
              accent: MfColors.ride,
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: context.mfSurface,
                      borderRadius: BorderRadius.circular(MfRadii.l),
                      border: Border.all(color: context.mfLine, width: 1.1),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 44,
                          height: 44,
                          padding: const EdgeInsets.all(6),
                          decoration: BoxDecoration(
                            color: MfColors.brandSoft,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Image.asset('assets/brand/icon-original.png', fit: BoxFit.contain),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      state.t('msgWelcomeTitle'),
                                      style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
                                    ),
                                  ),
                                  Text(
                                    'v$kAppVersion',
                                    style: context.mfText.labelSmall?.copyWith(fontSize: 11),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Text(
                                state.t('msgWelcomeBody'),
                                style: context.mfText.bodySmall?.copyWith(fontSize: 13, height: 1.5),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  MfNoticeBanner(
                    message: state.t('messagesNote'),
                    icon: Icons.notifications_none_rounded,
                    color: MfColors.ride,
                    actionLabel: state.t('supportTitle'),
                    onAction: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(builder: (_) => const SupportScreen()),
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
