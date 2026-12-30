import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/bd_locations.dart';
import '../core/geo.dart';
import '../core/location.dart';
import '../core/nav.dart';
import '../core/place.dart';
import '../widgets/area_picker.dart';
import '../widgets/bd_location_browser.dart';
import 'map_pick_screen.dart';

/// Lets the user pick their place (needed before the home feed): search
/// anywhere in Bangladesh (shop, house, road, area), use the phone's GPS, or
/// drop a pin on the map; optionally save a house / road line. Used both in
/// the first-run flow and from Profile → Area & address.
class LocationScreen extends StatefulWidget {
  const LocationScreen({super.key, required this.onDone});

  final VoidCallback onDone;

  @override
  State<LocationScreen> createState() => _LocationScreenState();
}

class _LocationScreenState extends State<LocationScreen> with WidgetsBindingObserver {
  final TextEditingController _search = TextEditingController();
  late final TextEditingController _address;
  Timer? _debounce;
  int _seq = 0;
  MfPlace? _place;
  List<MfPlace>? _results;
  bool _searching = false;
  String? _searchError;
  bool _saving = false;
  bool _locating = false;
  String? _notice;
  MfLocateStatus? _gpsIssue;
  BdLocations? _bd;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final state = AppScope.read(context);
    _place = state.startPlace;
    _address = TextEditingController(text: state.address);
    BdLocations.load().then((loc) {
      if (mounted) setState(() => _bd = loc);
    }).catchError((_) {});
    WidgetsBinding.instance.addPostFrameCallback((_) => _maybeAskLocationOnOpen());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _debounce?.cancel();
    _search.dispose();
    _address.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState lifecycle) {
    if (lifecycle == AppLifecycleState.resumed && _gpsIssue != null) {
      unawaited(_recheckGps());
    }
  }

  String _noticeForGpsIssue(AppState state, MfLocateStatus status) => switch (status) {
        MfLocateStatus.serviceOff => state.t('gpsOff'),
        MfLocateStatus.denied => state.t('gpsDenied'),
        MfLocateStatus.deniedForever => state.t('gpsDeniedForever'),
        _ => state.t('gpsFailed'),
      };

  /// First time the place picker opens: ask for location permission once so a
  /// fresh install prompts automatically. Manual search / browse stays usable
  /// when the permission is denied.
  Future<void> _maybeAskLocationOnOpen() async {
    if (!mounted) return;
    final state = AppScope.read(context);
    if (state.locationPromptAsked) return;
    await state.markLocationPromptAsked();
    if (!mounted) return;
    final res = await MfLocator.ensurePermission();
    if (!mounted) return;
    if (res == MfLocateStatus.ok) return;
    setState(() {
      _gpsIssue = res;
      _notice = _noticeForGpsIssue(state, res);
    });
  }

  /// Returning from Android settings: clear the location banner automatically
  /// once the permission or GPS toggle is enabled.
  Future<void> _recheckGps() async {
    final res = await MfLocator.ensurePermission(request: false);
    if (!mounted) return;
    if (res == MfLocateStatus.ok) {
      if (_gpsIssue != null) {
        setState(() {
          _gpsIssue = null;
          _notice = null;
        });
      }
    } else if (_gpsIssue != null) {
      final state = AppScope.read(context);
      setState(() {
        _gpsIssue = res;
        _notice = _noticeForGpsIssue(state, res);
      });
    }
  }

  Future<void> _openGpsSettings() async {
    if (_gpsIssue == MfLocateStatus.serviceOff) {
      await MfLocator.openLocationSettings();
    } else {
      await MfLocator.openAppSettings();
    }
  }

  void _onSearchChanged(String raw) {
    final q = raw.trim();
    _debounce?.cancel();
    if (q.length < 2) {
      _seq++;
      setState(() {
        _results = null;
        _searching = false;
        _searchError = null;
      });
      return;
    }
    setState(() {
      _searching = true;
      _searchError = null;
    });
    _debounce = Timer(const Duration(milliseconds: 380), () => _searchPlaces(q));
  }

  Future<void> _searchPlaces(String q) async {
    final state = AppScope.read(context);
    final seq = ++_seq;
    setState(() {
      _searching = true;
      _searchError = null;
    });
    try {
      final start = state.startPlace;
      final found = await state.api.geocode(q, nearLat: start?.lat, nearLng: start?.lng);
      if (!mounted || seq != _seq) return;
      setState(() {
        _results = found;
        _searching = false;
      });
    } on ApiException {
      if (!mounted || seq != _seq) return;
      setState(() {
        _searching = false;
        _searchError = state.t('placeSearchFailed');
      });
    }
  }

  void _clearSearch() {
    _debounce?.cancel();
    _seq++;
    _search.clear();
    setState(() {
      _results = null;
      _searching = false;
      _searchError = null;
    });
  }

  void _selectPlace(MfPlace p) {
    final state = AppScope.read(context);
    var withArea = p;
    if (withArea.areaId == null) {
      final nearest = mfNearestArea(state.catalog.areas, p.lat, p.lng);
      withArea = p.copyWith(areaId: nearest?.id);
    }
    setState(() {
      _place = withArea;
      _notice = null;
      _gpsIssue = null;
    });
    FocusScope.of(context).unfocus();
  }

  Future<void> _useGps() async {
    if (_locating) return;
    final state = AppScope.read(context);
    setState(() {
      _locating = true;
      _notice = null;
      _gpsIssue = null;
    });
    final fix = await MfLocator.currentPosition();
    if (!mounted) return;
    if (fix.status != MfLocateStatus.ok) {
      final permissionIssue = fix.status == MfLocateStatus.serviceOff ||
          fix.status == MfLocateStatus.denied ||
          fix.status == MfLocateStatus.deniedForever;
      setState(() {
        _locating = false;
        _gpsIssue = permissionIssue ? fix.status : null;
        _notice = _noticeForGpsIssue(state, fix.status);
      });
      return;
    }
    final lat = fix.position!.latitude;
    final lng = fix.position!.longitude;
    if (!mfInsideBangladesh(lat, lng)) {
      setState(() {
        _locating = false;
        _notice = state.t('gpsOutsideBangladesh');
      });
      return;
    }
    final nearest = mfNearestArea(state.catalog.areas, lat, lng);
    final provisional = MfPlace(
      name: state.t('myLocation'),
      label: '${state.t('myLocation')} · ${mfFormatLatLng(lat, lng)}',
      lat: lat,
      lng: lng,
      kind: 'place',
      areaId: nearest?.id,
      source: 'gps',
    );
    _debounce?.cancel();
    _seq++;
    _search.clear();
    // Show the fix immediately; the readable address replaces it a moment later.
    setState(() {
      _locating = false;
      _place = provisional;
      _results = null;
      _searching = false;
      _searchError = null;
      _notice = null;
    });
    showMfToast(context, '${state.t('locatedNear')}: ${provisional.label}', tone: MfToastTone.success);
    final rev = await state.api.reverseGeocode(lat, lng).timeout(
          const Duration(seconds: 8),
          onTimeout: () => null,
        );
    if (!mounted || rev == null) return;
    final cur = _place;
    if (cur == null || !cur.samePoint(provisional, toleranceKm: 0.03)) return;
    setState(() {
      _place = rev.copyWith(areaId: nearest?.id, source: 'gps');
    });
  }

  Future<void> _pickOnMap() async {
    final state = AppScope.read(context);
    final current = _place;
    final pick = await pushScreen<MfMapPick>(
      context,
      MapPickScreen(initialLat: current?.lat, initialLng: current?.lng),
    );
    if (pick == null || !mounted) return;
    _debounce?.cancel();
    _seq++;
    _search.clear();
    setState(() {
      _place = pick.place;
      _results = null;
      _searching = false;
      _searchError = null;
      _notice = null;
    });
    showMfToast(context, state.t('pinSaved'), tone: MfToastTone.success);
  }

  Future<void> _continue() async {
    final p = _place;
    if (p == null || _saving) return;
    final state = AppScope.read(context);
    final nearestId = p.areaId ?? mfNearestArea(state.catalog.areas, p.lat, p.lng)?.id;
    if (nearestId == null) return;
    final saved = p.areaId == nearestId ? p : p.copyWith(areaId: nearestId);
    setState(() => _saving = true);
    await state.setArea(nearestId, _address.text, lat: saved.lat, lng: saved.lng, place: saved);
    if (!mounted) return;
    widget.onDone();
  }

  bool _isSelected(MfPlace p) {
    final s = _place;
    if (s == null) return false;
    if (s.isArea && p.isArea) return s.areaId == p.areaId;
    return s.samePoint(p, toleranceKm: 0.05) && s.label == p.label;
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final dark = context.isDark;
    final query = _search.text.trim();
    final ql = query.toLowerCase();
    final localAreas = state.catalog.areas
        .where((a) => ql.isEmpty || a.en.toLowerCase().contains(ql) || a.bn.contains(query))
        .map((a) => MfPlace.fromArea(a, isBn: isBn))
        .toList(growable: false);
    final bdMatches = query.isEmpty ? const <MfPlace>[] : (_bd?.search(query, isBn: isBn, limit: 40) ?? const <MfPlace>[]);
    final local = mfMergePlaces(localAreas, bdMatches);
    final online = _results ?? const <MfPlace>[];
    final places = mfMergePlaces(local, online);
    final searching = _searching;
    final selected = _place;

    return Scaffold(
      body: Column(
        children: [
          Container(
            width: double.infinity,
            decoration: const BoxDecoration(
              color: MfColors.brand,
              borderRadius: BorderRadius.vertical(bottom: Radius.circular(32)),
            ),
            child: Stack(
              children: [
                Positioned(
                  right: -40,
                  top: -50,
                  child: Container(
                    width: 170,
                    height: 170,
                    decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: 0.07)),
                  ),
                ),
                Padding(
                  padding: EdgeInsets.fromLTRB(20, MediaQuery.paddingOf(context).top + 14, 20, 22),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          if (Navigator.of(context).canPop()) ...[
                            MfIconButton(
                              icon: Icons.arrow_back_rounded,
                              background: Colors.white.withValues(alpha: 0.16),
                              foreground: Colors.white,
                              size: 38,
                              iconSize: 20,
                              tooltip: state.t('back'),
                              onPressed: () => Navigator.of(context).pop(),
                            ),
                            const SizedBox(width: 8),
                          ],
                          Container(
                            width: 38,
                            height: 38,
                            padding: const EdgeInsets.all(5),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Image.asset('assets/brand/icon-original.png', fit: BoxFit.contain),
                          ),
                          const SizedBox(width: 10),
                          const Text(
                            'Meera Foodi',
                            style: TextStyle(
                              fontFamily: MfTheme.fontDisplay,
                              fontFamilyFallback: [MfTheme.fontBody],
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 20),
                      Text(
                        state.t('locationTitle'),
                        style: const TextStyle(
                          fontFamily: MfTheme.fontDisplay,
                          fontFamilyFallback: [MfTheme.fontBody],
                          fontSize: 26,
                          fontWeight: FontWeight.w700,
                          height: 1.25,
                          color: Colors.white,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        state.t('locationSub'),
                        style: const TextStyle(
                          fontFamily: MfTheme.fontBody,
                          fontSize: 14,
                          height: 1.45,
                          color: Color(0xE6FFFFFF),
                        ),
                      ),
                      const SizedBox(height: 18),
                      MfSearchField(
                        controller: _search,
                        hint: state.t('locationSearchHint'),
                        surfaceColor: Colors.white,
                        onChanged: _onSearchChanged,
                        onClear: _clearSearch,
                        textInputAction: TextInputAction.search,
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: _HeaderAction(
                              icon: Icons.my_location_rounded,
                              label: _locating ? state.t('locating') : state.t('useMyLocation'),
                              loading: _locating,
                              onTap: _useGps,
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: _HeaderAction(
                              icon: Icons.map_rounded,
                              label: state.t('pickOnMap'),
                              onTap: _pickOnMap,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          if (_notice != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Container(
                padding: const EdgeInsets.fromLTRB(12, 8, 6, 8),
                decoration: BoxDecoration(
                  color: MfColors.danger.withValues(alpha: dark ? 0.2 : 0.08),
                  borderRadius: BorderRadius.circular(MfRadii.m),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.location_off_rounded, size: 18, color: MfColors.danger),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _notice!,
                        style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInk, height: 1.35),
                      ),
                    ),
                    if (_gpsIssue != null)
                      TextButton(
                        onPressed: _openGpsSettings,
                        child: Text(state.t('openSettings'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                      ),
                  ],
                ),
              ),
            ),
          Expanded(
            child: Column(
              children: [
                if (ql.isEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: Row(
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
                  ),
                if (searching)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: Row(
                      children: [
                        const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2, color: MfColors.brand),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          state.t('searchingPlaces'),
                          style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                        ),
                      ],
                    ),
                  ),
                if (ql.isEmpty)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                      child: BdLocationBrowser(
                        locations: _bd,
                        accent: MfColors.brand,
                        selected: selected,
                        onPick: _selectPlace,
                      ),
                    ),
                  )
                else if (_searchError != null && places.isEmpty)
                  Expanded(
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.wifi_off_rounded, size: 40, color: context.mfMuted),
                            const SizedBox(height: 10),
                            Text(
                              _searchError!,
                              textAlign: TextAlign.center,
                              style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.4),
                            ),
                            const SizedBox(height: 6),
                            TextButton(
                              onPressed: () => _searchPlaces(query),
                              child: Text(state.t('retry')),
                            ),
                          ],
                        ),
                      ),
                    ),
                  )
                else
                  Expanded(
                    child: places.isEmpty
                        ? MfEmptyState(
                            icon: Icons.search_off_rounded,
                            title: state.t('searchEmptyTitle'),
                            message: searching ? state.t('searchingPlaces') : state.t('placeNoResults'),
                          )
                        : ListView.separated(
                            padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
                            itemCount: places.length,
                            separatorBuilder: (_, __) => const SizedBox(height: 10),
                            itemBuilder: (context, index) {
                              final p = places[index];
                              final isSel = _isSelected(p);
                              final title = p.title(state.catalog, isBn: isBn);
                              final sub = p.subtitle(state.catalog, isBn: isBn);
                              return Material(
                                color: isSel ? (dark ? const Color(0xFF2B1A10) : MfColors.brandSoft) : context.mfSurface,
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(MfRadii.l),
                                  side: BorderSide(
                                    color: isSel ? MfColors.brand : context.mfLine,
                                    width: isSel ? 1.6 : 1.1,
                                  ),
                                ),
                                clipBehavior: Clip.antiAlias,
                                child: InkWell(
                                  onTap: () => _selectPlace(p),
                                  child: ConstrainedBox(
                                    constraints: const BoxConstraints(minHeight: 58),
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                                      child: Row(
                                        children: [
                                          Container(
                                            width: 38,
                                            height: 38,
                                            decoration: BoxDecoration(
                                              color: isSel
                                                  ? MfColors.brand
                                                  : MfColors.brand.withValues(alpha: dark ? 0.22 : 0.10),
                                              shape: BoxShape.circle,
                                            ),
                                            child: Icon(
                                              mfPlaceIcon(p.kind),
                                              size: 19,
                                              color: isSel ? Colors.white : MfColors.brand,
                                            ),
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                Text(
                                                  title,
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                  style: context.mfText.titleMedium?.copyWith(
                                                    fontSize: 15.5,
                                                    fontWeight: isSel ? FontWeight.w700 : FontWeight.w600,
                                                  ),
                                                ),
                                                if (sub.isNotEmpty)
                                                  Padding(
                                                    padding: const EdgeInsets.only(top: 2),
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
                                          if (isSel)
                                            const Icon(Icons.check_circle_rounded, color: MfColors.brand, size: 22)
                                          else
                                            Icon(Icons.circle_outlined, color: context.mfLineStrong, size: 22),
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
            ),
          ),
          Container(
            decoration: BoxDecoration(
              color: context.mfSurface,
              border: Border(top: BorderSide(color: context.mfLine, width: 1.1)),
            ),
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (selected != null && !selected.isArea)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Row(
                          children: [
                            Icon(Icons.location_on_rounded, size: 16, color: MfColors.brand),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                selected.label,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: context.mfText.bodySmall?.copyWith(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: context.mfInkSoft,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    MfTextField(
                      controller: _address,
                      label: state.t('addressLabel'),
                      hint: state.t('addressHint'),
                      prefixIcon: Icons.home_rounded,
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _continue(),
                    ),
                    const SizedBox(height: 10),
                    MfButton(
                      label: state.t('continueLabel'),
                      icon: Icons.arrow_forward_rounded,
                      loading: _saving,
                      onPressed: selected == null ? null : _continue,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _HeaderAction extends StatelessWidget {
  const _HeaderAction({required this.icon, required this.label, required this.onTap, this.loading = false});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white.withValues(alpha: 0.16),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.m),
        side: BorderSide(color: Colors.white.withValues(alpha: 0.35)),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: loading ? null : onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
          child: Row(
            children: [
              if (loading)
                const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              else
                Icon(icon, size: 18, color: Colors.white),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  label,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontFamily: MfTheme.fontBody,
                    fontSize: 12.5,
                    height: 1.2,
                    fontWeight: FontWeight.w600,
                    color: Colors.white,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
