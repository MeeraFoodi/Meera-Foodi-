import 'package:flutter/material.dart';
import 'package:meera_screens/meera_screens.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/screens_repo.dart';
import '../core/ui.dart';

/// Home tab: renders `assets/screens/home.json` section by section.
///
/// Every tile, banner, product card and store row comes from the bundled
/// definition, so the layout can later be driven by a remote feed without
/// shipping a new APK.
class HomeTab extends StatefulWidget {
  const HomeTab({super.key});

  @override
  State<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<HomeTab> {
  late Future<MfScreenSpec> _future;

  @override
  void initState() {
    super.initState();
    _future = MfScreensRepo.load('home');
  }

  void _reload() {
    MfScreensRepo.clear();
    setState(() => _future = MfScreensRepo.load('home'));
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
        final spec = snapshot.data;
        if (spec == null) return const MfHomeSkeleton();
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
