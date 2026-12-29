import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/state.dart';
import '../core/ui.dart';
import '../widgets/header.dart';
import '../core/theme.dart';

/// Trips tab: history of every trip this rider accepted (live, completed,
/// cancelled or given up), newest first, from `GET /v1/rider/trips`.
class TripsScreen extends StatefulWidget {
  const TripsScreen({super.key});

  @override
  State<TripsScreen> createState() => _TripsScreenState();
}

class _TripsScreenState extends State<TripsScreen> {
  bool _started = false;
  bool _loading = true;
  bool _refreshing = false;
  String? _error;
  List<MfRideBooking> _trips = const <MfRideBooking>[];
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
    } else if (_trips.isEmpty) {
      setState(() => _loading = true);
    }
    try {
      final list = await state.api.trips(token);
      if (!mounted) return;
      setState(() {
        _trips = list;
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
    if (state.hasSession && state.dataVersion != _seenVersion) {
      // A trip was completed or given up on the Home tab: refetch quietly.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _load(refresh: true);
      });
    }
    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('tripsTitle'),
            subtitle: state.t('tripsTotal', args: {'n': digitsFor(state.isBn, _trips.length)}),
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
          Expanded(child: _body(context, state)),
        ],
      ),
    );
  }

  Widget _body(BuildContext context, RiderState state) {
    if (_loading && _trips.isEmpty) {
      return const Center(child: CircularProgressIndicator(color: RiderColors.primary));
    }
    if (_error != null && _trips.isEmpty) {
      return SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          children: [
            MfEmptyState(
              icon: Icons.wifi_off_rounded,
              iconColor: RiderColors.primary,
              title: state.t('tripsTitle'),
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
    return RefreshIndicator(
      color: RiderColors.primary,
      onRefresh: () => _load(refresh: true),
      child: _trips.isEmpty
          ? ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(20),
              children: [
                const SizedBox(height: 40),
                MfEmptyState(
                  icon: Icons.receipt_long_rounded,
                  iconColor: RiderColors.primary,
                  title: state.t('tripsEmpty'),
                  message: state.t('tripsEmptyMsg'),
                ),
              ],
            )
          : ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(14, 14, 14, 24),
              itemCount: _trips.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (_, i) => _TripCard(booking: _trips[i], state: state),
            ),
    );
  }
}

class _TripCard extends StatelessWidget {
  const _TripCard({required this.booking, required this.state});

  final MfRideBooking booking;
  final RiderState state;

  @override
  Widget build(BuildContext context) {
    final b = booking;
    final isBn = state.isBn;
    final accent = kindAccent(b.kind, b.accentService);
    final (bg, fg) = statusColors(context, b, accent);
    return Container(
      padding: const EdgeInsets.all(12),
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
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: accent.withValues(alpha: context.isDark ? 0.26 : 0.1), shape: BoxShape.circle),
                child: Icon(serviceIcon(b.kind, b.service), color: accent, size: 19),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      bookingTitle(state, b),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      '${dateTimeFor(isBn, b.createdAt)} · ${digitsFor(isBn, b.id)}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(MfRadii.pill)),
                child: Text(
                  statusLabel(state, b),
                  style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, fontWeight: FontWeight.w700, color: fg),
                ),
              ),
            ],
          ),
          const SizedBox(height: 9),
          Text(
            '${displayPickup(state, b).name} → ${b.drop.name}',
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, height: 1.35),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Icon(Icons.payments_rounded, size: 15, color: MfColors.success),
              const SizedBox(width: 4),
              Text(
                '${state.t('fareLabel')} ${moneyFor(isBn, b.fare)}',
                style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700),
              ),
              if (b.isCompleted) ...[
                const SizedBox(width: 10),
                Text(
                  state.t('tripEarning', args: {'amount': moneyFor(isBn, b.riderEarning)}),
                  style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700, color: MfColors.success),
                ),
              ],
              const Spacer(),
              if (b.rating != null) ...[
                const Icon(Icons.star_rounded, size: 15, color: RiderColors.secondary),
                const SizedBox(width: 2),
                Text(
                  digitsFor(isBn, b.rating!.stars),
                  style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700),
                ),
              ] else if (b.isCompleted) ...[
                Text(
                  kmFor(isBn, b.km),
                  style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
