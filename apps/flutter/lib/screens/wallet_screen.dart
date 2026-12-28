import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/ui.dart';
import '../widgets/page_header.dart';

/// Wallet screen. There is no payment gateway or wallet ledger on the Worker,
/// so the balance is honestly ৳0 with top-up marked as coming soon.
class WalletScreen extends StatelessWidget {
  const WalletScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    return Scaffold(
      body: SingleChildScrollView(
        padding: EdgeInsets.zero,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfBandHeader(title: state.t('walletTitle'), accent: MfColors.green),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(MfRadii.xl),
                      gradient: const LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [MfColors.green, Color(0xFF14532D)],
                      ),
                      boxShadow: MfShadows.accent(MfColors.green),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              width: 42,
                              height: 42,
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.14),
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(Icons.account_balance_wallet_rounded, color: Colors.white, size: 21),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                state.t('walletBalance'),
                                style: const TextStyle(
                                  fontFamily: MfTheme.fontBody,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xE6FFFFFF),
                                ),
                              ),
                            ),
                            MfPill(label: state.t('comingSoon'), tone: MfTone.amber, icon: Icons.schedule_rounded),
                          ],
                        ),
                        const SizedBox(height: 18),
                        Text(
                          moneyFor(isBn, 0),
                          style: const TextStyle(
                            fontFamily: MfTheme.fontDisplay,
                            fontFamilyFallback: [MfTheme.fontBody],
                            fontSize: 38,
                            fontWeight: FontWeight.w800,
                            color: Colors.white,
                            height: 1.1,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          isBn ? 'মীরা ফুডি ওয়ালেট' : 'Meera Foodi Wallet',
                          style: const TextStyle(
                            fontFamily: MfTheme.fontBody,
                            fontSize: 13,
                            color: Color(0xCCFFFFFF),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  MfComingSoon(
                    title: state.t('walletSoonTitle'),
                    message: state.t('walletSoonMsg'),
                    icon: Icons.account_balance_wallet_outlined,
                    accent: MfColors.grocery,
                  ),
                  const SizedBox(height: 18),
                  Text(state.t('walletTxns'), style: context.mfText.headlineSmall?.copyWith(fontSize: 17.5)),
                  const SizedBox(height: 8),
                  MfEmptyState(
                    icon: Icons.receipt_long_outlined,
                    iconColor: MfColors.grocery,
                    title: state.t('noTxns'),
                    message: state.t('walletSoonMsg'),
                    compact: true,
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
