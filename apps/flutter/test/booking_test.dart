import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:meera_customer/app.dart';
import 'package:meera_customer/core/api.dart';
import 'package:meera_customer/core/app_state.dart';
import 'package:meera_customer/core/booking.dart';
import 'package:meera_customer/core/catalog.dart';
import 'package:meera_customer/core/images.dart';
import 'package:meera_customer/core/track_route.dart';
import 'package:meera_customer/screens/booking_track_screen.dart';
import 'package:meera_customer/widgets/booking_parts.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> _bookingJson({String status = 'accepted', Map<String, dynamic>? rating, bool withRider = true}) => {
      'id': 'RD-1A2B3C4D5E',
      'kind': 'ride',
      'service': 'bike',
      'status': status,
      'payment': 'cash',
      'pickup': {'name': 'Dhanmondi 27', 'label': 'Dhanmondi 27, Dhaka', 'lat': 23.7461, 'lng': 90.3742},
      'drop': {'name': 'Gulshan 2', 'label': 'Gulshan 2, Dhaka', 'lat': 23.7925, 'lng': 90.4078},
      'distanceM': 6200,
      'durationS': 900,
      'km': 6.2,
      'fare': 125,
      'pickupOtp': '4821',
      'customer': {'name': 'Rahim Uddin', 'phone': '+8801812345678'},
      'note': '',
      'createdAt': 1798500000000,
      'updatedAt': 1798500100000,
      'expiresAt': 1798500120000,
      'rider': withRider
          ? {
              'id': 'R-ABC123',
              'name': 'Karim Mia',
              'phone': '+8801712345678',
              'vehicleType': 'bike',
              'vehicleModel': 'Bajaj Pulsar 150',
              'vehicleReg': 'Dhaka Metro-HA-12-3456',
              'rating': 4.8,
              'trips': 120,
            }
          : null,
      'riderLocation': withRider
          ? {'lat': 23.7500, 'lng': 90.3800, 'heading': 45, 'speed': 20, 'at': 1798500105000, 'ageMs': 12000, 'stale': false}
          : null,
      if (rating != null) 'rating': rating,
    };

Future<AppState> _state(http.Client client, {Map<String, Object> prefs = const {}}) async {
  SharedPreferences.setMockInitialValues({
    'mf.onboarded': true,
    'mf.lang': 'bn',
    'mf.area': 'dhanmondi',
    ...prefs,
  });
  final p = await SharedPreferences.getInstance();
  final catalog = MfCatalog.fromJson(jsonDecode(File('assets/data/catalog.json').readAsStringSync()) as Map<String, dynamic>);
  final images = MfImages.fromJson(jsonDecode(File('assets/data/images.json').readAsStringSync()) as Map<String, dynamic>);
  return AppState(prefs: p, catalog: catalog, api: MeeraApi(client: client), images: images);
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

void main() {
  test('normalises Bangladeshi mobile numbers', () {
    expect(mfNormalizeBdPhone('01712345678'), '+8801712345678');
    expect(mfNormalizeBdPhone('+880 1712-345678'), '+8801712345678');
    expect(mfNormalizeBdPhone('8801812345678'), '+8801812345678');
    expect(mfNormalizeBdPhone('0171234567'), isNull);
    expect(mfNormalizeBdPhone('01212345678'), isNull);
    expect(mfNormalizeBdPhone('abc'), isNull);
  });

  test('MfBooking round-trips through JSON and tracks active flags', () {
    final b = MfBooking.fromJson(_bookingJson());
    expect(b.id, 'RD-1A2B3C4D5E');
    expect(b.isActive, isTrue);
    expect(b.needsPickupOtp, isTrue);
    expect(b.rider?.name, 'Karim Mia');
    expect(b.riderLocation?.lat, 23.75);
    final again = MfBooking.fromJson(b.toJson());
    expect(again.id, b.id);
    expect(again.status, 'accepted');
    expect(again.pickup.name, 'Dhanmondi 27');
    expect(again.customerPhone, '+8801812345678');
    expect(again.rider?.vehicleReg, 'Dhaka Metro-HA-12-3456');
    expect(again.riderLocation?.heading, 45);
    expect(MfBooking.fromJson(_bookingJson(status: 'completed')).isActive, isFalse);
    expect(MfBooking.fromJson(_bookingJson(status: 'expired')).canCancel, isFalse);
  });

  test('tracking route picks rider->pickup only after accept with a rider fix and refreshes on movement', () {
    expect(customerRouteStage(status: 'searching', hasRiderPoint: true), CustomerRouteStage.trip);
    expect(customerRouteStage(status: 'accepted', hasRiderPoint: false), CustomerRouteStage.trip);
    expect(customerRouteStage(status: 'accepted', hasRiderPoint: true), CustomerRouteStage.toPickup);
    expect(customerRouteStage(status: 'arrived', hasRiderPoint: true), CustomerRouteStage.toDrop);
    expect(customerRouteStage(status: 'in_progress', hasRiderPoint: true), CustomerRouteStage.toDrop);
    expect(customerRouteStage(status: 'completed', hasRiderPoint: false), CustomerRouteStage.trip);

    // Dhanmondi 27 -> Gulshan 2 is roughly 5.5 km crow-flies.
    final d = trackHaversineMeters(23.7461, 90.3742, 23.7925, 90.4078);
    expect(d, greaterThan(5000));
    expect(d, lessThan(6500));

    final t0 = DateTime(2026, 1, 1, 12);
    expect(
      trackShouldRefreshRoute(lastLat: null, lastLng: null, lat: 23.7461, lng: 90.3742, lastAt: null, now: t0),
      isTrue,
    );
    expect(
      trackShouldRefreshRoute(lastLat: 23.7461, lastLng: 90.3742, lat: 23.7461, lng: 90.3742, lastAt: t0, now: t0.add(const Duration(seconds: 5))),
      isFalse,
    );
    expect(
      trackShouldRefreshRoute(lastLat: 23.7461, lastLng: 90.3742, lat: 23.7461, lng: 90.3742, lastAt: t0, now: t0.add(const Duration(seconds: 16))),
      isTrue,
      reason: 'refetch after the max age even while standing still',
    );
    expect(
      trackShouldRefreshRoute(lastLat: 23.7461, lastLng: 90.3742, lat: 23.7471, lng: 90.3742, lastAt: t0, now: t0.add(const Duration(seconds: 4))),
      isTrue,
      reason: 'refetch after moving ~110 m',
    );

    final fb = trackFallbackEstimate(straightM: 800, kind: 'ride', service: 'bike');
    expect(fb.distanceM, 1000);
    expect(fb.durationS, closeTo(210, 1));

    expect(trackTelUri('+880 1712-345678')?.toString(), 'tel:+8801712345678');
    expect(trackTelUri('12'), isNull);
    expect(trackTelUri(''), isNull);
  });

  testWidgets('booking confirm sheet validates fields and returns the contact', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({
      'mf.onboarded': true,
      'mf.lang': 'en',
      'mf.area': 'dhanmondi',
      'mf.session': jsonEncode({'name': 'Test User', 'contact': '+8801712345678', 'provider': 'sms'}),
    });
    final p = await SharedPreferences.getInstance();
    final catalog = MfCatalog.fromJson(jsonDecode(File('assets/data/catalog.json').readAsStringSync()) as Map<String, dynamic>);
    final state = AppState(prefs: p, catalog: catalog, api: MeeraApi(client: MockClient((_) async => http.Response('{}', 500))));
    MfBookingContact? result;
    await tester.pumpWidget(_app(
      state,
      Scaffold(
        body: Builder(
          builder: (ctx) => Center(
            child: ElevatedButton(
              onPressed: () async {
                result = await showMfBookingConfirmSheet(
                  ctx,
                  kind: 'parcel',
                  serviceLabel: 'Document',
                  pickupText: 'Dhanmondi 27',
                  dropText: 'Gulshan 2',
                  fareText: '৳115',
                  metaText: '3.2 km · 12 min',
                  accent: MfColors.parcel,
                );
              },
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    // Prefilled from the signed-in session.
    expect(find.text('Test User'), findsOneWidget);
    expect(find.text('+8801712345678'), findsOneWidget);
    // Parcel note is required.
    await tester.ensureVisible(find.text('Confirm'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Confirm'));
    await tester.pumpAndSettle();
    expect(find.text('Briefly describe what is in the parcel.'), findsOneWidget);
    expect(result, isNull);
    await tester.enterText(find.byType(TextFormField).last, 'Two lunch boxes');
    await tester.ensureVisible(find.text('Confirm'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Confirm'));
    await tester.pumpAndSettle();
    expect(result, isNotNull);
    expect(result!.name, 'Test User');
    expect(result!.phone, '+8801712345678');
    expect(result!.note, 'Two lunch boxes');
  });

  testWidgets('BookingTrackScreen shows live rider, pickup PIN and cancels the booking', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    var current = _bookingJson();
    final calls = <String>[];
    final client = MockClient((req) async {
      calls.add('${req.method} ${req.url.path}');
      final p = req.url.path;
      if (p == '/v1/route') {
        return http.Response(
          jsonEncode({
            'ok': true,
            'distanceM': 6200,
            'durationS': 900,
            'provider': 'osrm',
            'geometry': [
              [23.7461, 90.3742],
              [23.77, 90.39],
              [23.7925, 90.4078],
            ],
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      }
      if (p == '/v1/bookings/RD-1A2B3C4D5E/cancel') {
        current = _bookingJson(status: 'cancelled', withRider: false);
        current['cancelBy'] = 'customer';
        return http.Response(jsonEncode({'ok': true, 'booking': current}), 200, headers: {'content-type': 'application/json'});
      }
      if (p == '/v1/bookings/RD-1A2B3C4D5E') {
        return http.Response(jsonEncode({'ok': true, 'booking': current}), 200, headers: {'content-type': 'application/json'});
      }
      return http.Response(jsonEncode({'ok': false, 'error': 'not_found'}), 404);
    });
    final state = await _state(client, prefs: {
      'mf.booking.active.ride': 'RD-1A2B3C4D5E',
      'mf.bookings': jsonEncode([_bookingJson()]),
    });
    await tester.pumpWidget(_app(state, const BookingTrackScreen(bookingId: 'RD-1A2B3C4D5E', kind: 'ride')));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('রাইডার আপনার কাছে যাচ্ছে'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Karim Mia'), 200, scrollable: find.byType(Scrollable).first);
    await tester.pump();
    expect(find.text('Karim Mia'), findsOneWidget);
    // After accept the customer sees the rider's live pickup ETA route + phone.
    expect(find.textContaining('রাইডার পৌঁছাবে'), findsWidgets);
    expect(find.textContaining('১৭'), findsWidgets);
    // Pickup PIN is shown as four digit boxes.
    await tester.scrollUntilVisible(find.text('পিকআপ পিন'), -200, scrollable: find.byType(Scrollable).first);
    await tester.pump();
    expect(find.text('৪'), findsOneWidget);
    expect(find.text('৮'), findsOneWidget);
    // Cancel → confirm → cancelled, active pointer cleared.
    await tester.scrollUntilVisible(find.text('বুকিং বাতিল করুন'), 300, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('বুকিং বাতিল করুন'));
    await tester.pumpAndSettle();
    expect(find.text('বুকিং বাতিল করবেন?'), findsOneWidget);
    await tester.tap(find.text('হ্যাঁ, বাতিল করুন'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(calls.contains('POST /v1/bookings/RD-1A2B3C4D5E/cancel'), isTrue);
    expect(find.text('বাতিল হয়েছে'), findsOneWidget);
    expect(state.activeBookingId('ride'), isNull);
    expect(state.historyOf('ride').single.status, 'cancelled');
    expect(state.historyOf('parcel'), isEmpty);
  });

  testWidgets('Completed booking can be rated once from the tracking screen', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    var current = _bookingJson(status: 'completed', withRider: true);
    var ratedStars = 0;
    final client = MockClient((req) async {
      final p = req.url.path;
      if (p == '/v1/route') {
        return http.Response(jsonEncode({'ok': true, 'distanceM': 6200, 'durationS': 900, 'geometry': []}), 200,
            headers: {'content-type': 'application/json'});
      }
      if (p == '/v1/bookings/RD-1A2B3C4D5E/rate') {
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        ratedStars = body['stars'] as int;
        current = _bookingJson(status: 'completed', rating: {'stars': ratedStars, 'at': 1798500200000});
        return http.Response(jsonEncode({'ok': true, 'booking': current}), 200, headers: {'content-type': 'application/json'});
      }
      if (p == '/v1/bookings/RD-1A2B3C4D5E') {
        return http.Response(jsonEncode({'ok': true, 'booking': current}), 200, headers: {'content-type': 'application/json'});
      }
      return http.Response(jsonEncode({'ok': false, 'error': 'not_found'}), 404);
    });
    final state = await _state(client, prefs: {
      'mf.bookings': jsonEncode([current]),
    });
    await tester.pumpWidget(_app(state, const BookingTrackScreen(bookingId: 'RD-1A2B3C4D5E', kind: 'ride')));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    await tester.scrollUntilVisible(find.text('রেটিং পাঠান'), 250, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('রেটিং পাঠান'));
    await tester.pump();
    expect(ratedStars, 0, reason: 'submit must stay disabled until a star is chosen');
    final stars = find.byIcon(Icons.star_border_rounded);
    expect(stars, findsWidgets);
    await tester.tap(stars.first);
    await tester.pump();
    await tester.ensureVisible(find.text('রেটিং পাঠান'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('রেটিং পাঠান'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(ratedStars, 1);
    expect(state.bookingHistory.single.ratingStars, 1);
  });
}
