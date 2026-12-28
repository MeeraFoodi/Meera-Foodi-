import 'package:flutter/material.dart';
import 'package:meera_screens/meera_screens.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/catalog.dart';
import '../core/nav.dart';
import '../core/ui.dart';
import '../widgets/page_header.dart';

/// Products the customer saved on this device.
class FavouritesScreen extends StatelessWidget {
  const FavouritesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final List<MfProduct> favourites =
        state.favourites.map(state.catalog.product).whereType<MfProduct>().toList(growable: false);
    final ctx = mfSectionContext(context);

    return Scaffold(
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MfBandHeader(title: state.t('favTitle'), accent: MfColors.red),
          Expanded(
            child: favourites.isEmpty
                ? MfEmptyState(
                    icon: Icons.favorite_border_rounded,
                    iconColor: MfColors.red,
                    title: state.t('favEmptyTitle'),
                    message: state.t('favEmptyMsg'),
                    actionLabel: state.t('browseNow'),
                    onAction: () => goTab(context, kTabHome),
                  )
                : SingleChildScrollView(
                    padding: EdgeInsets.zero,
                    child: MfSectionHost(
                      spec: MfSectionSpec(
                        id: 'favourites_grid',
                        type: 'product_grid',
                        appearance: const MfAppearance(paddingTop: 16, paddingBottom: 24),
                        data: {
                          'columns': 2,
                          'accent': '#D62839',
                          'items': [
                            for (final p in favourites)
                              mfProductItem(p, catalog: state.catalog, images: state.images),
                          ],
                        },
                      ),
                      ctx: ctx,
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}
