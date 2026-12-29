// Renders every screen at phone sizes in Bangla and English and fails on any
// layout exception (RenderFlex overflow, unbounded constraints, …). This is
// the device-free guard for "text is cut off" and "section renders blank"
// regressions.

import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show DiagnosticsDebugCreator;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:meera_customer/app.dart';
import 'package:meera_customer/core/api.dart';
import 'package:meera_customer/core/app_state.dart';
import 'package:meera_customer/core/catalog.dart';
import 'package:meera_customer/core/images.dart';
import 'package:meera_customer/screens/about_screen.dart';
import 'package:meera_customer/screens/auth_screen.dart';
import 'package:meera_customer/screens/cart_tab.dart';
import 'package:meera_customer/screens/favourites_screen.dart';
import 'package:meera_customer/screens/home_tab.dart';
import 'package:meera_customer/screens/location_screen.dart';
import 'package:meera_customer/screens/messages_screen.dart';
import 'package:meera_customer/screens/module_screen.dart';
import 'package:meera_customer/screens/offers_tab.dart';
import 'package:meera_customer/screens/onboarding_screen.dart';
import 'package:meera_customer/screens/orders_tab.dart';
import 'package:meera_customer/screens/parcel_screen.dart';
import 'package:meera_customer/screens/product_screen.dart';
import 'package:meera_customer/screens/profile_tab.dart';
import 'package:meera_customer/screens/ride_screen.dart';
import 'package:meera_customer/screens/search_screen.dart';
import 'package:meera_customer/screens/shell.dart';
import 'package:meera_customer/screens/store_screen.dart';
import 'package:meera_customer/screens/support_screen.dart';
import 'package:meera_customer/screens/wallet_screen.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Fake Worker: route estimates with a short geometry, config with Google on.
http.Client _fakeClient() => MockClient((req) async {
      final p = req.url.path;
      if (p == '/v1/config') {
        return http.Response(
          jsonEncode({
            'ok': true,
            'capabilities': {'sms': true, 'email': true, 'google': true},
            'google': {'enabled': true, 'clientId': 'test.apps.googleusercontent.com'},
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      if (p == '/v1/route') {
        return http.Response(
          jsonEncode({
            'ok': true,
            'distanceM': 9460,
            'durationS': 647,
            'provider': 'osrm',
            'geometry': [
              [23.7461, 90.3742],
              [23.76, 90.39],
              [23.7925, 90.4078],
            ],
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      return http.Response(jsonEncode({'ok': false, 'error': 'not_found'}), 404);
    });

Future<AppState> _state({required bool bn, bool withArea = true, bool loggedIn = false}) async {
  SharedPreferences.setMockInitialValues({
    'mf.onboarded': true,
    'mf.lang': bn ? 'bn' : 'en',
    if (withArea) 'mf.area': 'dhanmondi',
    if (loggedIn) 'mf.session': jsonEncode({'name': 'Test User', 'contact': '+8801712345678', 'provider': 'sms'}),
  });
  final prefs = await SharedPreferences.getInstance();
  final catalog = MfCatalog.fromJson(jsonDecode(File('assets/data/catalog.json').readAsStringSync()) as Map<String, dynamic>);
  final images = MfImages.fromJson(jsonDecode(File('assets/data/images.json').readAsStringSync()) as Map<String, dynamic>);
  return AppState(prefs: prefs, catalog: catalog, api: MeeraApi(client: _fakeClient()), images: images);
}

Widget _app(AppState state, Widget child) => AppScope(
      state: state,
      child: MaterialApp(
        theme: MfTheme.light(),
        darkTheme: MfTheme.dark(),
        debugShowCheckedModeBanner: false,
        home: child,
      ),
    );

const _sizes = <String, Size>{
  'small-360': Size(360, 740),
  'narrow-320': Size(320, 640),
};

/// Pumps [build] in bn + en at every phone size and asserts no exception.
void _screen(String name, Widget Function(AppState state) build, {bool loggedIn = false, bool withArea = true}) {
  for (final entry in _sizes.entries) {
    for (final bn in const [true, false]) {
      testWidgets('$name renders (${entry.key}, ${bn ? 'bn' : 'en'})', (tester) async {
        tester.view.physicalSize = entry.value;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);
        final errors = <FlutterErrorDetails>[];
        final previous = FlutterError.onError;
        FlutterError.onError = (details) => errors.add(details);
        final state = await _state(bn: bn, loggedIn: loggedIn, withArea: withArea);
        await tester.pumpWidget(_app(state, build(state)));
        for (var i = 0; i < 8; i++) {
          await tester.pump(const Duration(milliseconds: 120));
        }
        final scrollables = find.byType(Scrollable);
        if (scrollables.evaluate().isNotEmpty) {
          await tester.drag(scrollables.first, const Offset(0, -2400), warnIfMissed: false);
          for (var i = 0; i < 4; i++) {
            await tester.pump(const Duration(milliseconds: 120));
          }
        }
        FlutterError.onError = previous;
        tester.takeException();
        if (errors.isNotEmpty) {
          final buf = StringBuffer('$name: ${errors.length} layout error(s)\n');
          final seen = <String>{};
          for (final e in errors) {
            final msg = e.exceptionAsString().split('\n').first.trim();
            var where = '?';
            final info = e.informationCollector?.call() ?? const <DiagnosticsNode>[];
            final creators = info.whereType<DiagnosticsDebugCreator>().toList();
            if (creators.isNotEmpty) {
              final nodes = debugTransformDebugCreator(creators);
              where = nodes
                  .map((n) => n.toStringDeep(wrapWidth: 100000))
                  .join(' ')
                  .replaceAll(RegExp(r'\s+'), ' ')
                  .replaceAll('The relevant error-causing widget was:', '')
                  .replaceAll(RegExp(r'file:///.*?/apps/flutter/'), '')
                  .trim();
            }
            final sig = '$msg @ $where';
            if (seen.add(sig)) buf.writeln('  - $sig');
          }
          fail(buf.toString());
        }
      });
    }
  }
}

void main() {
  _screen('OnboardingScreen', (s) => OnboardingScreen(onDone: () {}));
  _screen('LocationScreen', (s) => LocationScreen(onDone: () {}), withArea: false);
  _screen('AuthScreen', (s) => AuthScreen(onDone: () {}));
  _screen('ShellScreen/Home', (s) => ShellScreen(onRequireAuth: () {}));
  _screen('HomeTab', (s) => const Scaffold(body: HomeTab()));
  _screen('OffersScreen', (s) => const Scaffold(body: OffersScreen(standalone: true)));
  _screen('CartTab', (s) => Scaffold(body: CartTab(onRequireAuth: () {})));
  _screen('OrdersTab', (s) => const Scaffold(body: OrdersTab()));
  _screen('ProfileTab guest', (s) => Scaffold(body: ProfileTab(onRequireAuth: () {})));
  _screen('ProfileTab logged-in', (s) => Scaffold(body: ProfileTab(onRequireAuth: () {})), loggedIn: true);
  _screen('ModuleScreen food', (s) => const ModuleScreen(module: 'food', service: 'food'));
  _screen('ModuleScreen grocery', (s) => const ModuleScreen(module: 'grocery', service: 'grocery'));
  _screen('ModuleScreen shops', (s) => const ModuleScreen(module: 'shops', service: 'shop'));
  _screen('RideScreen', (s) => const RideScreen());
  _screen('ParcelScreen', (s) => const ParcelScreen());
  _screen('WalletScreen', (s) => const WalletScreen());
  _screen('FavouritesScreen', (s) => const FavouritesScreen());
  _screen('MessagesScreen', (s) => const MessagesScreen());
  _screen('SupportScreen', (s) => const SupportScreen());
  _screen('AboutScreen', (s) => const AboutScreen());
  _screen('SearchScreen', (s) => const SearchScreen(initialQuery: 'biryani'));
  _screen('StoreScreen', (s) => StoreScreen(storeId: s.catalog.stores.first.id));
  _screen('ProductScreen', (s) => ProductScreen(productId: s.catalog.products.first.id));

  testWidgets('RideScreen shows vehicle cards (regression: blank vehicle row)', (tester) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final state = await _state(bn: true);
    await tester.pumpWidget(_app(state, const RideScreen()));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(tester.takeException(), isNull);
    for (final v in state.catalog.vehicles) {
      expect(find.text(v.bn), findsOneWidget, reason: 'vehicle ${v.id} card missing');
    }
  });
}
