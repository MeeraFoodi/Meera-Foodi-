import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import 'core/app_state.dart';
import 'screens/auth_screen.dart';
import 'screens/location_screen.dart';
import 'screens/onboarding_screen.dart';
import 'screens/shell.dart';
import 'screens/splash_screen.dart';

/// Makes the [AppState] available to every widget and rebuilds dependants when
/// preferences, session, cart or favourites change.
class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);

  static AppState of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AppScope>();
    assert(scope != null, 'AppScope is missing above this context');
    return scope!.notifier!;
  }

  /// Reads the state without subscribing the caller to rebuilds.
  static AppState read(BuildContext context) {
    final element = context.getElementForInheritedWidgetOfExactType<AppScope>();
    assert(element != null, 'AppScope is missing above this context');
    return (element!.widget as AppScope).notifier!;
  }
}

enum _FlowStage { splash, onboarding, location, auth, shell }

class MeeraApp extends StatefulWidget {
  const MeeraApp({super.key, required this.state});

  final AppState state;

  @override
  State<MeeraApp> createState() => _MeeraAppState();
}

class _MeeraAppState extends State<MeeraApp> with WidgetsBindingObserver {
  _FlowStage _stage = _FlowStage.splash;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(widget.state.ensureNotificationPermissionOnLaunch());
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) unawaited(widget.state.handleAppResume());
  }

  _FlowStage _nextAfterSplash() {
    final s = widget.state;
    if (!s.onboarded) return _FlowStage.onboarding;
    if (s.area == null) return _FlowStage.location;
    if (s.session == null) return _FlowStage.auth;
    return _FlowStage.shell;
  }

  void _go(_FlowStage stage) {
    if (!mounted) return;
    setState(() => _stage = stage);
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
          return MaterialApp(
            title: 'Meera Foodi',
            debugShowCheckedModeBanner: false,
            theme: MfTheme.light(),
            darkTheme: MfTheme.dark(),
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
              child: switch (_stage) {
                _FlowStage.splash => SplashScreen(
                    key: const ValueKey('splash'),
                    onDone: () => _go(_nextAfterSplash()),
                  ),
                _FlowStage.onboarding => OnboardingScreen(
                    key: const ValueKey('onboarding'),
                    onDone: () {
                      state.completeOnboarding();
                      _go(_FlowStage.location);
                    },
                  ),
                _FlowStage.location => LocationScreen(
                    key: const ValueKey('location'),
                    onDone: () => _go(state.session == null ? _FlowStage.auth : _FlowStage.shell),
                  ),
                _FlowStage.auth => AuthScreen(
                    key: const ValueKey('auth'),
                    onDone: () => _go(_FlowStage.shell),
                  ),
                _FlowStage.shell => ShellScreen(key: const ValueKey('shell'), onRequireAuth: () => _go(_FlowStage.auth)),
              },
            ),
          );
        },
      ),
    );
  }
}
