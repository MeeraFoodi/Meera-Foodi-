import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';

/// Lets the user pick their area (needed before the home feed) and optionally
/// save a house / road line. Used both in first-run flow and from settings.
class LocationScreen extends StatefulWidget {
  const LocationScreen({super.key, required this.onDone});

  final VoidCallback onDone;

  @override
  State<LocationScreen> createState() => _LocationScreenState();
}

class _LocationScreenState extends State<LocationScreen> {
  final TextEditingController _search = TextEditingController();
  late final TextEditingController _address;
  String? _selectedId;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final state = AppScope.read(context);
    _selectedId = state.areaId;
    _address = TextEditingController(text: state.address);
  }

  @override
  void dispose() {
    _search.dispose();
    _address.dispose();
    super.dispose();
  }

  Future<void> _continue() async {
    final id = _selectedId;
    if (id == null || _saving) return;
    setState(() => _saving = true);
    await AppScope.read(context).setArea(id, _address.text);
    if (!mounted) return;
    widget.onDone();
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final dark = context.isDark;
    final query = _search.text.trim().toLowerCase();
    final areas = state.catalog.areas
        .where((a) => query.isEmpty || a.en.toLowerCase().contains(query) || a.bn.contains(query))
        .toList(growable: false);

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
                        onChanged: (_) => setState(() {}),
                        textInputAction: TextInputAction.search,
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: areas.isEmpty
                ? MfEmptyState(
                    icon: Icons.search_off_rounded,
                    title: state.t('searchEmptyTitle'),
                    message: state.t('searchEmptyMsg'),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
                    itemCount: areas.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (context, index) {
                      final a = areas[index];
                      final selected = a.id == _selectedId;
                      return Material(
                        color: selected ? (dark ? const Color(0xFF2B1A10) : MfColors.brandSoft) : context.mfSurface,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(MfRadii.l),
                          side: BorderSide(
                            color: selected ? MfColors.brand : context.mfLine,
                            width: selected ? 1.6 : 1.1,
                          ),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: () {
                            setState(() => _selectedId = a.id);
                            FocusScope.of(context).unfocus();
                          },
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(minHeight: 58),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                              child: Row(
                                children: [
                                  Container(
                                    width: 38,
                                    height: 38,
                                    decoration: BoxDecoration(
                                      color: selected
                                          ? MfColors.brand
                                          : MfColors.brand.withValues(alpha: dark ? 0.22 : 0.10),
                                      shape: BoxShape.circle,
                                    ),
                                    child: Icon(
                                      Icons.location_on_rounded,
                                      size: 20,
                                      color: selected ? Colors.white : MfColors.brand,
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Text(
                                      a.label(state.isBn),
                                      style: context.mfText.titleMedium?.copyWith(
                                        fontSize: 15.5,
                                        fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                  if (selected)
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
                      onPressed: _selectedId == null ? null : _continue,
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
