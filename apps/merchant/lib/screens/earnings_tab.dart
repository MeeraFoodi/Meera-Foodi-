import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/state.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import '../widgets/account_sheet.dart';
import '../widgets/common.dart';
import '../widgets/header.dart';

/// Earnings tab: ledger balance, payout account, payout requests and history,
/// and the per-order earning / commission ledger from the Worker.
class EarningsTab extends StatefulWidget {
  const EarningsTab({super.key});

  @override
  State<EarningsTab> createState() => _EarningsTabState();
}

class _EarningsTabState extends State<EarningsTab> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final ws = WorkspaceScope.of(context);
      if (!ws.earningsLoaded && !ws.earningsLoading) {
        unawaited(ws.refreshEarnings().catchError((_) {}));
      }
    });
  }

  Future<void> _openRequestSheet(MfPayoutSummary p) async {
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    if (p.account == null || p.account?.isComplete != true) {
      final go = await showMfConfirm(
        context: context,
        title: state.t('earningsAccountTitle'),
        message: state.t('errAccountMissing'),
        confirmLabel: state.t('earningsAccountEdit'),
        cancelLabel: state.t('cancel'),
      );
      if (go == true && mounted) await showPayoutAccountSheet(context);
      return;
    }
    final ok = await showMfSheet<bool>(
      context: context,
      builder: (_) => _PayoutRequestSheet(summary: p),
    );
    if (ok == true && mounted) {
      unawaited(ws.refreshEarnings(silent: true).catchError((_) {}));
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final ws = WorkspaceScope.of(context);
    final isBn = state.isBn;
    final payouts = ws.payouts;
    final earnings = ws.earnings;
    final loading = ws.earningsLoading && !ws.earningsLoaded && payouts == null && earnings == null;
    final err = ws.earningsError;

    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('earningsTitle'),
            subtitle: state.t('earningsSub'),
            accent: MerchantColors.primary,
            showBack: false,
            bottomPadding: 16,
            trailing: MfIconButton(
              icon: Icons.refresh_rounded,
              foreground: Colors.white,
              background: Colors.white.withValues(alpha: 0.16),
              tooltip: state.t('refresh'),
              size: 42,
              iconSize: 20,
              onPressed: ws.earningsLoading ? null : () => ws.refreshEarnings(),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              color: MerchantColors.primary,
              onRefresh: () => ws.refreshEarnings(),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
                children: [
                  if (loading)
                    MfLoadingBox(height: 320, label: state.t('refresh'))
                  else if (err != null && payouts == null && earnings == null)
                    MfSectionCard(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      child: MfEmptyState(
                        icon: Icons.wifi_off_rounded,
                        iconColor: MfColors.danger,
                        title: state.t('earningsTitle'),
                        message: err is MerchantApiException ? merchantErrorText(state, err) : state.t('serverError'),
                        actionLabel: state.t('retry'),
                        onAction: () => ws.refreshEarnings(),
                        compact: true,
                      ),
                    )
                  else ...[
                    if (err != null) ...[
                      MfNotice(
                        icon: Icons.wifi_off_rounded,
                        color: MfColors.red,
                        message: err is MerchantApiException ? merchantErrorText(state, err) : state.t('serverError'),
                      ),
                      const SizedBox(height: 10),
                    ],
                    if (payouts != null) _balanceCard(context, state, payouts, isBn),
                    const SizedBox(height: 12),
                    _accountCard(context, state, payouts),
                    const SizedBox(height: 14),
                    if (payouts != null) ..._payoutsSection(context, state, payouts, isBn),
                    const SizedBox(height: 16),
                    _ledgerSection(context, state, earnings, isBn),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _balanceCard(BuildContext context, MerchantState state, MfPayoutSummary p, bool isBn) {
    final schedule = isBn ? p.scheduleBn : p.scheduleEn;
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 18, 18, 16),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [MerchantColors.primary, MfColors.brandBright],
        ),
        borderRadius: BorderRadius.circular(MfRadii.xl),
        boxShadow: [
          BoxShadow(
            color: MerchantColors.primary.withValues(alpha: 0.25),
            blurRadius: 18,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            state.t('earningsBalance'),
            style: const TextStyle(
              fontFamily: MfTheme.fontBody,
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
              color: Color(0xD9FFFFFF),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            moneyGrouped(isBn, p.balance),
            style: const TextStyle(
              fontFamily: MfTheme.fontDisplay,
              fontFamilyFallback: [MfTheme.fontBody],
              fontSize: 32,
              fontWeight: FontWeight.w800,
              color: Colors.white,
              height: 1.15,
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _MiniStat(
                  label: state.t('earningsAvailable'),
                  value: moneyFor(isBn, p.available),
                  icon: Icons.account_balance_wallet_rounded,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _MiniStat(
                  label: state.t('earningsReserved'),
                  value: moneyFor(isBn, p.reserved),
                  icon: Icons.lock_clock_rounded,
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          MfButton(
            label: state.t('earningsRequest'),
            icon: Icons.payments_outlined,
            color: Colors.white,
            foreground: MerchantColors.primary,
            onPressed: p.available > 0 ? () => _openRequestSheet(p) : null,
          ),
          const SizedBox(height: 10),
          Text(
            state.t('earningsFeeLine', args: {
              'f': moneyFor(isBn, p.payoutFeeBdt),
              'p': digitsFor(isBn, p.payoutFeePct == p.payoutFeePct.roundToDouble() ? p.payoutFeePct.toInt() : p.payoutFeePct),
              'm': moneyFor(isBn, p.minPayoutBdt),
            }),
            style: const TextStyle(
              fontFamily: MfTheme.fontBody,
              fontSize: 11.5,
              fontWeight: FontWeight.w500,
              color: Color(0xD9FFFFFF),
              height: 1.4,
            ),
          ),
          if (schedule.isNotEmpty) ...[
            const SizedBox(height: 2),
            Text(
              state.t('earningsSchedule', args: {'s': schedule}),
              style: const TextStyle(
                fontFamily: MfTheme.fontBody,
                fontSize: 11.5,
                fontWeight: FontWeight.w500,
                color: Color(0xD9FFFFFF),
                height: 1.4,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _accountCard(BuildContext context, MerchantState state, MfPayoutSummary? p) {
    final acc = p?.account ?? state.application?.payoutAccount;
    final has = acc != null && acc.isComplete;
    return MfSectionCard(
      onTap: () => showPayoutAccountSheet(context),
      padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
      child: Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(
              color: MerchantColors.primary.withValues(alpha: context.isDark ? 0.24 : 0.10),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              has ? Icons.account_balance_wallet_rounded : Icons.add_card_rounded,
              size: 21,
              color: MerchantColors.primary,
            ),
          ),
          const SizedBox(width: 11),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  state.t('earningsAccountTitle'),
                  style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 2),
                Text(
                  has
                      ? '${payoutMethodText(state, acc.method)} · ${acc.name} · ${acc.method == 'bank' ? '${acc.bankName} · ' : ''}${digitsFor(state.isBn, acc.number)}'
                      : state.t('earningsAccountNone'),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.bodyMedium?.copyWith(
                    fontSize: 13.5,
                    fontWeight: has ? FontWeight.w700 : FontWeight.w600,
                    color: has ? context.mfInk : context.mfMuted,
                    height: 1.35,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 6),
          TextButton(
            onPressed: () => showPayoutAccountSheet(context),
            style: TextButton.styleFrom(minimumSize: const Size(44, 36), padding: const EdgeInsets.symmetric(horizontal: 8)),
            child: Text(state.t(has ? 'earningsAccountEdit' : 'add')),
          ),
        ],
      ),
    );
  }

  List<Widget> _payoutsSection(BuildContext context, MerchantState state, MfPayoutSummary p, bool isBn) {
    return [
      Row(
        children: [
          const Icon(Icons.history_rounded, size: 18, color: MerchantColors.primary),
          const SizedBox(width: 7),
          Expanded(
            child: Text(
              state.t('earningsPayouts'),
              style: context.mfText.titleSmall?.copyWith(fontSize: 15, fontWeight: FontWeight.w800),
            ),
          ),
        ],
      ),
      const SizedBox(height: 10),
      if (p.payouts.isEmpty)
        MfSectionCard(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: MfEmptyState(
            icon: Icons.payments_outlined,
            iconColor: MerchantColors.primary,
            title: state.t('earningsNoPayoutsTitle'),
            message: state.t('earningsNoPayoutsMsg'),
            compact: true,
          ),
        )
      else
        for (final item in p.payouts) ...[
          MfSectionCard(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            moneyFor(isBn, item.amount),
                            style: context.mfText.titleSmall?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            dateTimeFor(isBn, item.requestedAt, short: true),
                            style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                          ),
                        ],
                      ),
                    ),
                    MfPill(label: payoutStatusText(state, item.status), tone: payoutTone(item.status)),
                  ],
                ),
                const SizedBox(height: 8),
                Divider(height: 1, color: context.mfLine),
                const SizedBox(height: 6),
                MfInfoRow(label: state.t('earningsFee'), value: moneyFor(isBn, item.fee)),
                MfInfoRow(label: state.t('earningsNet'), value: moneyFor(isBn, item.netAmount), bold: true, valueColor: MfColors.success),
                if (item.method.isNotEmpty)
                  MfInfoRow(
                    label: state.t('earningsAccountTitle'),
                    value: '${payoutMethodText(state, item.method)}${item.accountNumber.isEmpty ? '' : ' · ${digitsFor(isBn, item.accountNumber)}'}',
                  ),
                if (item.paidAt > 0)
                  MfInfoRow(label: state.t('earningsPayoutPaid'), value: dateTimeFor(isBn, item.paidAt, short: true)),
                if (item.adminNote.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    '${state.t('statusReviewNote')}: ${item.adminNote}',
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft, height: 1.4),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
    ];
  }

  Widget _ledgerSection(
    BuildContext context,
    MerchantState state,
    ({int balance, List<MfLedgerEntry> entries})? earnings,
    bool isBn,
  ) {
    final entries = earnings?.entries ?? const <MfLedgerEntry>[];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const Icon(Icons.receipt_long_rounded, size: 18, color: MerchantColors.primary),
            const SizedBox(width: 7),
            Expanded(
              child: Text(
                state.t('earningsLedger'),
                style: context.mfText.titleSmall?.copyWith(fontSize: 15, fontWeight: FontWeight.w800),
              ),
            ),
            if (earnings != null)
              Text(
                moneyFor(isBn, earnings.balance),
                style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w800, color: MerchantColors.primary),
              ),
          ],
        ),
        const SizedBox(height: 10),
        if (earnings == null)
          const MfLoadingBox(height: 120)
        else if (entries.isEmpty)
          MfSectionCard(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: MfEmptyState(
              icon: Icons.receipt_long_outlined,
              iconColor: MerchantColors.primary,
              title: state.t('earningsNoLedgerTitle'),
              message: state.t('earningsNoLedgerMsg'),
              compact: true,
            ),
          )
        else
          MfSectionCard(
            padding: const EdgeInsets.fromLTRB(14, 4, 14, 4),
            child: Column(
              children: [
                for (var i = 0; i < entries.length; i++) ...[
                  if (i > 0) Divider(height: 1, color: context.mfLine),
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Row(
                      children: [
                        Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(
                            color: (entries[i].isCredit ? MfColors.success : MfColors.parcel).withValues(
                              alpha: context.isDark ? 0.22 : 0.11,
                            ),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(
                            entries[i].isCredit ? Icons.south_west_rounded : Icons.north_east_rounded,
                            size: 18,
                            color: entries[i].isCredit ? MfColors.success : MfColors.parcel,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                entries[i].title.isNotEmpty ? entries[i].title : ledgerTypeText(state, entries[i].type),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: context.mfText.bodyMedium?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w600),
                              ),
                              const SizedBox(height: 1),
                              Text(
                                [
                                  dateTimeFor(isBn, entries[i].at, short: true),
                                  if (entries[i].note.isNotEmpty) entries[i].note,
                                ].join(' · '),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          '${entries[i].isCredit ? '+' : '−'}${moneyFor(isBn, entries[i].amount.abs())}',
                          style: context.mfText.titleSmall?.copyWith(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w800,
                            color: entries[i].isCredit ? MfColors.success : MfColors.red,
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
    );
  }
}

class _MiniStat extends StatelessWidget {
  const _MiniStat({required this.label, required this.value, required this.icon});

  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 9, 10, 9),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(MfRadii.m),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 14, color: const Color(0xD9FFFFFF)),
              const SizedBox(width: 5),
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontFamily: MfTheme.fontBody,
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: Color(0xD9FFFFFF),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: const TextStyle(
                fontFamily: MfTheme.fontDisplay,
                fontFamilyFallback: [MfTheme.fontBody],
                fontSize: 17,
                fontWeight: FontWeight.w800,
                color: Colors.white,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _PayoutRequestSheet extends StatefulWidget {
  const _PayoutRequestSheet({required this.summary});

  final MfPayoutSummary summary;

  @override
  State<_PayoutRequestSheet> createState() => _PayoutRequestSheetState();
}

class _PayoutRequestSheetState extends State<_PayoutRequestSheet> {
  final _amount = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  int? get _parsed => int.tryParse(_amount.text.trim());

  int _feeFor(int amount) {
    final p = widget.summary;
    return (p.payoutFeeBdt + (amount * p.payoutFeePct) / 100).round();
  }

  Future<void> _submit() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    final p = widget.summary;
    FocusScope.of(context).unfocus();
    final amount = _parsed;
    String? err;
    if (amount == null || amount < 1 || amount > 1000000) {
      err = state.t('errInvalidAmount');
    } else if (amount < p.minPayoutBdt) {
      err = state.t('errBelowMinWith', args: {'v': moneyFor(state.isBn, p.minPayoutBdt)});
    } else if (amount > p.available) {
      err = state.t('errInsufficientWith', args: {'v': moneyFor(state.isBn, p.available)});
    }
    if (err != null) {
      setState(() => _error = err);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ws.requestPayout(amount!);
      if (!mounted) return;
      showMfToast(context, state.t('earningsRequestSuccess'), tone: MfToastTone.success);
      Navigator.of(context).pop(true);
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      if (e.isAuthError) {
        Navigator.of(context).pop(false);
        return;
      }
      setState(() {
        _busy = false;
        _error = merchantErrorText(state, e);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = state.t('unknownError');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final p = widget.summary;
    final amount = _parsed;
    final valid = amount != null && amount > 0;
    final fee = valid ? _feeFor(amount) : 0;
    final net = valid ? amount - fee : 0;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 2, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MfSheetHeader(
            title: state.t('earningsRequestTitle'),
            subtitle: state.t('earningsAvailableValue', args: {'v': moneyFor(isBn, p.available)}),
            onClose: _busy ? null : () => Navigator.of(context).pop(),
          ),
          const SizedBox(height: 6),
          MfTextField(
            controller: _amount,
            label: state.t('earningsAmountHint'),
            hint: p.minPayoutBdt.toString(),
            prefixIcon: Icons.payments_outlined,
            keyboardType: TextInputType.number,
            maxLength: 7,
            autofocus: true,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (_) {
              if (_error != null) setState(() => _error = null);
              setState(() {});
            },
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ActionChip(
                label: Text(state.t('earningsAvailable')),
                onPressed: _busy
                    ? null
                    : () => setState(() {
                          _amount.text = p.available.toString();
                          _error = null;
                        }),
              ),
              if (p.minPayoutBdt > 0)
                ActionChip(
                  label: Text(state.t('earningsMin', args: {'v': moneyFor(isBn, p.minPayoutBdt)})),
                  onPressed: _busy
                      ? null
                      : () => setState(() {
                            _amount.text = p.minPayoutBdt.toString();
                            _error = null;
                          }),
                ),
            ],
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
            decoration: BoxDecoration(
              color: context.mfSurface2,
              borderRadius: BorderRadius.circular(MfRadii.m),
              border: Border.all(color: context.mfLine),
            ),
            child: Column(
              children: [
                MfInfoRow(label: state.t('earningsFee'), value: valid ? moneyFor(isBn, fee) : '—'),
                MfInfoRow(
                  label: state.t('earningsNet'),
                  value: valid ? moneyFor(isBn, net) : '—',
                  bold: true,
                  valueColor: MfColors.success,
                ),
              ],
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            MfErrorLine(message: _error!),
          ],
          const SizedBox(height: 14),
          MfButton(
            label: state.t('earningsRequestConfirm'),
            icon: Icons.send_rounded,
            loading: _busy,
            onPressed: _busy ? null : _submit,
          ),
        ],
      ),
    );
  }
}
