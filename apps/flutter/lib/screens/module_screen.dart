import 'package:flutter/material.dart';
import 'package:meera_screens/meera_screens.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/nav.dart';
import '../core/screens_repo.dart';
import '../core/ui.dart';

/// Food / Grocery / Pharmacy module page rendered from its bundled JSON
/// definition (`module.<module>.json`) with an in-page category filter.
class ModuleScreen extends StatefulWidget {
  const ModuleScreen({
    super.key,
    required this.module,
    required this.service,
    this.initialCategory,
  });

  /// Screen definition key: `food`, `grocery` or `pharmacy`.
  final String module;

  /// Catalogue service key: `food`, `grocery` or `pharmacy`.
  final String service;

  final String? initialCategory;

  @override
  State<ModuleScreen> createState() => _ModuleScreenState();
}

class _ModuleScreenState extends State<ModuleScreen> {
  late Future<MfScreenSpec> _future;
  String? _category;

  @override
  void initState() {
    super.initState();
    _category = widget.initialCategory;
    _future = MfScreensRepo.load('module.${widget.module}');
  }

  void _reload() {
    setState(() => _future = MfScreensRepo.load('module.${widget.module}'));
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final accent = MfModules.of(widget.module).accent;
    return Scaffold(
      body: FutureBuilder<MfScreenSpec>(
        future: _future,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return SafeArea(
              child: MfErrorState(
                title: state.t('loadFailedTitle'),
                message: state.t('loadFailedMsg'),
                retryLabel: state.t('retry'),
                onRetry: _reload,
              ),
            );
          }
          final spec = snapshot.data;
          if (spec == null) {
            return const SafeArea(child: MfListSkeleton(count: 6));
          }
          final base = mfSectionContext(context);
          final ctx = base.copyWith(
            onAction: (action) => _onAction(context, action),
          );
          return SingleChildScrollView(
            padding: EdgeInsets.zero,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ..._buildSections(context, spec, ctx, accent),
                const SizedBox(height: 20),
              ],
            ),
          );
        },
      ),
    );
  }

  void _onAction(BuildContext context, MfActionSpec action) {
    // Category tiles (and the promo block) target this same module: toggle
    // the filter in place instead of pushing another copy of the page.
    if (action.type == 'module' && action.ref == widget.service) {
      final cat = action.params['category']?.toString();
      setState(() {
        if (cat == null) {
          _category = null;
        } else {
          _category = _category == cat ? null : cat;
        }
      });
      return;
    }
    handleMfAction(context, action);
  }

  List<Widget> _buildSections(
    BuildContext context,
    MfScreenSpec spec,
    MfSectionContext ctx,
    Color accent,
  ) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final category = _category;
    final out = <Widget>[];
    for (final section in spec.sections) {
      if (section.id == 'module_categories') {
        out.add(MfSectionHost(spec: section, ctx: ctx));
        if (category != null) {
          final products = state.catalog.productsOf(widget.service).where((p) => p.cat == category).toList();
          final label = state.catalog.catLabel(category, isBn);
          out.add(
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 18, 16, 0),
              child: MfSectionHeader(
                title: label,
                subtitle: isBn
                    ? '${digitsFor(true, products.length)} টি পণ্য'
                    : '${digitsFor(false, products.length)} items',
                actionLabel: state.t('seeAll'),
                onAction: () => setState(() => _category = null),
              ),
            ),
          );
          if (products.isEmpty) {
            out.add(
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                child: Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: context.mfSurface,
                    borderRadius: BorderRadius.circular(MfRadii.l),
                    border: Border.all(color: context.mfLine),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.inventory_2_outlined, color: context.mfMuted),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          state.t('moduleCategoryEmpty'),
                          style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          } else {
            final grid = MfSectionSpec(
              id: 'category_products',
              type: 'product_grid',
              appearance: const MfAppearance(paddingTop: 14, paddingBottom: 4),
              data: {
                'columns': 2,
                'accent': _hexOf(accent),
                'items': [
                  for (final p in products)
                    mfProductItem(p, catalog: state.catalog, images: state.images),
                ],
              },
            );
            out.add(MfSectionHost(spec: grid, ctx: ctx));
          }
        }
        continue;
      }
      // While filtering by category, replace the default product rails with
      // the filtered grid above.
      if (category != null && section.type == 'product_rail') continue;
      out.add(MfSectionHost(spec: section, ctx: ctx));
    }
    return out;
  }

  String _hexOf(Color c) {
    final value = c.toARGB32() & 0xFFFFFF;
    return '#${value.toRadixString(16).padLeft(6, '0').toUpperCase()}';
  }
}
