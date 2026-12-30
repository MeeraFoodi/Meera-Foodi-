import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import 'core/state.dart';
import 'core/theme.dart';
import 'core/workspace.dart';
import 'screens/login_screen.dart';
import 'screens/shell.dart';
import 'screens/splash_screen.dart';
import 'screens/status_screen.dart';

/// Makes the [MerchantState] available to every widget and rebuilds dependants
/// when preferences, session or application status change.
class AppScope extends InheritedNotifier<MerchantState> {
  const AppScope({super.key, required MerchantState state, required super.child}) : super(notifier: state);

  static MerchantState of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AppScope>();
    assert(scope != null, 'AppScope is missing above this context');
    return scope!.notifier!;
  }

  static MerchantState read(BuildContext context) {
    final element = context.getElementForInheritedWidgetOfExactType<AppScope>();
    assert(element != null, 'AppScope is missing above this context');
    return (element!.widget as AppScope).notifier!;
  }
}

/// Provides the live [MerchantWorkspace] (store, orders, products, earnings)
/// to the tabs and their child widgets.
class WorkspaceScope extends InheritedNotifier<MerchantWorkspace> {
  const WorkspaceScope({super.key, required MerchantWorkspace workspace, required super.child}) : super(notifier: workspace);

  static MerchantWorkspace of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<WorkspaceScope>();
    assert(scope != null, 'WorkspaceScope is missing above this context');
    return scope!.notifier!;
  }
}

enum _Stage { splash, login, status, shell }

class MeeraMerchantApp extends StatefulWidget {
  const MeeraMerchantApp({super.key, required this.state});

  final MerchantState state;

  @override
  State<MeeraMerchantApp> createState() => _MeeraMerchantAppState();
}

class _MeeraMerchantAppState extends State<MeeraMerchantApp> with WidgetsBindingObserver {
  bool _splashDone = false;
  DateTime? _backgroundAt;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(widget.state.loadFees());
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) {
      _backgroundAt ??= DateTime.now();
    } else if (state == AppLifecycleState.resumed) {
      final bg = _backgroundAt;
      _backgroundAt = null;
      if (bg != null && DateTime.now().difference(bg) > const Duration(seconds: 20) && widget.state.hasSession) {
        widget.state.refreshMe(silent: true).catchError((_) => false);
      }
    }
  }

  _Stage get _stage {
    final s = widget.state;
    if (!_splashDone) return _Stage.splash;
    if (!s.hasSession) return _Stage.login;
    // Approval gate: only an approved application opens the dashboard. Every
    // other state (pending / needs_info / rejected / unknown) stays on status.
    if (!s.isApproved) return _Stage.status;
    return _Stage.shell;
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.state;
    return AppScope(
      state: state,
      child: AnimatedBuilder(
        animation: state,
        builder: (context, _) {
          final mode = switch (state.themeCode) {
            'dark' => ThemeMode.dark,
            'light' => ThemeMode.light,
            _ => ThemeMode.system,
          };
          final stage = _stage;
          return MaterialApp(
            title: 'Meera Foodi Merchant',
            debugShowCheckedModeBanner: false,
            theme: MerchantTheme.light(),
            darkTheme: MerchantTheme.dark(),
            themeMode: mode,
            builder: (context, child) => MediaQuery.withClampedTextScaling(
              minScaleFactor: 0.9,
              maxScaleFactor: 1.2,
              child: child ?? const SizedBox.shrink(),
            ),
            home: AnimatedSwitcher(
              duration: MfDurations.slow,
              switchInCurve: Curves.easeOutCubic,
              switchOutCurve: Curves.easeInCubic,
              child: switch (stage) {
                _Stage.splash => SplashScreen(
                    key: const ValueKey('splash'),
                    onDone: () {
                      if (!mounted) return;
                      setState(() => _splashDone = true);
                    },
                  ),
                _Stage.login => const LoginScreen(key: ValueKey('login')),
                _Stage.status => const StatusScreen(key: ValueKey('status')),
                _Stage.shell => const ShellScreen(key: ValueKey('shell')),
              },
            ),
          );
        },
      ),
    );
  }
}
