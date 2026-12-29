import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/bd_locations.dart';
import '../core/place.dart';
import 'bd_location_browser.dart';

/// Material icon for an OpenStreetMap / bundled place kind.
IconData mfPlaceIcon(String kind) {
  final k = kind.toLowerCase();
  if (k == 'area') return Icons.location_city_rounded;
  if (k == 'division') return Icons.public_rounded;
  if (k == 'district') return Icons.location_city_rounded;
  if (k == 'upazila' || k == 'thana') return Icons.place_rounded;
  if (k == 'house_number' || k == 'address' || k == 'building' || k == 'apartments' || k == 'house') {
    return Icons.home_rounded;
  }
  if (k == 'road' || k == 'residential' || k == 'street' || k == 'path' || k == 'footway' || k == 'primary' || k == 'secondary' || k == 'tertiary') {
    return Icons.signpost_rounded;
  }
  if (const {'mall', 'shop', 'department_store', 'supermarket', 'clothes', 'bakery', 'convenience', 'greengrocer', 'restaurant', 'cafe', 'fast_food', 'food', 'marketplace', 'butcher', 'fruits'}.contains(k)) {
    return Icons.storefront_rounded;
  }
  if (const {'hospital', 'clinic', 'doctors', 'pharmacy', 'dentist', 'health'}.contains(k)) {
    return Icons.local_hospital_rounded;
  }
  if (const {'school', 'college', 'university', 'kindergarten', 'library'}.contains(k)) {
    return Icons.school_rounded;
  }
  if (const {'bus_stop', 'station', 'railway', 'subway', 'aerodrome', 'ferry_terminal', 'taxi', 'bus_station', 'train_station'}.contains(k)) {
    return Icons.directions_bus_rounded;
  }
  if (const {'bank', 'atm', 'bureau_de_change'}.contains(k)) {
    return Icons.account_balance_rounded;
  }
  if (const {'park', 'theme_park', 'garden', 'playground', 'stadium', 'sports_centre', 'pitch'}.contains(k)) {
    return Icons.park_rounded;
  }
  if (const {'mosque', 'place_of_worship', 'temple', 'church'}.contains(k)) return Icons.mosque_rounded;
  if (const {'hotel', 'guest_house', 'motel', 'hostel'}.contains(k)) return Icons.hotel_rounded;
  if (const {'village', 'town', 'city', 'suburb', 'neighbourhood', 'quarter', 'locality', 'city_district', 'district', 'county', 'state', 'administrative', 'region'}.contains(k)) {
    return Icons.location_city_rounded;
  }
  if (k == 'bridge') return Icons.route_rounded;
  return Icons.place_rounded;
}

/// Merges bundled Dhaka areas first then online results, dropping duplicates
/// (same point or same label).
List<MfPlace> mfMergePlaces(List<MfPlace> first, List<MfPlace> second) {
  final out = <MfPlace>[];
  final labels = <String>{};
  void add(MfPlace p) {
    final key = p.label.trim().toLowerCase();
    if (key.isEmpty || labels.contains(key)) return;
    for (final existing in out) {
      if (existing.samePoint(p, toleranceKm: 0.08)) return;
    }
    labels.add(key);
    out.add(p);
  }

  for (final p in first) {
    add(p);
  }
  for (final p in second) {
    add(p);
  }
  return out;
}

/// Result of the place sheet: either a picked place or a request to open the
/// full-screen map pin picker.
class MfPlacePickResult {
  const MfPlacePickResult.place(this.place) : wantsMap = false;
  const MfPlacePickResult.map() : place = null, wantsMap = true;

  final MfPlace? place;
  final bool wantsMap;
}

/// Opens the place search sheet and reports whether the user picked a place
/// or asked to pick by pin on the map ([allowMap] true).
Future<MfPlacePickResult?> pickMfPlaceResult(
  BuildContext context, {
  MfPlace? selected,
  String? title,
  Color accent = MfColors.brand,
  double? nearLat,
  double? nearLng,
  bool allowMap = false,
}) {
  final state = AppScope.read(context);
  final start = state.startPlace;
  return showMfSheet<MfPlacePickResult>(
    context: context,
    builder: (sheetCtx) => _PlaceSheet(
      state: state,
      selected: selected,
      title: title,
      accent: accent,
      nearLat: nearLat ?? start?.lat,
      nearLng: nearLng ?? start?.lng,
      allowMap: allowMap,
    ),
  );
}

/// Opens a place search sheet covering anywhere in Bangladesh (shops, houses,
/// roads, neighbourhoods, towns) via the Worker `/v1/geocode` endpoint, with
/// the bundled Dhaka areas listed first when the query is empty. Returns the
/// picked [MfPlace], or null when dismissed.
Future<MfPlace?> pickMfPlace(
  BuildContext context, {
  MfPlace? selected,
  String? title,
  Color accent = MfColors.brand,
  double? nearLat,
  double? nearLng,
}) async {
  final res = await pickMfPlaceResult(
    context,
    selected: selected,
    title: title,
    accent: accent,
    nearLat: nearLat,
    nearLng: nearLng,
  );
  return res?.place;
}

class _PlaceSheet extends StatefulWidget {
  const _PlaceSheet({
    required this.state,
    this.selected,
    this.title,
    required this.accent,
    this.nearLat,
    this.nearLng,
    this.allowMap = false,
  });

  final AppState state;
  final MfPlace? selected;
  final String? title;
  final Color accent;
  final double? nearLat;
  final double? nearLng;
  final bool allowMap;

  @override
  State<_PlaceSheet> createState() => _PlaceSheetState();
}

class _PlaceSheetState extends State<_PlaceSheet> {
  final TextEditingController _query = TextEditingController();
  Timer? _debounce;
  int _seq = 0;
  List<MfPlace>? _results;
  bool _loading = false;
  String? _error;
  BdLocations? _bd;

  @override
  void initState() {
    super.initState();
    BdLocations.load().then((loc) {
      if (mounted) setState(() => _bd = loc);
    }).catchError((_) {});
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _query.dispose();
    super.dispose();
  }

  void _onChanged(String raw) {
    final q = raw.trim();
    _debounce?.cancel();
    if (q.length < 2) {
      _seq++;
      setState(() {
        _results = null;
        _loading = false;
        _error = null;
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    _debounce = Timer(const Duration(milliseconds: 380), () => _search(q));
  }

  Future<void> _search(String q) async {
    final seq = ++_seq;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final found = await widget.state.api.geocode(
        q,
        nearLat: widget.nearLat,
        nearLng: widget.nearLng,
      );
      if (!mounted || seq != _seq) return;
      setState(() {
        _results = found;
        _loading = false;
      });
    } on ApiException {
      if (!mounted || seq != _seq) return;
      setState(() {
        _loading = false;
        _error = widget.state.t('placeSearchFailed');
      });
    }
  }

  bool _isSelected(MfPlace p) {
    final s = widget.selected;
    if (s == null) return false;
    if (s.isArea && p.isArea && s.areaId == p.areaId) return true;
    return s.samePoint(p, toleranceKm: 0.05) && s.label == p.label;
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.state;
    final isBn = state.isBn;
    final q = _query.text.trim();
    final ql = q.toLowerCase();
    final localAreas = state.catalog.areas
        .where((a) => ql.isEmpty || a.en.toLowerCase().contains(ql) || a.bn.contains(q))
        .map((a) => MfPlace.fromArea(a, isBn: isBn))
        .toList(growable: false);
    final bdMatches = q.isEmpty ? const <MfPlace>[] : (_bd?.search(q, isBn: isBn, limit: 30) ?? const <MfPlace>[]);
    final local = mfMergePlaces(localAreas, bdMatches);
    final online = _results ?? const <MfPlace>[];
    final merged = mfMergePlaces(local, online);
    final searching = _loading;

    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.74),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            MfSheetHeader(
              title: widget.title ?? state.t('selectPlaceTitle'),
              onClose: () => Navigator.of(context).pop(),
            ),
            if (widget.allowMap) ...[
              const SizedBox(height: 4),
              Material(
                color: widget.accent.withValues(alpha: context.isDark ? 0.24 : 0.10),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(MfRadii.m),
                  side: BorderSide(color: widget.accent.withValues(alpha: 0.45), width: 1.1),
                ),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: () => Navigator.of(context).pop(const MfPlacePickResult.map()),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                    child: Row(
                      children: [
                        Icon(Icons.map_rounded, color: widget.accent, size: 22),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            state.t('pickOnMapPin'),
                            style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                          ),
                        ),
                        Icon(Icons.chevron_right_rounded, color: context.mfMuted, size: 22),
                      ],
                    ),
                  ),
                ),
              ),
            ],
            const SizedBox(height: 10),
            MfSearchField(
              controller: _query,
              hint: state.t('placeSearchTip'),
              onChanged: _onChanged,
              onClear: () {
                _query.clear();
                _onChanged('');
              },
            ),
            if (q.isEmpty) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.public_rounded, size: 15, color: context.mfMuted),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      state.t('bdBrowseHint'),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted, height: 1.3),
                    ),
                  ),
                ],
              ),
            ],
            if (searching) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  SizedBox(
                    width: 14,
                    height: 14,
                    child: CircularProgressIndicator(strokeWidth: 2, color: widget.accent),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    state.t('searchingPlaces'),
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                  ),
                ],
              ),
            ],
            if (_error != null && merged.isEmpty) ...[
              const SizedBox(height: 14),
              Text(
                _error!,
                textAlign: TextAlign.center,
                style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.4),
              ),
              const SizedBox(height: 4),
              TextButton(
                onPressed: () => _search(_query.text.trim()),
                child: Text(state.t('retry')),
              ),
            ],
            const SizedBox(height: 10),
            Flexible(
              child: q.isEmpty
                  ? BdLocationBrowser(
                      locations: _bd,
                      accent: widget.accent,
                      selected: widget.selected,
                      onPick: (p) => Navigator.of(context).pop(MfPlacePickResult.place(p)),
                    )
                  : merged.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.symmetric(vertical: 24),
                      child: Text(
                        searching || _error != null
                            ? ' '
                            : state.t('placeNoResults'),
                        textAlign: TextAlign.center,
                        style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft),
                      ),
                    )
                  : ListView.separated(
                      shrinkWrap: true,
                      padding: const EdgeInsets.only(bottom: 8),
                      itemCount: merged.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (context, index) {
                        final p = merged[index];
                        final selected = _isSelected(p);
                        final title = p.title(state.catalog, isBn: isBn);
                        final sub = p.subtitle(state.catalog, isBn: isBn);
                        return Material(
                          color: selected ? widget.accent.withValues(alpha: context.isDark ? 0.28 : 0.10) : context.mfSurface2,
                          borderRadius: BorderRadius.circular(MfRadii.m),
                          clipBehavior: Clip.antiAlias,
                          child: InkWell(
                            onTap: () => Navigator.of(context).pop(MfPlacePickResult.place(p)),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                              child: Row(
                                children: [
                                  Icon(
                                    mfPlaceIcon(p.kind),
                                    color: selected ? widget.accent : context.mfMuted,
                                    size: 20,
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Text(
                                          title,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: context.mfText.titleSmall?.copyWith(
                                            fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                                          ),
                                        ),
                                        if (sub.isNotEmpty)
                                          Padding(
                                            padding: const EdgeInsets.only(top: 1),
                                            child: Text(
                                              sub,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                                            ),
                                          ),
                                      ],
                                    ),
                                  ),
                                  if (selected) ...[
                                    const SizedBox(width: 6),
                                    Icon(Icons.check_circle_rounded, color: widget.accent, size: 20),
                                  ],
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
      ),
    );
  }
}

/// Tappable row showing the currently chosen place for pickup / drop-off.
class AreaPickerField extends StatelessWidget {
  const AreaPickerField({
    super.key,
    required this.label,
    required this.place,
    required this.onTap,
    required this.isBn,
    this.accent = MfColors.brand,
    this.icon = Icons.location_on_rounded,
    this.placeholder,
    this.trailing,
  });

  final String label;
  final MfPlace? place;
  final VoidCallback onTap;
  final bool isBn;
  final Color accent;
  final IconData icon;
  final String? placeholder;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final p = place;
    final hasValue = p != null;
    final catalog = AppScope.of(context).catalog;
    final shown = p == null ? '' : p.title(catalog, isBn: isBn);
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
                      hasValue ? shown : (placeholder ?? (isBn ? 'জায়গা বেছে নিন' : 'Choose a place')),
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
