import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/engagement.dart';
import '../core/nav.dart';
import '../core/ui.dart';
import '../widgets/booking_parts.dart' show mfNormalizeBdPhone;
import '../widgets/page_header.dart';

/// Help & support: contact channels, a real in-app support ticket form
/// (`/v1/support/tickets`), this device's open tickets and common questions.
class SupportScreen extends StatefulWidget {
  const SupportScreen({super.key});

  static const String supportEmail = 'support@meerafoodi.xyz';
  static const String supportPhone = '+8801700000000';

  @override
  State<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends State<SupportScreen> {
  final TextEditingController _name = TextEditingController();
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _subject = TextEditingController();
  final TextEditingController _message = TextEditingController();
  final TextEditingController _orderId = TextEditingController();

  final List<MfSupportTicket> _tickets = [];
  bool _prefilled = false;
  bool _sending = false;
  bool _loadingTickets = true;
  String? _error;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final state = AppScope.read(context);
    if (!_prefilled) {
      _prefilled = true;
      final session = state.session;
      if (session != null && !session.guest) {
        _name.text = session.name.trim();
        final contact = session.contact.trim();
        if (mfNormalizeBdPhone(contact) != null) _phone.text = contact;
      }
    }
    _loadTickets(state, silent: true);
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _subject.dispose();
    _message.dispose();
    _orderId.dispose();
    super.dispose();
  }

  Future<void> _open(BuildContext context, Uri uri) async {
    final ok = await launchUrl(uri);
    if (!ok && context.mounted) {
      showMfToast(context, AppScope.read(context).t('openFailed'), tone: MfToastTone.error);
    }
  }

  Future<void> _loadTickets(AppState state, {bool silent = false}) async {
    final ids = state.supportTicketIds;
    if (ids.isEmpty) {
      if (mounted) setState(() => _loadingTickets = false);
      return;
    }
    if (!silent && mounted) setState(() => _loadingTickets = true);
    final loaded = <MfSupportTicket>[];
    for (final id in ids) {
      try {
        loaded.add(await state.api.getSupportTicket(id));
      } catch (_) {
        // Ticket may have expired; keep going for the rest.
      }
    }
    if (!mounted) return;
    setState(() {
      _tickets
        ..clear()
        ..addAll(loaded);
      _loadingTickets = false;
    });
  }

  Future<void> _send(AppState state) async {
    if (_sending) return;
    final name = _name.text.trim();
    final phone = mfNormalizeBdPhone(_phone.text.trim());
    final subject = _subject.text.trim();
    final message = _message.text.trim();
    if (name.length < 2) {
      setState(() => _error = state.t('bookingNameRequired'));
      return;
    }
    if (phone == null) {
      setState(() => _error = state.t('invalidPhone'));
      return;
    }
    if (subject.length < 2) {
      setState(() => _error = state.t('supportSubjectLabel'));
      return;
    }
    if (message.length < 5) {
      setState(() => _error = state.t('supportMessageLabel'));
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final ticket = await state.api.createSupportTicket(
        name: name,
        phone: phone,
        subject: subject,
        message: message,
        orderId: _orderId.text.trim(),
        notifyKey: state.notifyKey,
      );
      await state.rememberSupportTicket(ticket.id);
      if (!mounted) return;
      _subject.clear();
      _message.clear();
      _orderId.clear();
      setState(() {
        _sending = false;
        _tickets.removeWhere((t) => t.id == ticket.id);
        _tickets.insert(0, ticket);
      });
      showMfToast(context, state.t('supportSent'), tone: MfToastTone.success);
      await pushScreen<void>(context, SupportTicketThreadScreen(ticketId: ticket.id));
      if (!mounted) return;
      await _loadTickets(AppScope.read(context));
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _error = switch (e.code) {
          'network' => state.t('networkError'),
          'rate_limited' || 'too_many_attempts' => state.t('rateLimited'),
          'invalid_phone' => state.t('invalidPhone'),
          'invalid_name' => state.t('bookingNameRequired'),
          _ => state.t('orderFailed'),
        };
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _error = state.t('orderFailed');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final faqs = [
      (state.t('faq1Q'), state.t('faq1A')),
      (state.t('faq2Q'), state.t('faq2A')),
      (state.t('faq3Q'), state.t('faq3A')),
      (state.t('faq4Q'), state.t('faq4A')),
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
                    value: SupportScreen.supportEmail,
                    color: MfColors.brand,
                    onTap: () => _open(context, Uri(scheme: 'mailto', path: SupportScreen.supportEmail)),
                  ),
                  const SizedBox(height: 10),
                  _ContactTile(
                    icon: Icons.call_outlined,
                    label: state.t('supportPhone'),
                    value: isBn ? '০১৭০০-০০০০০০' : '+880 1700-000000',
                    hint: state.t('supportHours'),
                    color: MfColors.grocery,
                    onTap: () => _open(context, Uri(scheme: 'tel', path: SupportScreen.supportPhone)),
                  ),
                  const SizedBox(height: 18),
                  Text(state.t('supportMyTickets'), style: context.mfText.headlineSmall?.copyWith(fontSize: 17.5)),
                  const SizedBox(height: 8),
                  if (_loadingTickets && _tickets.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 12),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (_tickets.isEmpty)
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: context.mfSurface,
                        borderRadius: BorderRadius.circular(MfRadii.l),
                        border: Border.all(color: context.mfLine, width: 1.1),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.confirmation_number_outlined, size: 20, color: context.mfMuted),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              state.t('supportNoTickets'),
                              style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, fontSize: 13.5),
                            ),
                          ),
                        ],
                      ),
                    )
                  else
                    for (final t in _tickets)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Material(
                          color: context.mfSurface,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(MfRadii.l),
                            side: BorderSide(color: context.mfLine, width: 1.1),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: InkWell(
                            onTap: () async {
                              await pushScreen<void>(context, SupportTicketThreadScreen(ticketId: t.id));
                              if (!context.mounted) return;
                              await _loadTickets(AppScope.read(context));
                            },
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          t.subject,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          t.id,
                                          style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted),
                                        ),
                                      ],
                                    ),
                                  ),
                                  MfPill(
                                    label: t.isResolved ? state.t('supportStatusResolved') : state.t('supportStatusOpen'),
                                    tone: t.isResolved ? MfTone.green : MfTone.brand,
                                  ),
                                  const SizedBox(width: 4),
                                  Icon(Icons.chevron_right_rounded, size: 20, color: context.mfMuted),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: context.mfSurface,
                      borderRadius: BorderRadius.circular(MfRadii.l),
                      border: Border.all(color: context.mfLine, width: 1.1),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          state.t('supportTicketTitle'),
                          style: context.mfText.titleMedium?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          state.t('supportTicketSub'),
                          style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, height: 1.45),
                        ),
                        const SizedBox(height: 12),
                        MfTextField(
                          controller: _name,
                          label: state.t('bookingNameLabel'),
                          hint: state.t('bookingNameHint'),
                          prefixIcon: Icons.person_rounded,
                          textCapitalization: TextCapitalization.words,
                          maxLength: 60,
                          textInputAction: TextInputAction.next,
                          onChanged: (_) {
                            if (_error != null) setState(() => _error = null);
                          },
                        ),
                        const SizedBox(height: 8),
                        MfTextField(
                          controller: _phone,
                          label: state.t('bookingPhoneLabel'),
                          hint: state.t('bookingPhoneHint'),
                          prefixIcon: Icons.phone_iphone_rounded,
                          keyboardType: TextInputType.phone,
                          maxLength: 16,
                          inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+\s\-]'))],
                          textInputAction: TextInputAction.next,
                          onChanged: (_) {
                            if (_error != null) setState(() => _error = null);
                          },
                        ),
                        const SizedBox(height: 8),
                        MfTextField(
                          controller: _subject,
                          label: state.t('supportSubjectLabel'),
                          hint: state.t('supportSubjectHint'),
                          prefixIcon: Icons.title_rounded,
                          maxLines: 1,
                          maxLength: 80,
                          textInputAction: TextInputAction.next,
                          onChanged: (_) {
                            if (_error != null) setState(() => _error = null);
                          },
                        ),
                        const SizedBox(height: 8),
                        MfTextField(
                          controller: _message,
                          label: state.t('supportMessageLabel'),
                          hint: state.t('supportMessageHint'),
                          prefixIcon: Icons.chat_bubble_outline_rounded,
                          maxLines: 4,
                          maxLength: 1000,
                          textInputAction: TextInputAction.newline,
                          onChanged: (_) {
                            if (_error != null) setState(() => _error = null);
                          },
                        ),
                        const SizedBox(height: 8),
                        MfTextField(
                          controller: _orderId,
                          label: state.t('supportOrderIdLabel'),
                          hint: state.t('supportOrderIdHint'),
                          prefixIcon: Icons.receipt_long_outlined,
                          maxLines: 1,
                          maxLength: 16,
                          textCapitalization: TextCapitalization.characters,
                          textInputAction: TextInputAction.done,
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 8),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                            decoration: BoxDecoration(
                              color: MfColors.danger.withValues(alpha: context.isDark ? 0.18 : 0.09),
                              borderRadius: BorderRadius.circular(MfRadii.m),
                            ),
                            child: Row(
                              children: [
                                const Icon(Icons.error_outline_rounded, size: 18, color: MfColors.danger),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    _error!,
                                    style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: MfColors.danger, fontWeight: FontWeight.w600),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                        const SizedBox(height: 12),
                        MfButton(
                          label: state.t('supportSend'),
                          icon: Icons.send_rounded,
                          color: MfColors.parcel,
                          loading: _sending,
                          onPressed: _sending ? null : () => _send(state),
                        ),
                      ],
                    ),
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

/// One support ticket conversation: status, history and a reply box.
class SupportTicketThreadScreen extends StatefulWidget {
  const SupportTicketThreadScreen({super.key, required this.ticketId});

  final String ticketId;

  @override
  State<SupportTicketThreadScreen> createState() => _SupportTicketThreadScreenState();
}

class _SupportTicketThreadScreenState extends State<SupportTicketThreadScreen> {
  final TextEditingController _reply = TextEditingController();
  MfSupportTicket? _ticket;
  bool _loading = true;
  bool _sending = false;
  String? _error;
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _load();
  }

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final state = AppScope.read(context);
    try {
      final t = await state.api.getSupportTicket(widget.ticketId);
      if (!mounted) return;
      setState(() {
        _ticket = t;
        _loading = false;
        _error = null;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.code == 'network' ? state.t('networkError') : state.t('supportLoadFailed');
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = state.t('supportLoadFailed');
      });
    }
  }

  Future<void> _send() async {
    final state = AppScope.read(context);
    final text = _reply.text.trim();
    if (_sending || text.length < 2) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final t = await state.api.replySupportTicket(widget.ticketId, text);
      if (!mounted) return;
      _reply.clear();
      setState(() {
        _ticket = t;
        _sending = false;
      });
      showMfToast(context, state.t('supportReplySent'), tone: MfToastTone.success);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _error = switch (e.code) {
          'network' => state.t('networkError'),
          'rate_limited' || 'too_many_attempts' => state.t('rateLimited'),
          'ticket_resolved' => state.t('supportStatusResolved'),
          _ => state.t('orderFailed'),
        };
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _error = state.t('orderFailed');
      });
    }
  }

  String _stamp(bool isBn, int ms) {
    if (ms <= 0) return '';
    final d = DateTime.fromMillisecondsSinceEpoch(ms);
    String two(int v) => v < 10 ? '0$v' : '$v';
    return digitsFor(isBn, '${d.day}/${d.month}/${d.year} ${two(d.hour)}:${two(d.minute)}');
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final t = _ticket;
    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('supportThreadTitle'),
            subtitle: widget.ticketId,
            accent: MfColors.parcel,
            showBack: true,
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : t == null
                    ? MfEmptyState(
                        icon: Icons.confirmation_number_outlined,
                        title: state.t('supportLoadFailed'),
                        message: _error ?? '',
                      )
                    : SingleChildScrollView(
                        padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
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
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          t.subject,
                                          style: context.mfText.titleMedium?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w800),
                                        ),
                                      ),
                                      MfPill(
                                        label: t.isResolved ? state.t('supportStatusResolved') : state.t('supportStatusOpen'),
                                        tone: t.isResolved ? MfTone.green : MfTone.brand,
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    [
                                      '${state.t('supportTicketId')}: ${t.id}',
                                      if (t.orderId.isNotEmpty) t.orderId,
                                    ].join(' · '),
                                    style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 14),
                            for (final m in t.history)
                              Align(
                                alignment: m.fromCustomer ? Alignment.centerRight : Alignment.centerLeft,
                                child: Container(
                                  margin: const EdgeInsets.only(bottom: 8),
                                  constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.82),
                                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                                  decoration: BoxDecoration(
                                    color: m.fromCustomer
                                        ? MfColors.parcel.withValues(alpha: context.isDark ? 0.28 : 0.12)
                                        : context.mfSurface,
                                    borderRadius: BorderRadius.circular(MfRadii.m),
                                    border: Border.all(color: context.mfLine, width: 1),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        m.fromCustomer ? state.t('supportYou') : state.t('supportTeam'),
                                        style: context.mfText.labelSmall?.copyWith(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w700,
                                          color: m.fromCustomer ? MfColors.parcel : context.mfMuted,
                                        ),
                                      ),
                                      const SizedBox(height: 3),
                                      Text(
                                        m.message,
                                        style: context.mfText.bodySmall?.copyWith(fontSize: 13, height: 1.45),
                                      ),
                                      if (m.at > 0) ...[
                                        const SizedBox(height: 3),
                                        Text(
                                          _stamp(isBn, m.at),
                                          style: context.mfText.labelSmall?.copyWith(fontSize: 9.5, color: context.mfMuted),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ),
                            if (!t.isResolved) ...[
                              const SizedBox(height: 6),
                              MfTextField(
                                controller: _reply,
                                label: state.t('supportReplyHint'),
                                hint: state.t('supportReplyHint'),
                                prefixIcon: Icons.chat_bubble_outline_rounded,
                                maxLines: 3,
                                maxLength: 1000,
                                onChanged: (_) {
                                  if (_error != null) setState(() => _error = null);
                                },
                              ),
                              if (_error != null) ...[
                                const SizedBox(height: 6),
                                Text(
                                  _error!,
                                  style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: MfColors.danger, fontWeight: FontWeight.w600),
                                ),
                              ],
                              const SizedBox(height: 10),
                              MfButton(
                                label: state.t('supportReplySend'),
                                icon: Icons.send_rounded,
                                color: MfColors.parcel,
                                loading: _sending,
                                onPressed: _sending ? null : _send,
                              ),
                            ],
                          ],
                        ),
                      ),
          ),
        ],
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
                child: Icon(icon, size: 21, color: color),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 11, color: context.mfMuted, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      value,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    if (hint != null) ...[
                      const SizedBox(height: 2),
                      Text(
                        hint!,
                        style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                      ),
                    ],
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, size: 20, color: context.mfMuted),
            ],
          ),
        ),
      ),
    );
  }
}
