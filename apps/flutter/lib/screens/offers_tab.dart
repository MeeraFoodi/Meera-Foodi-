import 'package:flutter/material.dart';
import 'package:meera_screens/meera_screens.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/screens_repo.dart';
import '../core/ui.dart';

/// Offers tab: renders `assets/screens/page.offers.json` (coupon tickets).
/// When [standalone] is true the header keeps its back arrow so the page can
/// also be pushed as a route.
class OffersScreen extends StatefulWidget {
  const OffersScreen({super.key, this.standalone = false});

  final bool standalone;

  @override
  State<OffersScreen> createState() => _OffersScreenState();
}

class _OffersScreenState extends State<OffersScreen> {
  late Future<MfScreenSpec> _future;

  @override
  void initState() {
    super.initState();
    _future = MfScreensRepo.load('page.offers');
  }

  void _reload() {
    setState(() => _future = MfScreensRepo.load('page.offers'));
  }

  MfScreenSpec _withBack(MfScreenSpec spec) {
    final sections = spec.sections.map((s) {
      if (s.type != 'header_search') return s;
      return MfSectionSpec(
        id: s.id,
        type: s.type,
        variant: s.variant,
        appearance: s.appearance,
        seeAll: s.seeAll,
        lazy: s.lazy,
        data: {...s.data, 'show_back': true},
      );
    }).toList(growable: false);
    return MfScreenSpec(
      screen: spec.screen,
      version: spec.version,
      schema: spec.schema,
      preview: spec.preview,
      sections: sections,
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return FutureBuilder<MfScreenSpec>(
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
        final raw = snapshot.data;
        if (raw == null) {
          return const SafeArea(child: MfListSkeleton(count: 3));
        }
        final spec = widget.standalone ? _withBack(raw) : raw;
        final ctx = mfSectionContext(context);
        return SingleChildScrollView(
          padding: EdgeInsets.zero,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MfScreenBody(spec: spec, ctx: ctx),
              const SizedBox(height: 12),
            ],
          ),
        );
      },
    );
  }
}
