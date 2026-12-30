import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_screens/meera_screens.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/catalog.dart';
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

  bool _offersRequested = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_offersRequested) return;
    _offersRequested = true;
    final state = AppScope.read(context);
    if (!state.offersLoaded) unawaited(state.refreshOffers());
  }

  void _reload() {
    final state = AppScope.read(context);
    unawaited(state.refreshOffers());
    setState(() => _future = MfScreensRepo.load('page.offers'));
  }

  Map<String, dynamic> _offerItem(MfOffer o) => <String, dynamic>{
        'code': o.code,
        'kind': o.kind,
        'value': o.value,
        'cap': o.cap,
        'min': o.min,
        'c1': o.c1,
        'c2': o.c2,
        'emoji': o.emoji,
        'title': {'bn': o.titleBn, 'en': o.titleEn},
        'desc': {'bn': o.descBn, 'en': o.descEn},
        'action': {'type': 'offers.apply', 'ref': o.code},
      };

  /// Replaces the bundled voucher items with the live coupon list when the
  /// Worker returned it (an empty live list means no offers right now).
  MfScreenSpec _withOffers(MfScreenSpec spec, List<MfOffer> offers) {
    final sections = spec.sections.map((s) {
      if (s.type != 'voucher_list') return s;
      return MfSectionSpec(
        id: s.id,
        type: s.type,
        variant: s.variant,
        appearance: s.appearance,
        seeAll: s.seeAll,
        lazy: s.lazy,
        data: {...s.data, 'items': [for (final o in offers) _offerItem(o)]},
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
        final spec = _withOffers(widget.standalone ? _withBack(raw) : raw, state.offers);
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
