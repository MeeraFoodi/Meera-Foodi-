import 'dart:async';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import 'core/state.dart';
import 'core/theme.dart';
import 'screens/login_screen.dart';
import 'screens/shell.dart';
import 'screens/splash_screen.dart';
import 'screens/status_screen.dart';

/// Makes the [RiderState] available to every widget and rebuilds dependants
/// when preferences, session, online state or the active trip change.
class AppScope extends InheritedNotifier<RiderState> {
  const AppScope({super.key, required RiderState state, required super.child}) : super(notifier: state);

  static RiderState of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AppScope>();
    assert(scope != null, 'AppScope is missing above this context');
    return scope!.notifier!;
  }

  static RiderState read(BuildContext context) {
    final element = context.getElementForInheritedWidgetOfExactType<AppScope>();
    assert(element != null, 'AppScope is missing above this context');
    return (element!.widget as AppScope).notifier!;
  }
}

enum _Stage { splash, login, status, shell }

class MeeraRiderApp extends StatefulWidget {
  const MeeraRiderApp({super.key, required this.state});

  final RiderState state;

  @override
  State<MeeraRiderApp> createState() => _MeeraRiderAppState();
}

class _MeeraRiderAppState extends State<MeeraRiderApp> {
  bool _splashDone = false;
  DateTime? _backgroundAt;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(widget.state.ensureNotificationPermissionOnLaunch());
    });
  }

  _Stage get _stage {
    final s = widget.state;
    if (!_splashDone) return _Stage.splash;
    if (s.hasSession) return _Stage.shell;
    if (s.blockCode != null) return _Stage.status;
    return _Stage.login;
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
            title: 'Meera Foodi Rider',
            debugShowCheckedModeBanner: false,
            theme: RiderTheme.light(),
            darkTheme: RiderTheme.dark(),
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
                _Stage.shell => ShellScreen(
                    key: const ValueKey('shell'),
                    onPaused: (at) => _backgroundAt = at,
                    onResumed: (at) {
                      final bg = _backgroundAt;
                      _backgroundAt = null;
                      // Coming back after a while: resync profile and, when
                      // online, restart GPS in case Android paused the stream.
                      if (bg != null && at.difference(bg) > const Duration(seconds: 20) && state.hasSession) {
                        state.refreshMe(silent: true).catchError((_) => false);
                        if (state.online || state.active != null) {
                          state.tracker.stop();
                          state.tracker.start();
                        }
                      }
                    },
                  ),
              },
            ),
          );
        },
      ),
    );
  }
}
