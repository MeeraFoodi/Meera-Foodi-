import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:meera_rider/app.dart';
import 'package:meera_rider/core/api.dart';
import 'package:meera_rider/core/app_release.dart';
import 'package:meera_rider/core/models.dart';
import 'package:meera_rider/core/navigation.dart';
import 'package:meera_rider/core/offer_alert.dart';
import 'package:meera_rider/core/state.dart';
import 'package:meera_rider/core/strings.dart';
import 'package:meera_rider/core/updater.dart';
import 'package:meera_rider/core/ui.dart';
import 'package:meera_rider/screens/login_screen.dart';
import 'package:meera_rider/screens/splash_screen.dart';
import 'package:meera_rider/screens/status_screen.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> _bookingJson({
  String id = 'RD-1A2B3C4D5E',
  String kind = 'ride',
  String service = 'bike',
  String status = 'searching',
  int expiresAt = 1798500120000,
  Map<String, dynamic>? rating,
  int? earning,
}) =>
    {
      'id': id,
      'kind': kind,
      'service': service,
      'status': status,
      'payment': 'cash',
      'pickup': {'name': 'Dhanmondi 27', 'label': 'Dhanmondi 27, Dhaka', 'lat': 23.7461, 'lng': 90.3742},
      'drop': {'name': 'Gulshan 2', 'label': 'Gulshan 2, Dhaka', 'lat': 23.7925, 'lng': 90.4078},
      'distanceM': 6200,
      'durationS': 900,
      'km': 6.2,
      'fare': 125,
      'commission': 19,
      'riderEarning': 106,
      'note': '',
      'customer': {'name': 'Rahim Uddin', 'phone': '+8801812345678'},
      'createdAt': 1798500000000,
      'updatedAt': 1798500100000,
      'expiresAt': expiresAt,
      'acceptedAt': status == 'searching' ? 0 : 1798500010000,
      'arrivedAt': 0,
      'startedAt': 0,
      'completedAt': 0,
      'cancelledAt': 0,
      'cancelBy': '',
      if (rating != null) 'rating': rating,
      if (earning != null) 'earning': earning,
    };

Map<String, dynamic> _riderJson({bool online = false, Map<String, dynamic>? activeBooking}) => {
      'id': 'R-ABC123',
      'status': 'approved',
      'fullName': 'Karim Mia',
      'phone': '+8801712345678',
      'email': 'karim@example.com',
      'vehicleType': 'bike',
      'vehicleModel': 'Bajaj Pulsar 150',
      'vehicleReg': 'Dhaka Metro-HA-12-3456',
      'licenceNumber': 'DK1234567',
      'payoutAccount': {'method': 'bKash', 'name': 'Karim Mia', 'numberLast4': '5678'},
      'approvedAt': 1798400000000,
      'rating': 4.8,
      'ratingCount': 42,
      'trips': 120,
      'online': online,
      'activeBooking': activeBooking,
    };

Map<String, dynamic> _feesJson() => {
      'rideCommissionPct': 15,
      'parcelCommissionPct': 15,
      'payoutFeeBdt': 10,
      'minPayoutBdt': 100,
      'payoutScheduleBn': 'প্রতি সোমবার ও বৃহস্পতিবার',
      'payoutScheduleEn': 'Every Monday & Thursday',
      'noteBn': '',
      'noteEn': '',
    };

http.Response _json(Map<String, dynamic> body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

http.Client _fakeClient({String loginMode = 'ok'}) => MockClient((req) async {
      final path = req.url.path;
      Map<String, dynamic> body = const {};
      if (req.body.isNotEmpty) {
        try {
          body = (jsonDecode(req.body) as Map).cast<String, dynamic>();
        } catch (_) {}
      }
      if (path == '/v1/otp/send' || path == '/v1/email/send') return _json({'ok': true});
      if (path == '/v1/otp/verify' || path == '/v1/email/verify') return _json({'ok': true, 'token': 'login-token'});
      if (path == '/v1/rider/login') {
        if (loginMode == 'blocked') {
          return _json({
            'ok': false,
            'error': 'application_pending',
            'portalUrl': 'https://meerafoodi.xyz/rider',
            'application': {
              'id': 'APP-1234567890',
              'status': 'pending',
              'issues': ['লাইসেন্সের ছবি স্পষ্ট নয়'],
              'reviewNote': '',
              'submittedAt': 1798410000000,
              'updatedAt': 1798410000000,
              'approvedAt': 0,
              'fullName': 'Karim Mia',
              'vehicleType': 'bike',
              'vehicleModel': 'Bajaj Pulsar 150',
              'vehicleReg': 'Dhaka Metro-HA-12-3456',
            },
          }, 403);
        }
        return _json({
          'ok': true,
          'token': 'rider-token',
          'rider': _riderJson(),
          'fees': _feesJson(),
          'portalUrl': 'https://meerafoodi.xyz/rider',
        });
      }
      if (path == '/v1/rider/me') {
        return _json({'ok': true, 'rider': _riderJson(online: true), 'fees': _feesJson(), 'serverTime': 1798500200000});
      }
      if (path == '/v1/rider/status') return _json({'ok': true, 'online': body['online'] == true, 'at': 1798500200000});
      if (path == '/v1/rider/location') return _json({'ok': true});
      if (path == '/v1/rider/requests') {
        return _json({
          'ok': true,
          'online': true,
          'serverTime': 1798500200000,
          'booking': null,
          'requests': [_bookingJson()],
          'pollMs': 4000,
        });
      }
      if (path.endsWith('/accept')) {
        final id = path.split('/')[4];
        if (id == 'gone') return _json({'ok': false, 'error': 'not_available'}, 409);
        return _json({'ok': true, 'booking': _bookingJson(id: id, status: 'accepted')});
      }
      if (path.endsWith('/arrive')) {
        return _json({'ok': true, 'booking': _bookingJson(status: 'arrived')});
      }
      if (path.endsWith('/start')) {
        if (body['otp'] != '4821') return _json({'ok': false, 'error': 'invalid_otp'}, 400);
        return _json({'ok': true, 'booking': _bookingJson(status: 'in_progress')});
      }
      if (path.endsWith('/complete')) {
        return _json({'ok': true, 'booking': _bookingJson(status: 'completed', earning: 106)});
      }
      if (path.endsWith('/cancel') || path.endsWith('/decline')) return _json({'ok': true});
      if (path == '/v1/rider/trips') {
        return _json({
          'ok': true,
          'total': 2,
          'trips': [
            _bookingJson(id: 'RD-2', status: 'completed', rating: {'stars': 5, 'at': 1798500190000}),
            _bookingJson(id: 'RD-1', status: 'cancelled'),
          ],
        });
      }
      if (path == '/v1/rider/earnings') {
        return _json({
          'ok': true,
          'balance': 212,
          'todayEarning': 212,
          'todayTrips': 2,
          'totalTrips': 120,
          'fees': _feesJson(),
          'serverTime': 1798500200000,
          'entries': [
            {'id': 'e2', 'type': 'commission', 'amount': -19, 'title': 'Platform commission', 'note': '', 'ref': 'RD-2', 'at': 1798500195000},
            {'id': 'e1', 'type': 'earning', 'amount': 125, 'title': 'Trip earning', 'note': '', 'ref': 'RD-2', 'at': 1798500194000},
          ],
        });
      }
      if (path == '/v1/app/latest/rider') {
        return _json({
          'ok': true,
          'app': 'rider',
          'version': '1.1.1',
          'tag': 'rider-v1.1.1',
          'apkUrl': 'https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/rider-v1.1.1/MeeraFoodiRider-v1.1.1.apk',
          'size': 1234,
          'sha256': 'abc',
          'publishedAt': '2026-12-29T00:00:00Z',
        });
      }
      if (path == '/v1/route') {
        return _json({
          'ok': true,
          'distanceM': 1000,
          'durationS': 120,
          'geometry': [
            [23.7461, 90.3742],
            [23.7925, 90.4078],
          ],
        });
      }
      if (path == '/v1/config') {
        return _json({
          'ok': true,
          'google': {'enabled': true},
          'capabilities': {'sms': true, 'email': true, 'google': true},
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });

Future<RiderState> _state(http.Client client, {Map<String, Object> prefs = const {}}) async {
  SharedPreferences.setMockInitialValues({'mr.lang': 'bn', ...prefs});
  final p = await SharedPreferences.getInstance();
  final state = RiderState(prefs: p, api: RiderApi(client: client));
  state.restore();
  return state;
}

Widget _wrap(RiderState state, Widget child) => AppScope(
      state: state,
      child: MaterialApp(
        theme: MfTheme.light(),
        darkTheme: MfTheme.dark(),
        debugShowCheckedModeBanner: false,
        home: child,
      ),
    );

void main() {
  test('Bangla and English strings both cover every key with non-empty copy', () {
    final table = MfStrings.table;
    expect(table.length, greaterThan(100));
    for (final e in table.entries) {
      expect(e.value.length, 2, reason: '${e.key} must have bn + en');
      expect(e.value[0].trim(), isNotEmpty, reason: '${e.key} bn empty');
      expect(e.value[1].trim(), isNotEmpty, reason: '${e.key} en empty');
    }
    final bn = MfStrings(true);
    final en = MfStrings(false);
    expect(bn('appName'), contains('রাইডার'));
    expect(en('appName'), 'Meera Foodi Rider');
    expect(bn('offerExpires', args: {'s': '12'}), contains('12'));
    expect(en('offerExpires', args: {'s': '12'}), contains('12s'));
    expect(en('missing_key'), 'missing_key');
  });

  test('models parse Worker JSON and round-trip caches', () {
    final b = MfRideBooking.fromJson(_bookingJson(status: 'accepted'));
    expect(b.id, 'RD-1A2B3C4D5E');
    expect(b.isActive, isTrue);
    expect(b.isParcel, isFalse);
    expect(b.pickup.name, 'Dhanmondi 27');
    expect(b.riderEarning, 106);
    expect(b.customer.phone, '+8801812345678');
    final cached = MfRideBooking.tryParse(b.toJson());
    expect(cached, isNotNull);
    expect(cached!.id, b.id);
    expect(cached.status, 'accepted');
    expect(cached.fare, 125);
    expect(MfRideBooking.tryParse({'id': ''}), isNull);

    final snap = MfRequestsSnapshot.fromJson({
      'ok': true,
      'online': true,
      'serverTime': 1,
      'pollMs': 3500,
      'booking': null,
      'requests': [_bookingJson()],
    });
    expect(snap.requests.length, 1);
    expect(snap.requests.first.customer.phone, '+8801812345678');
    expect(snap.pollMs, 3500);

    final p = MfRiderProfile.tryParse(_riderJson());
    expect(p!.rating, 4.8);
    expect(p.payoutAccount.label, 'bKash · ****5678');
    final p2 = MfRiderProfile.tryParse(p.toJson());
    expect(p2!.fullName, 'Karim Mia');

    final e = MfEarnings.fromJson({
      'balance': 212,
      'todayEarning': 212,
      'todayTrips': 2,
      'totalTrips': 120,
      'fees': _feesJson(),
      'entries': [
        {'id': 'e1', 'type': 'earning', 'amount': 125, 'title': 'Trip earning', 'ref': 'RD-1', 'at': 1},
        {'id': 'e2', 'type': 'commission', 'amount': -19, 'title': 'Commission', 'ref': 'RD-1', 'at': 2},
      ],
    });
    expect(e.entries.length, 2);
    expect(e.entries.first.isCredit, isTrue);
    expect(e.entries.last.isCredit, isFalse);
    expect(e.fees.rideCommissionPct, 15);

    final app = MfApplication.tryParse({
      'id': 'APP-1',
      'status': 'needs_info',
      'issues': ['a', 'b'],
      'submittedAt': 10,
      'fullName': 'Karim Mia',
    });
    expect(app!.issues, ['a', 'b']);
    expect(app.submittedAt, 10);
  });

  test('formatting helpers use Bengali digits for bn', () {
    expect(digitsFor(true, '01712345678'), '০১৭১২৩৪৫৬৭৮');
    expect(digitsFor(false, '01712345678'), '01712345678');
    expect(moneyFor(false, 125), '৳125');
    expect(moneyFor(true, 125), '৳১২৫');
    expect(moneyFor(false, 12.5), '৳12.5');
    expect(kmFor(true, 6.2), '৬.২ কিমি');
    expect(kmFor(false, 6.2), '6.2 km');
    expect(minFor(false, 15), '15 min');
    expect(countFor(false, 12500), '12,500');
    expect(countFor(true, 150), '১৫০');
    expect(ratingFor(false, 4.8), '4.8');
  });

  test('rider API maps errors and parses bookings and releases', () async {
    final api = RiderApi(client: _fakeClient());
    final login = await api.riderLogin('login-token');
    expect(login['token'], 'rider-token');
    expect((login['rider'] as Map)['id'], 'R-ABC123');

    final snap = await api.requests('rider-token');
    expect(snap.requests.single.id, 'RD-1A2B3C4D5E');

    await expectLater(
      api.accept('rider-token', 'gone'),
      throwsA(isA<RiderApiException>().having((e) => e.code, 'code', 'not_available').having((e) => e.status, 'status', 409)),
    );
    await expectLater(
      api.start('rider-token', 'RD-1', '0000'),
      throwsA(isA<RiderApiException>().having((e) => e.code, 'code', 'invalid_otp')),
    );

    final done = await api.complete('rider-token', 'RD-1');
    expect(done.isCompleted, isTrue);
    expect(done.earning, 106);

    final trips = await api.trips('rider-token');
    expect(trips.length, 2);
    expect(trips.first.rating?.stars, 5);

    final e = await api.earnings('rider-token');
    expect(e.balance, 212);

    final route = await api.route(fromLat: 23.74, fromLng: 90.37, toLat: 23.79, toLng: 90.40);
    expect(route.geometry.length, 2);
    expect(route.distanceM, 1000);

    final release = MfAppRelease.fromJson((await api.latestRiderRelease())!);
    expect(release.version, '1.1.1');
    expect(release.hasApk, isTrue);
    expect(kAppVersion, '1.1.0');
    expect(mfIsNewerVersion('1.1.1', kAppVersion), isTrue);

    final blocked = RiderApi(client: _fakeClient(loginMode: 'blocked'));
    await expectLater(
      blocked.riderLogin('login-token'),
      throwsA(
        isA<RiderApiException>()
            .having((e) => e.code, 'code', 'application_pending')
            .having((e) => e.status, 'status', 403)
            .having((e) => (e.data['application'] as Map)['id'], 'application id', 'APP-1234567890'),
      ),
    );
  });

  test('state logs in approved riders and stores application blocks', () async {
    final state = await _state(_fakeClient());
    expect(state.hasSession, isFalse);
    final block = await state.riderLogin('login-token');
    expect(block, isEmpty);
    expect(state.hasSession, isTrue);
    expect(state.profile?.fullName, 'Karim Mia');
    expect(state.fees.rideCommissionPct, 15);
    expect(state.online, isFalse);

    // Persisted session survives a restart.
    final restored = await _state(_fakeClient(), prefs: {'mr.token': 'rider-token', 'mr.profile': jsonEncode(_riderJson())});
    expect(restored.hasSession, isTrue);
    expect(restored.profile?.trips, 120);

    final blocked = await _state(_fakeClient(loginMode: 'blocked'));
    final code = await blocked.riderLogin('login-token');
    expect(code, 'application_pending');
    expect(blocked.blockCode, 'application_pending');
    expect(blocked.application?.issues.single, 'লাইসেন্সের ছবি স্পষ্ট নয়');
    expect(blocked.hasSession, isFalse);
    expect(blocked.hasPendingLogin, isTrue);
    await blocked.clearBlock();
    expect(blocked.blockCode, isNull);
    expect(blocked.hasPendingLogin, isFalse);
  });

  test('state accepts, starts with PIN, completes and reports not_available', () async {
    final state = await _state(_fakeClient(), prefs: {'mr.token': 'rider-token', 'mr.profile': jsonEncode(_riderJson())});
    state.restore();
    expect(state.hasSession, isTrue);

    final polled = await state.pollRequests();
    expect(polled, isTrue);
    expect(state.requests.single.id, 'RD-1A2B3C4D5E');

    await expectLater(state.accept('gone'), throwsA(isA<RiderApiException>().having((e) => e.code, 'code', 'not_available')));
    final accepted = await state.accept('RD-1A2B3C4D5E');
    expect(accepted.status, 'accepted');
    expect(state.active?.id, 'RD-1A2B3C4D5E');
    expect(state.requests, isEmpty);

    final arrived = await state.arrive();
    expect(arrived.status, 'arrived');
    await expectLater(state.startTrip('0000'), throwsA(isA<RiderApiException>().having((e) => e.code, 'code', 'invalid_otp')));
    final started = await state.startTrip('4821');
    expect(started.status, 'in_progress');

    final done = await state.completeTrip();
    expect(done.status, 'completed');
    expect(done.earning, 106);
    expect(state.active, isNull);
    state.tracker.stop();
  });

  testWidgets('login screen renders in Bangla and English without overflow', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final bn = await _state(_fakeClient());
    await tester.pumpWidget(_wrap(bn, const LoginScreen()));
    await tester.pump();
    expect(find.text('মীরা ফুডি রাইডার'), findsOneWidget);
    expect(find.text('OTP পাঠান'), findsOneWidget);
    expect(find.text('Google দিয়ে চালিয়ে যান'), findsOneWidget);

    final en = await _state(_fakeClient(), prefs: {'mr.lang': 'en'});
    await tester.pumpWidget(_wrap(en, const LoginScreen()));
    await tester.pump();
    expect(find.text('Meera Foodi Rider'), findsOneWidget);
    expect(find.text('Send OTP'), findsOneWidget);
  });

  testWidgets('login validates phone and advances to OTP step', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final state = await _state(_fakeClient());
    await tester.pumpWidget(_wrap(state, const LoginScreen()));
    await tester.pump();

    await tester.tap(find.text('OTP পাঠান'));
    await tester.pump();
    expect(find.text('সঠিক মোবাইল নম্বর দিন (যেমন 01712345678)।'), findsOneWidget);

    await tester.enterText(find.byType(TextField).first, '01712345678');
    await tester.pump();
    await tester.tap(find.text('OTP পাঠান'));
    await tester.pumpAndSettle();
    expect(find.text('কোড যাচাই করুন'), findsOneWidget);
    expect(find.text('যাচাই করুন'), findsOneWidget);
    expect(LoginScreen.normalisePhone('+880 1712-345678'), '01712345678');
    expect(LoginScreen.normalisePhone('01212345678'), isNull);
    expect(LoginScreen.validEmail('karim@example.com'), isTrue);
    expect(LoginScreen.validEmail('nope'), isFalse);
  });

  testWidgets('status screen shows pending application and portal link', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final state = await _state(_fakeClient(loginMode: 'blocked'));
    await tester.runAsync(() => state.riderLogin('login-token'));
    expect(state.blockCode, 'application_pending');
    await tester.pumpWidget(AppScope(
      state: state,
      child: MaterialApp(
        theme: MfTheme.light(),
        home: const StatusScreen(),
      ),
    ));
    await tester.pump();
    expect(find.text('আবেদন পর্যালোচনায় আছে'), findsOneWidget);
    expect(find.text('যা ঠিক করতে হবে'), findsOneWidget);
    expect(find.text('লাইসেন্সের ছবি স্পষ্ট নয়'), findsOneWidget);
    expect(find.text('রাইডার পোর্টাল খুলুন'), findsOneWidget);
    expect(find.text('https://meerafoodi.xyz/rider'), findsOneWidget);
  });

  test('route stages follow accept -> pickup -> trip and refresh on movement', () {
    expect(riderRouteStage(hasActive: false, status: null, hasOffer: true), RiderRouteStage.offer);
    expect(riderRouteStage(hasActive: true, status: 'accepted', hasOffer: false), RiderRouteStage.toPickup);
    expect(riderRouteStage(hasActive: true, status: 'arrived', hasOffer: false), RiderRouteStage.trip);
    expect(riderRouteStage(hasActive: true, status: 'in_progress', hasOffer: false), RiderRouteStage.trip);

    final d = haversineMeters(23.7461, 90.3742, 23.7925, 90.4078);
    expect(d, greaterThan(5000));
    expect(d, lessThan(6500));

    final t0 = DateTime(2026, 1, 1, 12);
    expect(shouldRefreshRoute(lastLat: null, lastLng: null, lat: 23.75, lng: 90.38, lastAt: null, now: t0), isTrue);
    expect(shouldRefreshRoute(lastLat: 23.75, lastLng: 90.38, lat: 23.75, lng: 90.38, lastAt: t0, now: t0.add(const Duration(seconds: 5))), isFalse);
    expect(shouldRefreshRoute(lastLat: 23.75, lastLng: 90.38, lat: 23.75, lng: 90.38, lastAt: t0, now: t0.add(const Duration(seconds: 16))), isTrue);
    expect(shouldRefreshRoute(lastLat: 23.75, lastLng: 90.38, lat: 23.751, lng: 90.38, lastAt: t0, now: t0.add(const Duration(seconds: 4))), isTrue);

    final fb = fallbackRouteEstimate(straightM: 800, kind: 'ride', service: 'bike');
    expect(fb.distanceM, 1000);
    expect(fb.durationS, closeTo(210, 1));
    expect(fallbackRouteEstimate(straightM: 800, kind: 'parcel', service: 'document').distanceM, 1000);

    expect(telUriFor('+880 1812-345678')?.toString(), 'tel:+8801812345678');
    expect(telUriFor('12'), isNull);
  });

  test('offer ringtone alert only rings for live offers in the foreground', () async {
    OfferAlert.debugReset();
    final now = 1000000;
    expect(OfferAlert.isLiveOffer(offerId: null, expiresAt: 0, nowMs: now), isFalse);
    expect(OfferAlert.isLiveOffer(offerId: 'B1', expiresAt: now + 5000, nowMs: now), isTrue);
    expect(OfferAlert.isLiveOffer(offerId: 'B1', expiresAt: now - 1, nowMs: now), isFalse);

    await OfferAlert.sync(offerId: 'B1');
    expect(OfferAlert.isRinging, isTrue);
    expect(OfferAlert.ringingOfferId, 'B1');
    expect(OfferAlert.startCount, 1);

    // Same offer re-synced does not restart the tone (loop keeps playing).
    await OfferAlert.sync(offerId: 'B1');
    expect(OfferAlert.startCount, 1);

    // Background stops it; returning to foreground resumes for the same offer.
    await OfferAlert.sync(offerId: 'B1', foreground: false);
    expect(OfferAlert.isRinging, isFalse);
    expect(OfferAlert.stopCount, 1);
    await OfferAlert.sync(offerId: 'B1', foreground: true);
    expect(OfferAlert.isRinging, isTrue);
    expect(OfferAlert.startCount, 2);

    // Accept / decline / expiry clears the offer and stops the alert.
    await OfferAlert.sync(offerId: null);
    expect(OfferAlert.isRinging, isFalse);
    expect(OfferAlert.stopCount, 2);
    OfferAlert.debugReset();
  });

  testWidgets('splash screen hands over after the intro timer', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final state = await _state(_fakeClient());
    var done = false;
    await tester.pumpWidget(_wrap(state, SplashScreen(onDone: () => done = true)));
    await tester.pump();
    expect(find.text('Meera Foodi'), findsOneWidget);
    expect(find.text('RIDER'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 2200));
    expect(done, isTrue);
  });
}
