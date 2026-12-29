import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../core/place.dart';
import 'area_picker.dart';

/// Pickup + drop-off pickers with a swap button, shared by Ride and Parcel.
class MfRoutePickers extends StatelessWidget {
  const MfRoutePickers({
    super.key,
    required this.pickup,
    required this.drop,
    required this.pickupLabel,
    required this.dropLabel,
    required this.isBn,
    required this.accent,
    required this.onPickPickup,
    required this.onPickDrop,
    required this.onSwap,
    this.swapTooltip,
    this.pickupIcon = Icons.my_location_rounded,
    this.dropIcon = Icons.location_on_rounded,
  });

  final MfPlace? pickup;
  final MfPlace? drop;
  final String pickupLabel;
  final String dropLabel;
  final bool isBn;
  final Color accent;
  final VoidCallback onPickPickup;
  final VoidCallback onPickDrop;
  final VoidCallback onSwap;
  final String? swapTooltip;
  final IconData pickupIcon;
  final IconData dropIcon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: context.mfBg,
        borderRadius: BorderRadius.circular(MfRadii.xl),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        children: [
          Row(
            children: [
              Expanded(
                child: AreaPickerField(
                  label: pickupLabel,
                  place: pickup,
                  onTap: onPickPickup,
                  isBn: isBn,
                  accent: accent,
                  icon: pickupIcon,
                ),
              ),
              const SizedBox(width: 8),
              MfIconButton(
                icon: Icons.swap_vert_rounded,
                tooltip: swapTooltip,
                background: accent,
                foreground: Colors.white,
                size: 44,
                iconSize: 22,
                onPressed: onSwap,
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(left: 18, top: 2, bottom: 2),
            child: Row(
              children: [
                Container(
                  width: 2,
                  height: 12,
                  decoration: BoxDecoration(
                    color: context.mfLineStrong,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ],
            ),
          ),
          AreaPickerField(
            label: dropLabel,
            place: drop,
            onTap: onPickDrop,
            isBn: isBn,
            accent: accent,
            icon: dropIcon,
          ),
        ],
      ),
    );
  }
}

/// Small rounded info / warning banner.
class MfNoticeBanner extends StatelessWidget {
  const MfNoticeBanner({
    super.key,
    required this.message,
    this.icon = Icons.info_outline_rounded,
    this.color = MfColors.muted,
    this.actionLabel,
    this.onAction,
  });

  final String message;
  final IconData icon;
  final Color color;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      decoration: BoxDecoration(
        color: color.withValues(alpha: context.isDark ? 0.18 : 0.09),
        borderRadius: BorderRadius.circular(MfRadii.m),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: context.mfText.bodySmall?.copyWith(
                fontSize: 12.5,
                height: 1.4,
                color: context.mfInkSoft,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          if (actionLabel != null && onAction != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                minimumSize: const Size(40, 36),
              ),
              child: Text(actionLabel!),
            ),
        ],
      ),
    );
  }
}

/// Shown on the fare card while the route estimate is being fetched.
class MfEstimateLoading extends StatelessWidget {
  const MfEstimateLoading({super.key, required this.label, required this.accent});

  final String label;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 20,
            height: 20,
            child: CircularProgressIndicator(strokeWidth: 2.4, color: accent, backgroundColor: accent.withValues(alpha: 0.15)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              label,
              style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, fontWeight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}

/// Bottom sheet listing past rides / parcels. There is no server-side booking
/// history yet, so it shows an honest empty state.
Future<void> showMfHistorySheet(
  BuildContext context, {
  required String title,
  required String emptyTitle,
  required String emptyMessage,
  required Color accent,
  IconData icon = Icons.history_rounded,
}) {
  return showMfSheet<void>(
    context: context,
    builder: (sheetCtx) => Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          MfSheetHeader(title: title, onClose: () => Navigator.of(sheetCtx).pop()),
          const SizedBox(height: 4),
          MfEmptyState(
            icon: icon,
            iconColor: accent,
            title: emptyTitle,
            message: emptyMessage,
            compact: true,
          ),
        ],
      ),
    ),
  );
}

/// Shared fare breakdown row: label on the left, value on the right.
class MfFareRow extends StatelessWidget {
  const MfFareRow({super.key, required this.label, required this.value, this.emphasize = false});

  final String label;
  final String value;
  final bool emphasize;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(
              label,
              style: context.mfText.bodySmall?.copyWith(
                fontSize: 13,
                height: 1.4,
                color: emphasize ? context.mfInk : context.mfInkSoft,
                fontWeight: emphasize ? FontWeight.w700 : FontWeight.w400,
              ),
            ),
          ),
          const SizedBox(width: 10),
          Text(
            value,
            style: context.mfText.titleSmall?.copyWith(
              fontSize: 13.5,
              fontWeight: emphasize ? FontWeight.w700 : FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}


/// Card with the estimated total, distance/time chips and a fare breakdown.
class MfEstimateCard extends StatelessWidget {
  const MfEstimateCard({
    super.key,
    required this.accent,
    required this.totalLabel,
    required this.total,
    required this.distance,
    required this.time,
    required this.baseLabel,
    required this.baseValue,
    required this.distanceLabel,
    required this.distanceValue,
    required this.note,
    this.icon = Icons.receipt_long_rounded,
  });

  final Color accent;
  final String totalLabel;
  final String total;
  final String distance;
  final String time;
  final String baseLabel;
  final String baseValue;
  final String distanceLabel;
  final String distanceValue;
  final String note;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    Widget cell(IconData icon, String value) => Expanded(
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
            decoration: BoxDecoration(
              color: context.mfSurface2,
              borderRadius: BorderRadius.circular(MfRadii.m),
            ),
            child: Row(
              children: [
                Icon(icon, size: 18, color: context.mfMuted),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    value,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                  ),
                ),
              ],
            ),
          ),
        );

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
        boxShadow: MfShadows.card(Theme.of(context).brightness),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: context.isDark ? 0.24 : 0.10),
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: accent, size: 21),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  totalLabel,
                  style: context.mfText.titleMedium?.copyWith(fontSize: 14.5, color: context.mfInkSoft),
                ),
              ),
              Text(
                total,
                style: context.mfText.displaySmall?.copyWith(fontSize: 24, fontWeight: FontWeight.w800, color: accent),
              ),
            ],
          ),
          const SizedBox(height: 10),
          const MfDashedDivider(),
          const SizedBox(height: 10),
          Row(
            children: [
              cell(Icons.straighten_rounded, distance),
              const SizedBox(width: 10),
              cell(Icons.schedule_rounded, time),
            ],
          ),
          const SizedBox(height: 6),
          MfFareRow(label: baseLabel, value: baseValue),
          MfFareRow(label: distanceLabel, value: distanceValue),
          MfFareRow(label: totalLabel, value: total, emphasize: true),
          const SizedBox(height: 6),
          Text(note, style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, height: 1.4, color: context.mfMuted)),
        ],
      ),
    );
  }
}

/// Sticky bottom bar with the total estimate and the primary booking button.
class MfBookingBar extends StatelessWidget {
  const MfBookingBar({
    super.key,
    required this.label,
    required this.value,
    required this.actionLabel,
    required this.icon,
    required this.accent,
    required this.onAction,
  });

  final String label;
  final String value;
  final String actionLabel;
  final IconData icon;
  final Color accent;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: context.mfSurface,
        border: Border(top: BorderSide(color: context.mfLine, width: 1.1)),
        boxShadow: MfShadows.floating(Theme.of(context).brightness),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(label, style: context.mfText.bodySmall?.copyWith(fontSize: 12)),
                    const SizedBox(height: 1),
                    Text(
                      value,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.displaySmall?.copyWith(fontSize: 21, fontWeight: FontWeight.w800, color: accent),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 12),
              Flexible(
                flex: 2,
                child: MfButton(
                  label: actionLabel,
                  icon: icon,
                  expanded: false,
                  color: accent,
                  onPressed: onAction,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
