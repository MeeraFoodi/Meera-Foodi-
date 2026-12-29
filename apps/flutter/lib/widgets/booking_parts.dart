import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_state.dart';
import '../core/booking.dart';
import '../core/ui.dart';
import '../screens/booking_track_screen.dart';

/// Normalises a Bangladeshi mobile number to `+8801XXXXXXXXX`; null when it
/// is not a valid BD mobile number.
String? mfNormalizeBdPhone(String raw) {
  var d = raw.replaceAll(RegExp(r'[^\d+]'), '');
  if (d.startsWith('+880')) {
    d = d.substring(4);
  } else if (d.startsWith('880')) {
    d = d.substring(3);
  }
  if (d.startsWith('0')) d = d.substring(1);
  if (!RegExp(r'^1[3-9]\d{8}$').hasMatch(d)) return null;
  return '+880$d';
}

/// Localised status headline for a booking.
String mfBookingStatusText(AppState state, MfBooking b) {
  switch (b.status) {
    case 'searching':
      return state.t(b.isParcel ? 'statusSearchingParcel' : 'statusSearching');
    case 'accepted':
      return state.t('statusAccepted');
    case 'arrived':
      return state.t('statusArrived');
    case 'in_progress':
      return state.t(b.isParcel ? 'statusInProgressParcel' : 'statusInProgress');
    case 'completed':
      return state.t('statusCompleted');
    case 'cancelled':
      return state.t('statusCancelled');
    case 'expired':
      return state.t('statusExpired');
    default:
      return b.status;
  }
}

/// Collects the customer's name, phone and note before a booking is created.
/// Returns null when the sheet is dismissed.
Future<MfBookingContact?> showMfBookingConfirmSheet(
  BuildContext context, {
  required String kind,
  required String serviceLabel,
  required String pickupText,
  required String dropText,
  required String fareText,
  required String metaText,
  required Color accent,
}) {
  return showMfSheet<MfBookingContact>(
    context: context,
    builder: (_) => _BookingConfirmSheet(
      kind: kind,
      serviceLabel: serviceLabel,
      pickupText: pickupText,
      dropText: dropText,
      fareText: fareText,
      metaText: metaText,
      accent: accent,
    ),
  );
}

class _BookingConfirmSheet extends StatefulWidget {
  const _BookingConfirmSheet({
    required this.kind,
    required this.serviceLabel,
    required this.pickupText,
    required this.dropText,
    required this.fareText,
    required this.metaText,
    required this.accent,
  });

  final String kind;
  final String serviceLabel;
  final String pickupText;
  final String dropText;
  final String fareText;
  final String metaText;
  final Color accent;

  @override
  State<_BookingConfirmSheet> createState() => _BookingConfirmSheetState();
}

class _BookingConfirmSheetState extends State<_BookingConfirmSheet> {
  final TextEditingController _name = TextEditingController();
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _note = TextEditingController();
  String? _error;
  bool _prefilled = false;

  bool get _isParcel => widget.kind == 'parcel';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_prefilled) return;
    _prefilled = true;
    final session = AppScope.read(context).session;
    if (session != null) {
      if (!session.guest) _name.text = session.name.trim();
      final contact = session.contact.trim();
      if (mfNormalizeBdPhone(contact) != null) _phone.text = contact;
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _note.dispose();
    super.dispose();
  }

  void _submit() {
    final state = AppScope.read(context);
    final name = _name.text.trim();
    final phoneRaw = _phone.text.trim();
    final note = _note.text.trim();
    if (name.length < 2) {
      setState(() => _error = state.t('bookingNameRequired'));
      return;
    }
    final phone = mfNormalizeBdPhone(phoneRaw);
    if (phone == null) {
      setState(() => _error = state.t('invalidPhone'));
      return;
    }
    if (_isParcel && note.length < 2) {
      setState(() => _error = state.t('bookingNoteRequired'));
      return;
    }
    setState(() => _error = null);
    Navigator.of(context).pop(MfBookingContact(name: name, phone: phone, note: note));
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final accent = widget.accent;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MfSheetHeader(
                title: state.t('bookingConfirmTitle'),
                subtitle: widget.serviceLabel,
                onClose: () => Navigator.of(context).pop(),
              ),
              const SizedBox(height: 4),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: context.isDark ? 0.16 : 0.07),
                  borderRadius: BorderRadius.circular(MfRadii.l),
                  border: Border.all(color: accent.withValues(alpha: 0.35)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Icon(bookingServiceIcon(widget.kind, ''), size: 20, color: accent),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            widget.serviceLabel,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleMedium?.copyWith(fontSize: 15, fontWeight: FontWeight.w700),
                          ),
                        ),
                        Text(
                          widget.fareText,
                          style: context.mfText.titleLarge?.copyWith(fontWeight: FontWeight.w800, color: accent),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    _PointLine(icon: Icons.my_location_rounded, color: accent, label: state.t('pickupLabel'), text: widget.pickupText),
                    const SizedBox(height: 6),
                    _PointLine(icon: Icons.location_on_rounded, color: MfColors.danger, label: state.t('dropLabel'), text: widget.dropText),
                    const SizedBox(height: 6),
                    Text(
                      widget.metaText,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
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
              const SizedBox(height: 12),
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
              const SizedBox(height: 12),
              MfTextField(
                controller: _note,
                label: state.t(_isParcel ? 'parcelNoteLabel' : 'bookingNoteLabel'),
                hint: state.t(_isParcel ? 'parcelNoteHint' : 'bookingNoteHint'),
                prefixIcon: Icons.sticky_note_2_rounded,
                maxLines: _isParcel ? 2 : 1,
                maxLength: 240,
                textInputAction: TextInputAction.done,
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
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
              const SizedBox(height: 10),
              Row(
                children: [
                  Icon(Icons.payments_rounded, size: 16, color: context.mfMuted),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      state.t('bookingCashNote'),
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              MfButton(
                label: state.t('bookingConfirm'),
                icon: Icons.check_circle_rounded,
                color: accent,
                onPressed: _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PointLine extends StatelessWidget {
  const _PointLine({required this.icon, required this.color, required this.label, required this.text});

  final IconData icon;
  final Color color;
  final String label;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Icon(icon, size: 16, color: color),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: RichText(
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            text: TextSpan(
              style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.35, color: context.mfInkSoft),
              children: [
                TextSpan(text: '$label: ', style: const TextStyle(fontWeight: FontWeight.w700)),
                TextSpan(text: text),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// Card shown at the top of the Ride / Parcel screen while a booking for this
/// device is still searching or on the road.
class MfActiveBookingCard extends StatelessWidget {
  const MfActiveBookingCard({
    super.key,
    required this.booking,
    required this.fallbackKind,
    required this.accent,
    required this.onOpen,
  });

  final MfBooking? booking;

  /// `ride` or `parcel` — used until the server view is loaded.
  final String fallbackKind;
  final Color accent;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final b = booking;
    final kind = b?.kind ?? fallbackKind;
    final title = b == null ? state.t('activeBooking') : mfBookingStatusText(state, b);
    final subtitle = b == null
        ? state.t('activeBookingOpen')
        : '${bookingServiceLabel(state, b.service)} · ${moneyFor(state.isBn, b.fare)}';
    return Material(
      color: accent.withValues(alpha: context.isDark ? 0.18 : 0.08),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: accent.withValues(alpha: 0.45), width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(color: accent, shape: BoxShape.circle),
                child: Icon(
                  bookingServiceIcon(kind, b?.service ?? ''),
                  color: Colors.white,
                  size: 21,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      state.t('activeBooking'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: accent, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    if (b != null) ...[
                      const SizedBox(height: 1),
                      Text(
                        subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(MfRadii.pill)),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      state.t('activeBookingOpen'),
                      style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(width: 2),
                    const Icon(Icons.chevron_right_rounded, color: Colors.white, size: 16),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Device-local ride / parcel history sheet. Tapping an entry opens live
/// tracking (active bookings still poll the Worker; finished ones show the
/// last saved view and let the customer rate a completed trip).
Future<void> showMfBookingHistorySheet(BuildContext context, {required String kind, required Color accent}) {
  return showMfSheet<void>(
    context: context,
    builder: (_) => _BookingHistorySheet(kind: kind, accent: accent),
  );
}

class _BookingHistorySheet extends StatelessWidget {
  const _BookingHistorySheet({required this.kind, required this.accent});

  final String kind;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isRide = kind == 'ride';
    final items = state.historyOf(kind);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MfSheetHeader(title: state.t(isRide ? 'rideHistory' : 'parcelHistory'), onClose: () => Navigator.of(context).pop()),
          const SizedBox(height: 4),
          if (items.isEmpty)
            MfEmptyState(
              icon: isRide ? Icons.two_wheeler_rounded : Icons.inventory_2_rounded,
              iconColor: accent,
              title: state.t(isRide ? 'noRides' : 'noParcels'),
              message: state.t(isRide ? 'noRidesMsg' : 'noParcelsMsg'),
              compact: true,
            )
          else
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 430),
              child: ListView.separated(
                shrinkWrap: true,
                itemCount: items.length,
                separatorBuilder: (_, __) => const SizedBox(height: 8),
                itemBuilder: (_, i) => _HistoryTile(
                  booking: items[i],
                  accent: accent,
                  onTap: () async {
                    final nav = Navigator.of(context);
                    await nav.push<void>(
                      MaterialPageRoute<void>(
                        builder: (_) => BookingTrackScreen(bookingId: items[i].id, kind: items[i].kind),
                      ),
                    );
                  },
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _HistoryTile extends StatelessWidget {
  const _HistoryTile({required this.booking, required this.accent, required this.onTap});

  final MfBooking booking;
  final Color accent;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final b = booking;
    final active = b.isActive;
    final statusColor = b.isCompleted
        ? MfColors.success
        : (active ? accent : (b.status == 'expired' ? MfColors.muted : MfColors.danger));
    final date = DateTime.fromMillisecondsSinceEpoch(b.createdAt);
    final dateText = '${digitsFor(state.isBn, date.day.toString().padLeft(2, '0'))}/'
        '${digitsFor(state.isBn, date.month.toString().padLeft(2, '0'))} '
        '${digitsFor(state.isBn, '${date.hour.toString().padLeft(2, '0')}:${date.minute.toString().padLeft(2, '0')}')}';
    return Material(
      color: context.mfSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: context.mfLine, width: 1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(color: accent.withValues(alpha: context.isDark ? 0.24 : 0.1), shape: BoxShape.circle),
                child: Icon(bookingServiceIcon(b.kind, b.service), color: accent, size: 20),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '${bookingServiceLabel(state, b.service)} · ${moneyFor(state.isBn, b.fare)}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          mfBookingStatusText(state, b),
                          maxLines: 1,
                          style: context.mfText.labelSmall?.copyWith(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
                            color: statusColor,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${b.pickup.name} → ${b.drop.name}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '$dateText · ${digitsFor(state.isBn, b.id)}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 4),
              Icon(Icons.chevron_right_rounded, color: context.mfMuted, size: 20),
            ],
          ),
        ),
      ),
    );
  }
}

/// Small confirm sheet used before cancelling a booking.
Future<bool> showMfCancelBookingConfirm(BuildContext context, {required Color accent}) async {
  final state = AppScope.read(context);
  final ok = await showMfSheet<bool>(
    context: context,
    builder: (sheetCtx) => Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MfSheetHeader(title: state.t('cancelBookingTitle'), onClose: () => Navigator.of(sheetCtx).pop(false)),
          const SizedBox(height: 4),
          Text(
            state.t('cancelBookingMsg'),
            style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft),
          ),
          const SizedBox(height: 16),
          MfButton(
            label: state.t('keepBooking'),
            variant: MfButtonVariant.soft,
            onPressed: () => Navigator.of(sheetCtx).pop(false),
          ),
          const SizedBox(height: 8),
          MfButton(
            label: state.t('cancelBookingConfirm'),
            icon: Icons.close_rounded,
            color: MfColors.danger,
            onPressed: () => Navigator.of(sheetCtx).pop(true),
          ),
        ],
      ),
    ),
  );
  return ok ?? false;
}
