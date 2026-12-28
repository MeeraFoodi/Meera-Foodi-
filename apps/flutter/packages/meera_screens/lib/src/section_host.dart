import 'package:flutter/material.dart';

import 'context.dart';
import 'models.dart';
import 'sections/headers.dart';
import 'sections/home_sections.dart';
import 'sections/rails.dart';
import 'sections/vouchers.dart';

/// Dispatches one [MfSectionSpec] to its renderer.
///
/// Unknown section types render nothing so newer server definitions stay
/// forward compatible with older app builds.
class MfSectionHost extends StatelessWidget {
  const MfSectionHost({super.key, required this.spec, required this.ctx});

  final MfSectionSpec spec;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    switch (spec.type) {
      case 'header_search':
        return MfHeaderSearchSection(spec: spec, ctx: ctx);
      case 'module_tiles':
        return MfModuleTilesSection(spec: spec, ctx: ctx);
      case 'banner_rail':
        return MfBannerRailSection(spec: spec, ctx: ctx);
      case 'category_grid':
        return MfCategoryGridSection(spec: spec, ctx: ctx);
      case 'promo_block':
        return MfPromoBlockSection(spec: spec, ctx: ctx);
      case 'product_rail':
        return MfProductRailSection(spec: spec, ctx: ctx);
      case 'product_grid':
        return MfProductGridSection(spec: spec, ctx: ctx);
      case 'store_list':
        return MfStoreListSection(spec: spec, ctx: ctx);
      case 'voucher_list':
        return MfVoucherListSection(spec: spec, ctx: ctx);
      default:
        return const SizedBox.shrink();
    }
  }
}

/// Renders all sections of a screen definition in order.
class MfScreenBody extends StatelessWidget {
  const MfScreenBody({super.key, required this.spec, required this.ctx, this.footer});

  final MfScreenSpec spec;
  final MfSectionContext ctx;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final section in spec.sections) MfSectionHost(spec: section, ctx: ctx),
        if (footer != null) footer!,
      ],
    );
  }
}
