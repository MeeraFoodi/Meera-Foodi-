import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/state.dart';
import '../core/ui.dart';
import '../widgets/header.dart';
import '../core/theme.dart';

/// Earnings tab: ledger balance, today's totals and the full earning /
/// commission ledger from `GET /v1/rider/earnings`, plus commission & payout
/// rules. Cash fares stay with the rider; the ledger tracks net earnings.
class EarningsScreen extends StatefulWidget {
  const EarningsScreen({super.key});

  @override
  State<EarningsScreen> createState() => _EarningsScreenState();
}

class _EarningsScreenState extends State<EarningsScreen> {
  bool _started = false;
  bool _loading = true;
  bool _refreshing = false;
  String? _error;
  MfEarnings? _data;
  int _seenVersion = -1;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_started) {
      _started = true;
      WidgetsBinding.instance.addPostFrameCallback((_) => _load());
    }
  }

  Future<void> _load({bool refresh = false}) async {
    final state = AppScope.read(context);
    final token = state.token;
    if (token == null) return;
    if (refresh) {
      setState(() => _refreshing = true);
    } else if (_data == null) {
      setState(() => _loading = true);
    }
    try {
      final data = await state.api.earnings(token);
      if (!mounted) return;
      setState(() {
        _data = data;
        _loading = false;
        _refreshing = false;
        _error = null;
        _seenVersion = state.dataVersion;
      });
    } on RiderApiException catch (e) {
      if (!mounted) return;
      if (e.isAuthError) {
        await state.sessionExpired();
        return;
      }
      setState(() {
        _loading = false;
        _refreshing = false;
        _error = riderErrorText(state, e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    if (state.hasSession && state.dataVersion != _seenVersion && !_refreshing) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _load(refresh: true);
      });
    }
    final data = _data;
    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('earningsTitle'),
            subtitle: data == null
                ? state.t('balanceLabel')
                : '${state.t('balanceLabel')} ${moneyFor(state.isBn, data.balance)}',
            accent: RiderColors.primary,
            showBack: false,
            bottomPadding: 16,
            trailing: MfIconButton(
              icon: Icons.refresh_rounded,
              foreground: Colors.white,
              background: Colors.white.withValues(alpha: 0.16),
              tooltip: state.t('retry'),
              size: 42,
              onPressed: _refreshing ? null : () => _load(refresh: true),
            ),
          ),
          Expanded(child: _body(context, state, data)),
        ],
      ),
    );
  }

  Widget _body(BuildContext context, RiderState state, MfEarnings? data) {
    if (_loading && data == null) {
      return const Center(child: CircularProgressIndicator(color: RiderColors.primary));
    }
    if (_error != null && data == null) {
      return SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            MfEmptyState(
              icon: Icons.wifi_off_rounded,
              iconColor: RiderColors.primary,
              title: state.t('earningsTitle'),
              message: _error!,
            ),
            const SizedBox(height: 8),
            MfButton(
              label: state.t('retry'),
              icon: Icons.refresh_rounded,
              color: RiderColors.primary,
              expanded: false,
              onPressed: () => _load(),
            ),
          ],
        ),
      );
    }
    if (data == null) return const SizedBox.shrink();
    final isBn = state.isBn;
    final fees = data.fees;
    final note = isBn ? fees.noteBn : fees.noteEn;
    return RefreshIndicator(
      color: RiderColors.primary,
      onRefresh: () => _load(refresh: true),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
        children: [
          _BalanceCard(data: data, state: state),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: _StatTile(
                  icon: Icons.today_rounded,
                  color: RiderColors.primary,
                  label: state.t('todayEarning'),
                  value: moneyFor(isBn, data.todayEarning),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _StatTile(
                  icon: Icons.route_rounded,
                  color: RiderColors.primary,
                  label: state.t('todayTrips'),
                  value: digitsFor(isBn, data.todayTrips),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _StatTile(
                  icon: Icons.history_rounded,
                  color: RiderColors.secondary,
                  label: state.t('totalTrips'),
                  value: digitsFor(isBn, data.totalTrips),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: RiderColors.primary.withValues(alpha: context.isDark ? 0.16 : 0.07),
              borderRadius: BorderRadius.circular(MfRadii.m),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsets.only(top: 1),
                  child: Icon(Icons.info_outline_rounded, size: 16, color: RiderColors.primary),
                ),
                const SizedBox(width: 7),
                Expanded(
                  child: Text(
                    state.t('balanceNote'),
                    style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, height: 1.4, color: context.mfInkSoft),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          _SectionLabel(text: state.t('feesTitle'), icon: Icons.percent_rounded),
          const SizedBox(height: 8),
          _FeesCard(state: state, fees: fees, note: note),
          const SizedBox(height: 18),
          _SectionLabel(text: state.t('ledgerTitle'), icon: Icons.receipt_long_rounded),
          const SizedBox(height: 8),
          if (data.entries.isEmpty)
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: context.mfSurface,
                borderRadius: BorderRadius.circular(MfRadii.l),
                border: Border.all(color: context.mfLine, width: 1.1),
              ),
              child: MfEmptyState(
                icon: Icons.account_balance_wallet_outlined,
                iconColor: RiderColors.primary,
                title: state.t('ledgerEmpty'),
                message: state.t('ledgerEmptyMsg'),
                compact: true,
              ),
            )
          else
            Container(
              decoration: BoxDecoration(
                color: context.mfSurface,
                borderRadius: BorderRadius.circular(MfRadii.l),
                border: Border.all(color: context.mfLine, width: 1.1),
              ),
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  for (var i = 0; i < data.entries.length; i++) ...[
                    if (i > 0) Divider(height: 1, color: context.mfLine),
                    _LedgerRow(entry: data.entries[i], state: state),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _BalanceCard extends StatelessWidget {
  const _BalanceCard({required this.data, required this.state});

  final MfEarnings data;
  final RiderState state;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [RiderColors.primary, RiderColors.primaryDark],
        ),
        borderRadius: BorderRadius.circular(MfRadii.xl),
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          Positioned(
            right: -36,
            top: -46,
            child: Container(
              width: 140,
              height: 140,
              decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.08)),
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(Icons.account_balance_wallet_rounded, size: 18, color: Colors.white70),
                  const SizedBox(width: 6),
                  Text(
                    state.t('balanceLabel'),
                    style: const TextStyle(
                      fontFamily: MfTheme.fontBody,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: Colors.white70,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                moneyFor(state.isBn, data.balance),
                style: const TextStyle(
                  fontFamily: MfTheme.fontDisplay,
                  fontFamilyFallback: [MfTheme.fontBody],
                  fontSize: 32,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                  height: 1.15,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                '${state.t('todayEarning')}: ${moneyFor(state.isBn, data.todayEarning)} · '
                '${state.t('todayTrips')}: ${digitsFor(state.isBn, data.todayTrips)}',
                style: const TextStyle(
                  fontFamily: MfTheme.fontBody,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: Color(0xE6FFFFFF),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({required this.icon, required this.color, required this.label, required this.value});

  final IconData icon;
  final Color color;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 10, 10, 10),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(color: color.withValues(alpha: context.isDark ? 0.24 : 0.1), shape: BoxShape.circle),
            child: Icon(icon, size: 16, color: color),
          ),
          const SizedBox(height: 8),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: context.mfText.titleMedium?.copyWith(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 1),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
          ),
        ],
      ),
    );
  }
}

class _FeesCard extends StatelessWidget {
  const _FeesCard({required this.state, required this.fees, required this.note});

  final RiderState state;
  final MfRiderFees fees;
  final String note;

  String _pct(double v) => '${digitsFor(state.isBn, v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(1))}%';

  @override
  Widget build(BuildContext context) {
    final isBn = state.isBn;
    final rows = <(IconData, String, String)>[
      (Icons.two_wheeler_rounded, state.t('rideCommission'), _pct(fees.rideCommissionPct)),
      (Icons.inventory_2_rounded, state.t('parcelCommission'), _pct(fees.parcelCommissionPct)),
      (Icons.event_repeat_rounded, state.t('payoutSchedule'), fees.schedule(isBn)),
      (Icons.savings_rounded, state.t('minPayout'), moneyFor(isBn, fees.minPayoutBdt)),
      (Icons.receipt_rounded, state.t('payoutFee'), moneyFor(isBn, fees.payoutFeeBdt)),
    ];
    return Container(
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < rows.length; i++) ...[
            if (i > 0) Divider(height: 1, color: context.mfLine),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(
                children: [
                  Icon(rows[i].$1, size: 17, color: RiderColors.primary),
                  const SizedBox(width: 9),
                  Expanded(
                    child: Text(
                      rows[i].$2,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, fontWeight: FontWeight.w500),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      rows[i].$3,
                      textAlign: TextAlign.end,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
            ),
          ],
          if (note.isNotEmpty) ...[
            Divider(height: 1, color: context.mfLine),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 9, 12, 10),
              child: Text(
                note,
                style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, height: 1.4, color: context.mfMuted),
              ),
            ),
          ],
          Divider(height: 1, color: context.mfLine),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 9, 12, 10),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsets.only(top: 1),
                  child: Icon(Icons.schedule_rounded, size: 15, color: MfColors.muted),
                ),
                const SizedBox(width: 7),
                Expanded(
                  child: Text(
                    state.t('payoutNotAvailable'),
                    style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, height: 1.4, color: context.mfMuted),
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

class _LedgerRow extends StatelessWidget {
  const _LedgerRow({required this.entry, required this.state});

  final MfLedgerEntry entry;
  final RiderState state;

  @override
  Widget build(BuildContext context) {
    final isBn = state.isBn;
    final credit = entry.isCredit;
    final color = credit ? MfColors.success : MfColors.danger;
    final title = entry.title.isNotEmpty
        ? entry.title
        : state.t(entry.type == 'commission' ? 'ledgerCommission' : 'ledgerEarning');
    final amount = '${credit ? '+' : '−'}${moneyFor(isBn, entry.amount.abs())}';
    final meta = [
      if (entry.ref.isNotEmpty) digitsFor(isBn, entry.ref),
      if (entry.at > 0) dateTimeFor(isBn, entry.at),
    ].join(' · ');
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(color: color.withValues(alpha: context.isDark ? 0.22 : 0.1), shape: BoxShape.circle),
            child: Icon(credit ? Icons.south_west_rounded : Icons.north_east_rounded, size: 17, color: color),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.titleSmall?.copyWith(fontSize: 13, fontWeight: FontWeight.w700),
                ),
                if (meta.isNotEmpty)
                  Text(
                    meta,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
                  ),
                if (entry.note.isNotEmpty)
                  Text(
                    entry.note,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 11, color: context.mfInkSoft, height: 1.3),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(
            amount,
            style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w800, color: color),
          ),
        ],
      ),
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
