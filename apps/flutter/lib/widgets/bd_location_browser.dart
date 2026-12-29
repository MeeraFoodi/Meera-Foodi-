import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/bd_locations.dart';
import '../core/place.dart';
import 'area_picker.dart';

/// Drill-down browser for the bundled Bangladesh location hierarchy:
/// Division → District → Upazila / Thana. Tapping a row selects that place;
/// the trailing chevron drills into its children.
class BdLocationBrowser extends StatefulWidget {
  const BdLocationBrowser({
    super.key,
    required this.locations,
    required this.accent,
    required this.onPick,
    this.selected,
  });

  final BdLocations? locations;
  final Color accent;
  final ValueChanged<MfPlace> onPick;
  final MfPlace? selected;

  @override
  State<BdLocationBrowser> createState() => _BdLocationBrowserState();
}

class _BdLocationBrowserState extends State<BdLocationBrowser> {
  BdDivision? _division;
  BdDistrict? _district;

  bool _isSelected(MfPlace p) {
    final s = widget.selected;
    if (s == null) return false;
    return s.samePoint(p, toleranceKm: 0.05) && s.label == p.label;
  }

  void _drillDivision(BdDivision d) {
    setState(() {
      _division = d;
      _district = null;
    });
  }

  void _drillDistrict(BdDistrict d) {
    setState(() => _district = d);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final loc = widget.locations;
    if (loc == null) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 28),
        child: Center(
          child: Icon(Icons.travel_explore_rounded, size: 28, color: context.mfMuted),
        ),
      );
    }

    final dv = _division;
    final di = _district;
    final items = <_BdBrowseItem>[];
    String title;
    if (dv == null) {
      title = state.t('bdChooseDivision');
      for (final d in loc.divisions) {
        items.add(_BdBrowseItem(
          place: loc.divisionPlace(d, isBn: isBn),
          typeLabel: state.t('bdDivision'),
          canDrill: d.districts.isNotEmpty,
          onDrill: () => _drillDivision(d),
        ));
      }
    } else if (di == null) {
      title = state.t('bdChooseDistrict');
      for (final d in dv.districts) {
        items.add(_BdBrowseItem(
          place: loc.districtPlace(dv, d, isBn: isBn),
          typeLabel: state.t('bdDistrict'),
          canDrill: d.upazilas.isNotEmpty,
          onDrill: () => _drillDistrict(d),
        ));
      }
    } else {
      title = state.t('bdChooseUpazila');
      for (final u in di.upazilas) {
        items.add(_BdBrowseItem(
          place: loc.upazilaPlace(dv, di, u, isBn: isBn),
          typeLabel: state.t(u.isThana ? 'bdThana' : 'bdUpazila'),
          canDrill: false,
          onDrill: null,
        ));
      }
    }

    final crumbs = <Widget>[
      _Crumb(
        label: state.t('bdBangladesh'),
        accent: widget.accent,
        active: dv == null,
        onTap: () => setState(() {
          _division = null;
          _district = null;
        }),
      ),
      if (dv != null)
        _Crumb(
          label: dv.name(isBn),
          accent: widget.accent,
          active: _district == null,
          onTap: () => setState(() => _district = null),
        ),
      if (di != null)
        _Crumb(
          label: di.name(isBn),
          accent: widget.accent,
          active: true,
          onTap: null,
        ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              for (var i = 0; i < crumbs.length; i++) ...[
                if (i > 0) Icon(Icons.chevron_right_rounded, size: 17, color: context.mfMuted),
                crumbs[i],
              ],
            ],
          ),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: Text(
                title,
                style: context.mfText.titleSmall?.copyWith(fontSize: 13, fontWeight: FontWeight.w700, color: context.mfInk),
              ),
            ),
            Text(
              state.t('bdBrowseHintShort'),
              style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted),
            ),
          ],
        ),
        const SizedBox(height: 6),
        Expanded(
          child: items.isEmpty
              ? Center(
                  child: Text(
                    state.t('placeNoResults'),
                    style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft),
                  ),
                )
              : ListView.separated(
                  key: ValueKey('${dv?.en ?? 'bd'}:${di?.en ?? ''}'),
                  padding: const EdgeInsets.only(bottom: 8),
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (context, index) {
                    final item = items[index];
                    final p = item.place;
                    final isSel = _isSelected(p);
                    return Material(
                      color: isSel
                          ? widget.accent.withValues(alpha: context.isDark ? 0.26 : 0.10)
                          : context.mfSurface,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(MfRadii.m),
                        side: BorderSide(color: isSel ? widget.accent : context.mfLine, width: isSel ? 1.5 : 1),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: InkWell(
                        onTap: () => widget.onPick(p),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 52),
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(12, 8, 6, 8),
                            child: Row(
                              children: [
                                Icon(
                                  mfPlaceIcon(p.kind),
                                  size: 19,
                                  color: isSel ? widget.accent : context.mfMuted,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Text(
                                        p.name,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: context.mfText.titleSmall?.copyWith(
                                          fontSize: 14,
                                          fontWeight: isSel ? FontWeight.w700 : FontWeight.w600,
                                        ),
                                      ),
                                      Text(
                                        item.typeLabel,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: context.mfText.bodySmall?.copyWith(fontSize: 11, color: context.mfMuted),
                                      ),
                                    ],
                                  ),
                                ),
                                if (isSel)
                                  Padding(
                                    padding: const EdgeInsets.symmetric(horizontal: 6),
                                    child: Icon(Icons.check_circle_rounded, color: widget.accent, size: 20),
                                  ),
                                if (item.canDrill)
                                  IconButton(
                                    tooltip: state.t('bdBrowseChildren'),
                                    onPressed: item.onDrill,
                                    icon: Icon(Icons.chevron_right_rounded, color: widget.accent, size: 24),
                                  )
                                else
                                  const SizedBox(width: 8),
                              ],
                            ),
                          ),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}

class _BdBrowseItem {
  const _BdBrowseItem({
    required this.place,
    required this.typeLabel,
    required this.canDrill,
    required this.onDrill,
  });

  final MfPlace place;
  final String typeLabel;
  final bool canDrill;
  final VoidCallback? onDrill;
}

class _Crumb extends StatelessWidget {
  const _Crumb({required this.label, required this.accent, required this.active, required this.onTap});

  final String label;
  final Color accent;
  final bool active;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final chip = Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: active ? accent.withValues(alpha: context.isDark ? 0.26 : 0.12) : context.mfSurface2,
        borderRadius: BorderRadius.circular(MfRadii.pill),
        border: Border.all(color: active ? accent.withValues(alpha: 0.5) : context.mfLine, width: 1),
      ),
      child: Text(
        label,
        style: context.mfText.labelSmall?.copyWith(
          fontSize: 11.5,
          fontWeight: active ? FontWeight.w700 : FontWeight.w600,
          color: active ? accent : context.mfInkSoft,
        ),
      ),
    );
    if (onTap == null) return chip;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(MfRadii.pill),
      child: chip,
    );
  }
}
