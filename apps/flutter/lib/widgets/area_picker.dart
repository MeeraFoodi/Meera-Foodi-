import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/app_state.dart';
import '../core/catalog.dart';

/// Opens a searchable bottom sheet listing the bundled Dhaka areas.
/// Returns the selected area id, or null when dismissed.
Future<String?> pickMfArea(
  BuildContext context, {
  String? selectedId,
  String? title,
  Color accent = MfColors.brand,
}) {
  final state = AppScope.read(context);
  return showMfSheet<String>(
    context: context,
    builder: (sheetCtx) => _AreaSheet(state: state, selectedId: selectedId, title: title, accent: accent),
  );
}

class _AreaSheet extends StatefulWidget {
  const _AreaSheet({required this.state, this.selectedId, this.title, required this.accent});

  final AppState state;
  final String? selectedId;
  final String? title;
  final Color accent;

  @override
  State<_AreaSheet> createState() => _AreaSheetState();
}

class _AreaSheetState extends State<_AreaSheet> {
  final TextEditingController _query = TextEditingController();

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.state;
    final isBn = state.isBn;
    final List<MfArea> areas = state.catalog.areas;
    final q = _query.text.trim().toLowerCase();
    final filtered = areas
        .where((a) => q.isEmpty || a.en.toLowerCase().contains(q) || a.bn.contains(q))
        .toList(growable: false);

    return Padding(
      padding: EdgeInsets.fromLTRB(16, 4, 16, MediaQuery.viewInsetsOf(context).bottom + 12),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          MfSheetHeader(
            title: widget.title ?? (isBn ? 'এলাকা বেছে নিন' : 'Select an area'),
            onClose: () => Navigator.of(context).pop(),
          ),
          const SizedBox(height: 10),
          MfSearchField(
            controller: _query,
            hint: isBn ? 'এলাকা খুঁজুন' : 'Search area',
            onChanged: (_) => setState(() {}),
            onClear: () {
              _query.clear();
              setState(() {});
            },
          ),
          const SizedBox(height: 10),
          Flexible(
            child: filtered.isEmpty
                ? Padding(
                    padding: const EdgeInsets.symmetric(vertical: 28),
                    child: Text(
                      isBn ? 'এই নামে কোনো এলাকা পাওয়া যায়নি।' : 'No area matches that name.',
                      style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft),
                    ),
                  )
                : ListView.separated(
                    shrinkWrap: true,
                    padding: const EdgeInsets.only(bottom: 8),
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final a = filtered[index];
                      final selected = a.id == widget.selectedId;
                      return Material(
                        color: selected ? widget.accent.withValues(alpha: context.isDark ? 0.28 : 0.10) : context.mfSurface2,
                        borderRadius: BorderRadius.circular(MfRadii.m),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: () => Navigator.of(context).pop(a.id),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                            child: Row(
                              children: [
                                Icon(
                                  selected ? Icons.location_on_rounded : Icons.location_on_outlined,
                                  color: selected ? widget.accent : context.mfMuted,
                                  size: 20,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    a.label(isBn),
                                    style: context.mfText.titleSmall?.copyWith(
                                      fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                                    ),
                                  ),
                                ),
                                if (selected) Icon(Icons.check_circle_rounded, color: widget.accent, size: 20),
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

/// Tappable row showing the currently chosen area for pickup / drop-off.
class AreaPickerField extends StatelessWidget {
  const AreaPickerField({
    super.key,
    required this.label,
    required this.area,
    required this.onTap,
    required this.isBn,
    this.accent = MfColors.brand,
    this.icon = Icons.location_on_rounded,
    this.placeholder,
    this.trailing,
  });

  final String label;
  final MfArea? area;
  final VoidCallback onTap;
  final bool isBn;
  final Color accent;
  final IconData icon;
  final String? placeholder;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final hasValue = area != null;
    return Material(
      color: context.mfSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: hasValue ? context.mfLineStrong : context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: context.isDark ? 0.26 : 0.10),
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, size: 20, color: accent),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      style: context.mfText.labelSmall?.copyWith(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                        color: context.mfMuted,
                        height: 1.2,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      hasValue ? area!.label(isBn) : (placeholder ?? (isBn ? 'এলাকা বেছে নিন' : 'Choose an area')),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleMedium?.copyWith(
                        fontSize: 15.5,
                        fontWeight: hasValue ? FontWeight.w700 : FontWeight.w500,
                        color: hasValue ? context.mfInk : context.mfMuted,
                      ),
                    ),
                  ],
                ),
              ),
              if (trailing != null) trailing!,
              Icon(Icons.expand_more_rounded, color: context.mfMuted, size: 22),
            ],
          ),
        ),
      ),
    );
  }
}
