import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:meera_customer/app.dart';
import 'package:meera_customer/core/api.dart';
import 'package:meera_customer/core/app_state.dart';
import 'package:meera_customer/core/catalog.dart';
import 'package:meera_customer/core/geo.dart';
import 'package:meera_customer/core/google_auth.dart';
import 'package:meera_customer/core/place.dart';
import 'package:meera_customer/core/images.dart';
import 'package:meera_customer/widgets/area_picker.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  final catalog = MfCatalog.fromJson(jsonDecode(File('assets/data/catalog.json').readAsStringSync()) as Map<String, dynamic>);

  test('Bangladesh guard accepts any point in the country and rejects outside', () {
    expect(mfInsideBangladesh(23.7806, 90.4000), isTrue); // Dhaka
    expect(mfInsideBangladesh(22.3569, 91.7832), isTrue); // Chattogram
    expect(mfInsideBangladesh(24.8949, 91.8687), isTrue); // Sylhet
    expect(mfInsideBangladesh(21.4272, 92.0058), isTrue); // Cox's Bazar
    // The client guard is a coarse national box; the Worker additionally
    // filters every geocoder row by countrycode == BD.
    expect(mfInsideBangladesh(28.6139, 77.2090), isFalse); // Delhi
    expect(mfInsideBangladesh(27.4728, 89.6390), isFalse); // Thimphu
    expect(mfInsideBangladesh(51.5074, -0.1278), isFalse); // London
  });

  test('MfPlace parses geocoder JSON, strips title from label, compares points', () {
    final p = MfPlace.fromJson({
      'id': 'W24448713',
      'name': 'Bashundhara City',
      'label': 'Bashundhara City, Panthapath, Bangla Motor, Dhaka',
      'lat': 23.751142,
      'lng': 90.390641,
      'kind': 'mall',
    });
    expect(p.title(catalog, isBn: false), 'Bashundhara City');
    expect(p.subtitle(catalog, isBn: false), 'Panthapath, Bangla Motor, Dhaka');
    expect(p.samePoint(MfPlace.fromJson(p.toJson())), isTrue);
    expect(p.samePoint(const MfPlace(name: 'Other', label: 'Other', lat: 23.7925, lng: 90.4078)), isFalse);

    final area = catalog.area('dhanmondi')!;
    final a = MfPlace.fromArea(area, isBn: false);
    expect(a.isArea, isTrue);
    expect(a.title(catalog, isBn: false), area.en);
    expect(a.title(catalog, isBn: true), area.bn);
    expect(a.subtitle(catalog, isBn: false), isEmpty);
    // Area places follow the current language even if created earlier.
    expect(MfPlace.fromArea(area, isBn: true).title(catalog, isBn: true), area.bn);
  });

  test('parsePlaces drops malformed rows and zero coordinates', () {
    final list = MeeraApi.parsePlaces([
      {'name': 'A', 'label': 'A, Dhaka', 'lat': 23.7, 'lng': 90.4, 'kind': 'place'},
      {'name': 'B', 'label': '', 'lat': 23.7, 'lng': 90.4},
      {'name': 'C', 'label': 'C', 'lat': 0, 'lng': 0},
      'junk',
      null,
      {'name': 'D', 'label': 'D, Sylhet', 'lat': 24.89, 'lng': 91.86},
    ]);
    expect(list.map((p) => p.name).toList(), ['A', 'D']);
    expect(MeeraApi.parsePlaces(null), isEmpty);
  });

  test('mfMergePlaces keeps bundled areas first and drops duplicate points/labels', () {
    final merged = mfMergePlaces(
      [const MfPlace(name: 'Dhanmondi', label: 'Dhanmondi', lat: 23.7461, lng: 90.3742, kind: 'area', areaId: 'dhanmondi', source: 'area')],
      [
        const MfPlace(name: 'Dhanmondi', label: 'Dhanmondi, Dhaka', lat: 23.7462, lng: 90.3743, kind: 'quarter'),
        const MfPlace(name: 'Bashundhara City', label: 'Bashundhara City, Panthapath, Dhaka', lat: 23.7511, lng: 90.3906, kind: 'mall'),
      ],
    );
    expect(merged.length, 2);
    expect(merged.first.isArea, isTrue);
    expect(merged.last.name, 'Bashundhara City');
  });

  test('setArea saves a searched place outside the bundled area as home/start place', () async {
    SharedPreferences.setMockInitialValues({'mf.lang': 'en'});
    final prefs = await SharedPreferences.getInstance();
    final images = MfImages.fromJson(jsonDecode(File('assets/data/images.json').readAsStringSync()) as Map<String, dynamic>);
    final state = AppState(
      prefs: prefs,
      catalog: catalog,
      images: images,
      api: MeeraApi(client: MockClient((_) async => http.Response('{"ok":false,"error":"not_found"}', 404))),
    );
    const place = MfPlace(
      name: 'GEC Circle',
      label: 'GEC Circle, O. R. Nizam Road, Chattogram',
      lat: 22.3596,
      lng: 91.8210,
      kind: 'bus_stop',
      areaId: 'dhanmondi',
      source: 'search',
    );
    await state.setArea('dhanmondi', 'House 5, Road 2', lat: place.lat, lng: place.lng, place: place);
    expect(state.areaId, 'dhanmondi');
    expect(state.homePlace?.name, 'GEC Circle');
    expect(state.areaLabel, 'GEC Circle');
    expect(state.startPlace?.lat, place.lat);
    expect(state.displayAddress, 'GEC Circle, O. R. Nizam Road, Chattogram, House 5, Road 2');

    // Picking a bundled area clears the saved searched place.
    await state.setArea('gulshan', '');
    expect(state.homePlace, isNull);
    expect(state.startPlace?.isArea, isTrue);
    expect(state.startPlace?.areaId, 'gulshan');
    expect(state.displayAddress, catalog.area('gulshan')!.en);
  });

  test('GoogleAuthFlow reports notConfigured without opening a browser', () async {
    final api = MeeraApi(
      client: MockClient((req) async => http.Response(
            jsonEncode({'ok': true, 'capabilities': {'google': false}, 'google': {'enabled': false}}),
            200,
            headers: {'content-type': 'application/json'},
          )),
    );
    final res = await GoogleAuthFlow(api).signIn();
    expect(res.outcome, GoogleAuthOutcome.notConfigured);
  });

  testWidgets('pickMfPlace searches Bangladesh-wide places and returns the picked one', (tester) async {
    SharedPreferences.setMockInitialValues({'mf.lang': 'en', 'mf.area': 'dhanmondi'});
    final prefs = await SharedPreferences.getInstance();
    final images = MfImages.fromJson(jsonDecode(File('assets/data/images.json').readAsStringSync()) as Map<String, dynamic>);
    final api = MeeraApi(
      client: MockClient((req) async {
        if (req.url.path == '/v1/geocode') {
          return http.Response(
            jsonEncode({
              'ok': true,
              'provider': 'photon',
              'results': [
                {
                  'id': 'W24448713',
                  'name': 'Bashundhara City',
                  'label': 'Bashundhara City, Panthapath, Dhaka',
                  'lat': 23.751142,
                  'lng': 90.390641,
                  'kind': 'mall',
                },
              ],
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{"ok":false,"error":"not_found"}', 404);
      }),
    );
    final state = AppState(prefs: prefs, catalog: catalog, api: api, images: images);
    MfPlace? picked;
    await tester.pumpWidget(
      AppScope(
        state: state,
        child: MaterialApp(
          theme: MfTheme.light(),
          home: Builder(
            builder: (context) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () async {
                    picked = await pickMfPlace(context);
                  },
                  child: const Text('open picker'),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open picker'));
    await tester.pumpAndSettle();
    expect(find.text('Select a place'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'bashundhara');
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();
    expect(find.text('Bashundhara City'), findsOneWidget);
    expect(find.text('Panthapath, Dhaka'), findsOneWidget);
    await tester.tap(find.text('Bashundhara City'));
    await tester.pumpAndSettle();
    expect(picked?.name, 'Bashundhara City');
    expect(picked?.lat, 23.751142);
  });
}
