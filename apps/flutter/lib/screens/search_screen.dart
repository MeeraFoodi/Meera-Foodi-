import 'package:flutter/material.dart';
import 'package:meera_screens/meera_screens.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/catalog.dart';
import '../core/ui.dart';

/// Searches the bundled catalogue: stores, products and categories in both
/// Bangla and English. Empty query shows all stores.
class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key, this.initialQuery = ''});

  final String initialQuery;

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  late final TextEditingController _query;
  String _text = '';

  @override
  void initState() {
    super.initState();
    _text = widget.initialQuery.trim();
    _query = TextEditingController(text: _text);
  }

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  bool _storeMatches(MfStore s, String q) {
    if (q.isEmpty) return true;
    return s.en.toLowerCase().contains(q) ||
        s.bn.contains(q) ||
        s.tagsEn.any((t) => t.toLowerCase().contains(q)) ||
        s.tagsBn.any((t) => t.contains(q));
  }

  bool _productMatches(MfProduct p, String q) {
    return p.en.toLowerCase().contains(q) ||
        p.bn.contains(q) ||
        p.descEn.toLowerCase().contains(q) ||
        p.descBn.contains(q);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final q = _text.trim().toLowerCase();
    final ctx = mfSectionContext(context);

    final stores = state.catalog.stores.where((s) => _storeMatches(s, q)).toList(growable: false);
    final products = q.isEmpty
        ? const <MfProduct>[]
        : state.catalog.products.where((p) => _productMatches(p, q)).take(24).toList(growable: false);

    final children = <Widget>[];
    if (products.isNotEmpty) {
      children.add(
        MfSectionHost(
          spec: MfSectionSpec(
            id: 'search_products',
            type: 'product_grid',
            appearance: const MfAppearance(paddingTop: 6, paddingBottom: 10),
            data: {
              'title': state.t('searchProducts'),
              'columns': 2,
              'accent': '#C8440B',
              'items': [
                for (final p in products)
                  mfProductItem(p, catalog: state.catalog, images: state.images),
              ],
            },
          ),
          ctx: ctx,
        ),
      );
    }
    if (stores.isNotEmpty) {
      children.add(
        MfSectionHost(
          spec: MfSectionSpec(
            id: 'search_stores',
            type: 'store_list',
            appearance: const MfAppearance(paddingTop: 12, paddingBottom: 24),
            data: {
              'title': state.t('searchStores'),
              'items': [
                for (final s in stores) mfStoreItem(s, images: state.images),
              ],
            },
          ),
          ctx: ctx,
        ),
      );
    }

    return Scaffold(
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(8, 8, 16, 8),
              child: Row(
                children: [
                  MfIconButton(
                    icon: Icons.arrow_back_rounded,
                    tooltip: state.t('back'),
                    onPressed: () => Navigator.of(context).maybePop(),
                    size: 44,
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    child: MfSearchField(
                      controller: _query,
                      hint: state.t('searchStoreItems'),
                      autofocus: widget.initialQuery.isEmpty,
                      onChanged: (v) => setState(() => _text = v),
                      onClear: () {
                        _query.clear();
                        setState(() => _text = '');
                      },
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: children.isEmpty
                  ? MfEmptyState(
                      icon: Icons.search_off_rounded,
                      iconColor: MfColors.brand,
                      title: state.t('searchEmptyTitle'),
                      message: state.t('searchEmptyMsg'),
                    )
                  : SingleChildScrollView(
                      padding: EdgeInsets.zero,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (q.isEmpty)
                            Padding(
                              padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
                              child: Text(
                                isBn
                                    ? '${digitsFor(true, stores.length)} টি দোকান পাওয়া গেছে'
                                    : '${digitsFor(false, stores.length)} stores available',
                                style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
                              ),
                            ),
                          ...children,
                        ],
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
