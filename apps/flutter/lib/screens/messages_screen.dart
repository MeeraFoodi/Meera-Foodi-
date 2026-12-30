import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/engagement.dart';
import '../core/nav.dart';
import '../core/ui.dart';
import '../core/updater.dart';
import '../widgets/page_header.dart';
import '../widgets/route_parts.dart';
import 'booking_track_screen.dart';
import 'custom_order_track_screen.dart';
import 'order_track_screen.dart';
import 'support_screen.dart';

/// Messages / notifications: the welcome note plus this device's server
/// inbox (`/v1/notifications/list`), refreshed on open and when pulled down.
class MessagesScreen extends StatefulWidget {
  const MessagesScreen({super.key, this.title});

  final String? title;

  @override
  State<MessagesScreen> createState() => _MessagesScreenState();
}

class _MessagesScreenState extends State<MessagesScreen> {
  List<MfAppNotification> _items = const [];
  Set<String> _unread = const {};
  bool _loading = true;
  String? _error;
  bool _started = false;
  bool _refreshing = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _load(initial: true);
  }

  Future<void> _load({bool initial = false}) async {
    final state = AppScope.read(context);
    if (!initial) setState(() => _refreshing = true);
    try {
      final items = await state.api.listNotifications(state.notifyKey);
      if (!mounted) return;
      final read = state.readNotificationIds;
      final unread = items.where((n) => !read.contains(n.id)).map((n) => n.id).toSet();
      setState(() {
        _items = items;
        _unread = unread;
        _loading = false;
        _refreshing = false;
        _error = null;
      });
      if (unread.isNotEmpty) await state.markNotificationsRead(unread);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _refreshing = false;
        if (initial && _items.isEmpty) {
          _error = e.code == 'network' ? state.t('networkError') : state.t('messagesError');
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _refreshing = false;
        if (initial && _items.isEmpty) _error = state.t('messagesError');
      });
    }
  }

  void _open(AppState state, MfAppNotification n) {
    if (n.ref.startsWith('CO-')) {
      pushScreen<void>(context, CustomOrderTrackScreen(orderId: n.ref));
    } else if (n.ref.startsWith('OD-')) {
      pushScreen<void>(context, OrderTrackScreen(orderId: n.ref));
    } else if (n.ref.startsWith('RD-')) {
      pushScreen<void>(context, BookingTrackScreen(bookingId: n.ref, kind: 'ride'));
    } else if (n.ref.startsWith('PL-')) {
      pushScreen<void>(context, BookingTrackScreen(bookingId: n.ref, kind: 'parcel'));
    } else if (n.ref.startsWith('ST-')) {
      pushScreen<void>(context, SupportTicketThreadScreen(ticketId: n.ref));
    }
  }

  String _stamp(bool isBn, int ms) {
    if (ms <= 0) return '';
    final d = DateTime.fromMillisecondsSinceEpoch(ms);
    String two(int v) => v < 10 ? '0$v' : '$v';
    return digitsFor(isBn, '${d.day}/${d.month}/${d.year} ${two(d.hour)}:${two(d.minute)}');
  }

  IconData _iconFor(String kind) => switch (kind) {
        'order' => Icons.receipt_long_rounded,
        'ride' => Icons.two_wheeler_rounded,
        'parcel' => Icons.inventory_2_rounded,
        'support' => Icons.support_agent_rounded,
        _ => Icons.notifications_none_rounded,
      };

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
            MfBandHeader(
              title: widget.title ?? state.t('messagesTitle'),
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
                    onAction: () => pushScreen<void>(context, const SupportScreen()),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          state.t('messagesTitle'),
                          style: context.mfText.titleLarge?.copyWith(fontSize: 17, fontWeight: FontWeight.w800),
                        ),
                      ),
                      TextButton.icon(
                        onPressed: _refreshing ? null : () => _load(),
                        icon: _refreshing
                            ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                            : const Icon(Icons.refresh_rounded, size: 18),
                        label: Text(state.t('messagesRefresh')),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  if (_loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 24),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (_error != null && _items.isEmpty)
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: context.mfSurface,
                        borderRadius: BorderRadius.circular(MfRadii.l),
                        border: Border.all(color: context.mfLine, width: 1.1),
                      ),
                      child: Column(
                        children: [
                          Text(_error!, textAlign: TextAlign.center, style: context.mfText.bodyMedium),
                          const SizedBox(height: 10),
                          MfButton(
                            label: state.t('retry'),
                            size: MfButtonSize.sm,
                            variant: MfButtonVariant.soft,
                            onPressed: () {
                              setState(() {
                                _loading = true;
                                _error = null;
                              });
                              _load(initial: true);
                            },
                          ),
                        ],
                      ),
                    )
                  else if (_items.isEmpty)
                    MfEmptyState(
                      icon: Icons.notifications_none_rounded,
                      title: state.t('messagesEmptyTitle'),
                      message: state.t('messagesEmptyMsg'),
                      compact: true,
                    )
                  else
                    for (final n in _items)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Material(
                          color: context.mfSurface,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(MfRadii.l),
                            side: BorderSide(color: context.mfLine, width: 1.1),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: InkWell(
                            onTap: n.ref.isEmpty ? null : () => _open(state, n),
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Container(
                                    width: 40,
                                    height: 40,
                                    decoration: BoxDecoration(
                                      color: MfColors.ride.withValues(alpha: context.isDark ? 0.24 : 0.10),
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Icon(_iconFor(n.kind), size: 20, color: MfColors.ride),
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Expanded(
                                              child: Text(
                                                n.titleOf(isBn),
                                                style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                                              ),
                                            ),
                                            if (_unread.contains(n.id))
                                              MfPill(label: state.t('messagesUnread'), tone: MfTone.brand),
                                          ],
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          n.bodyOf(isBn),
                                          style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.45, color: context.mfInkSoft),
                                        ),
                                        if (n.ref.isNotEmpty || n.at > 0) ...[
                                          const SizedBox(height: 5),
                                          Text(
                                            [
                                              if (n.ref.isNotEmpty) n.ref,
                                              if (n.at > 0) _stamp(isBn, n.at),
                                            ].join(' · '),
                                            style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                  if (n.ref.isNotEmpty)
                                    Padding(
                                      padding: const EdgeInsets.only(left: 4, top: 2),
                                      child: Icon(Icons.chevron_right_rounded, size: 20, color: context.mfMuted),
                                    ),
                                ],
                              ),
                            ),
                          ),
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
