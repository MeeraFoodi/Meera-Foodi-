import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:meera_rider/app.dart';
import 'package:meera_rider/core/api.dart';
import 'package:meera_rider/core/app_release.dart';
import 'package:meera_rider/core/models.dart';
import 'package:meera_rider/core/navigation.dart';
import 'package:meera_rider/core/offer_alert.dart';
import 'package:meera_rider/core/permissions.dart';
import 'package:meera_rider/core/state.dart';
import 'package:meera_rider/core/strings.dart';
import 'package:meera_rider/core/theme.dart';
import 'package:meera_rider/core/updater.dart';
import 'package:meera_rider/core/ui.dart';
import 'package:meera_rider/screens/home_screen.dart';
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
      if (path == '/v1/rider/push-token') return _json({'ok': true, 'registered': true});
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
          'version': '1.4.1',
          'tag': 'rider-v1.4.1',
          'apkUrl': 'https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/rider-v1.4.1/MeeraFoodiRider-v1.4.1.apk',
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


Map<String, dynamic> _customOrderJson({
  String id = 'CO-A1B2C3D4E5',
  String status = 'searching',
  bool forOffer = false,
  int extraCharge = 0,
  String? imageUrl,
  int? earning,
}) {
  final total = 740 + 20 + 60 + extraCharge;
  return {
    'id': id,
    'kind': 'order',
    'service': 'custom',
    'status': status,
    'payment': 'cash',
    'store': {
      'id': 'custom',
      'service': 'custom',
      'en': 'Custom Order',
      'bn': 'কাস্টম অর্ডার',
      'emoji': '🛍️',
      'fee': 60,
      'areaEn': '',
      'areaBn': '',
      'lat': 23.75,
      'lng': 90.38,
    },
    'pickup': {'name': 'Custom Order', 'label': 'House 12, Road 5, Dhanmondi', 'lat': 23.75, 'lng': 90.38},
    'drop': {'name': 'Home', 'label': 'House 12, Road 5, Dhanmondi', 'lat': 23.75, 'lng': 90.38},
    'items': [
      {
        'productId': 'custom',
        'variantIndex': 0,
        'nameEn': 'Sugar',
        'nameBn': 'চিনি',
        'variantEn': '2 kg packet',
        'variantBn': '২ কেজের প্যাকেট',
        'emoji': '🛍️',
        'unitPrice': 120,
        'qty': 2,
        'lineTotal': 240,
        if (imageUrl != null) 'imageUrl': imageUrl,
      },
      {
        'productId': 'custom',
        'variantIndex': 0,
        'nameEn': 'Fan blade',
        'nameBn': 'ফ্যানের ব্লেড',
        'variantEn': '',
        'variantBn': '',
        'emoji': '🛍️',
        'unitPrice': 250,
        'qty': 2,
        'lineTotal': 500,
      },
    ],
    'itemCount': 4,
    'subtotal': 740,
    'serviceCharge': 20,
    'extraCharge': extraCharge,
    'deliveryFee': 60,
    'total': total,
    'fare': total,
    'distanceM': 0,
    'durationS': 0,
    'km': 0,
    'commission': 9,
    'riderEarning': 51,
    'note': 'Call before delivery',
    'customer': {'name': 'Rahim Uddin', 'phone': forOffer ? '' : '+8801812345678'},
    'createdAt': 1798500000000,
    'updatedAt': 1798500100000,
    'expiresAt': 1798500120000,
    'acceptedAt': status == 'searching' ? 0 : 1798500010000,
    'arrivedAt': status == 'arrived' || status == 'picked_up' || status == 'delivered' ? 1798500020000 : 0,
    'startedAt': status == 'picked_up' || status == 'delivered' ? 1798500030000 : 0,
    'pickedUpAt': status == 'picked_up' || status == 'delivered' ? 1798500030000 : 0,
    'completedAt': status == 'delivered' ? 1798500040000 : 0,
    'deliveredAt': status == 'delivered' ? 1798500040000 : 0,
    'cancelledAt': 0,
    'cancelBy': '',
    if (earning != null) 'earning': earning,
  };
}

http.Client _customOrderClient({
  String mode = 'offer',
  String activeStatus = 'accepted',
  List<Map<String, dynamic>>? calls,
}) {
  var status = mode == 'active' ? activeStatus : 'searching';
  var extra = 0;
  var delivered = false;
  Map<String, dynamic> booking({int? earning}) => _customOrderJson(status: status, extraCharge: extra, earning: earning);
  return MockClient((req) async {
    final path = req.url.path;
    Map<String, dynamic> body = const {};
    if (req.body.isNotEmpty) {
      try {
        body = (jsonDecode(req.body) as Map).cast<String, dynamic>();
      } catch (_) {}
    }
    calls?.add({'path': path, 'body': body});
    if (path == '/v1/rider/me') {
      return _json({
        'ok': true,
        'rider': _riderJson(online: true, activeBooking: mode == 'active' && !delivered ? booking() : null),
        'fees': _feesJson(),
        'serverTime': 1798500200000,
      });
    }
    if (path == '/v1/rider/requests') {
      final active = mode == 'active' && !delivered ? booking() : null;
      final offer = mode == 'offer' ? _customOrderJson(status: 'searching', forOffer: true) : null;
      return _json({
        'ok': true,
        'online': true,
        'serverTime': 1798500200000,
        'booking': active,
        'requests': offer == null ? const [] : [offer],
        'pollMs': 4000,
      });
    }
    if (path == '/v1/rider/orders/CO-A1B2C3D4E5/accept') {
      status = 'accepted';
      return _json({'ok': true, 'booking': booking()});
    }
    if (path == '/v1/rider/orders/CO-A1B2C3D4E5/arrive') {
      status = 'arrived';
      return _json({'ok': true, 'booking': booking()});
    }
    if (path == '/v1/rider/orders/CO-A1B2C3D4E5/pickup') {
      status = 'picked_up';
      return _json({'ok': true, 'booking': booking()});
    }
    if (path == '/v1/rider/orders/CO-A1B2C3D4E5/extra') {
      extra = (body['extra'] as num?)?.toInt() ?? 0;
      return _json({'ok': true, 'booking': booking(), 'extraCharge': extra, 'total': 820 + extra});
    }
    if (path == '/v1/rider/orders/CO-A1B2C3D4E5/deliver') {
      if (body['otp'] != '4821') return _json({'ok': false, 'error': 'invalid_otp'}, 400);
      status = 'delivered';
      delivered = true;
      return _json({'ok': true, 'booking': booking(earning: 51)});
    }
    if (path == '/v1/rider/orders/CO-A1B2C3D4E5/cancel') {
      status = 'searching';
      return _json({'ok': true, 'booking': null, 'searchingAgain': true});
    }
    if (path == '/v1/route') return _json({'ok': false, 'error': 'route_failed'}, 404);
    return _json({'ok': false, 'error': 'not_found'}, 404);
  });
}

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
        theme: RiderTheme.light(),
        darkTheme: RiderTheme.dark(),
        debugShowCheckedModeBanner: false,
        home: child,
      ),
    );


Map<String, dynamic> _orderJson({
  String id = 'OD-A1B2C3D4E5',
  String status = 'searching',
  String service = 'food',
  bool forOffer = false,
  int? earning,
}) =>
    {
      'id': id,
      'kind': 'order',
      'service': service,
      'status': status,
      'payment': 'cash',
      'store': {
        'id': 'meera-kitchen',
        'service': service,
        'en': 'Meera Kitchen',
        'bn': 'মীরা কিচেন',
        'emoji': '🍛',
        'fee': 40,
        'areaEn': 'Dhanmondi, Dhaka',
        'areaBn': 'ধানমন্ডি, ঢাকা',
        'lat': 23.7461,
        'lng': 90.3742,
      },
      'pickup': {'name': 'Meera Kitchen', 'label': 'Meera Kitchen, Dhanmondi', 'lat': 23.7461, 'lng': 90.3742},
      'drop': {'name': 'Home', 'label': 'House 12, Road 5, Dhanmondi', 'lat': 23.75, 'lng': 90.38},
      'items': [
        {
          'productId': 'mk-1',
          'variantIndex': 1,
          'nameEn': 'Kacchi Biryani',
          'nameBn': 'কাচ্চি বিরিয়ানি',
          'variantEn': 'Large',
          'variantBn': 'লার্জ',
          'emoji': '🍛',
          'unitPrice': 480,
          'qty': 2,
          'lineTotal': 960,
        }
      ],
      'itemCount': 2,
      'subtotal': 960,
      'deliveryFee': 40,
      'total': 1000,
      'fare': 1000,
      'distanceM': 1200,
      'durationS': 480,
      'km': 1.2,
      'commission': 6,
      'riderEarning': 34,
      'note': 'No onion',
      'customer': {'name': 'Rahim Uddin', 'phone': forOffer ? '' : '+8801812345678'},
      'createdAt': 1798500000000,
      'updatedAt': 1798500100000,
      'expiresAt': 1798500120000,
      'acceptedAt': status == 'searching' ? 0 : 1798500010000,
      'arrivedAt': status == 'arrived' || status == 'picked_up' || status == 'delivered' ? 1798500020000 : 0,
      'startedAt': status == 'picked_up' || status == 'delivered' ? 1798500030000 : 0,
      'pickedUpAt': status == 'picked_up' || status == 'delivered' ? 1798500030000 : 0,
      'completedAt': status == 'delivered' ? 1798500040000 : 0,
      'deliveredAt': status == 'delivered' ? 1798500040000 : 0,
      'cancelledAt': 0,
      'cancelBy': '',
      if (earning != null) 'earning': earning,
    };

http.Client _orderClient({String mode = 'offer', String activeStatus = 'picked_up'}) {
  var delivered = false;
  return MockClient((req) async {
      final path = req.url.path;
      Map<String, dynamic> body = const {};
      if (req.body.isNotEmpty) {
        try {
          body = (jsonDecode(req.body) as Map).cast<String, dynamic>();
        } catch (_) {}
      }
      if (path == '/v1/rider/me') {
        return _json({
          'ok': true,
          'rider': _riderJson(online: true, activeBooking: mode == 'active' && !delivered ? _orderJson(status: activeStatus) : null),
          'fees': _feesJson(),
          'serverTime': 1798500200000,
        });
      }
      if (path == '/v1/rider/requests') {
        final active = mode == 'active' && !delivered ? _orderJson(status: activeStatus) : null;
        return _json({
          'ok': true,
          'online': true,
          'serverTime': 1798500200000,
          'booking': active,
          'requests': mode == 'offer' ? [_orderJson(forOffer: true)] : const [],
          'pollMs': 4000,
        });
      }
      if (path == '/v1/rider/orders/OD-A1B2C3D4E5/accept') {
        return _json({'ok': true, 'booking': _orderJson(status: 'accepted')});
      }
      if (path == '/v1/rider/orders/OD-A1B2C3D4E5/arrive') {
        return _json({'ok': true, 'booking': _orderJson(status: 'arrived')});
      }
      if (path == '/v1/rider/orders/OD-A1B2C3D4E5/pickup') {
        return _json({'ok': true, 'booking': _orderJson(status: 'picked_up')});
      }
      if (path == '/v1/rider/orders/OD-A1B2C3D4E5/deliver') {
        if (body['otp'] != '4821') return _json({'ok': false, 'error': 'invalid_otp'}, 400);
        delivered = true;
        return _json({'ok': true, 'booking': _orderJson(status: 'delivered', earning: 34)});
      }
      if (path == '/v1/rider/orders/OD-A1B2C3D4E5/cancel') {
        return _json({'ok': true, 'booking': null, 'searchingAgain': true});
      }
      if (path == '/v1/rider/orders/OD-A1B2C3D4E5/decline') return _json({'ok': true, 'declined': 'OD-A1B2C3D4E5'});
      if (path == '/v1/route') {
        return _json({
          'ok': true,
          'distanceM': 1000,
          'durationS': 120,
          'geometry': [
            [23.7461, 90.3742],
            [23.75, 90.38],
          ],
          'steps': [
            {
              'type': 'depart',
              'modifier': '',
              'name': 'Kazi Nazrul Islam Ave',
              'instruction': 'Kazi Nazrul Islam Ave',
              'distanceM': 300,
              'durationS': 40,
              'point': [23.7461, 90.3742],
            },
            {
              'type': 'turn',
              'modifier': 'left',
              'name': 'Mirpur Rd',
              'instruction': 'Turn left onto Mirpur Rd',
              'distanceM': 700,
              'durationS': 80,
              'point': [23.75, 90.38],
            },
          ],
        });
      }
      if (path == '/v1/rider/location' || path == '/v1/rider/status') return _json({'ok': true});
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
}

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

    String? pushAuth;
    String? pushBody;
    final pushApi = RiderApi(client: MockClient((req) async {
      pushAuth = req.headers['Authorization'];
      pushBody = req.body;
      return _json({'ok': true, 'registered': true, 'push': true});
    }));
    await pushApi.registerPushToken('rider-token', 'fcm-rider-token-1234567890abcdefghijklmnop');
    expect(pushAuth, 'Bearer rider-token');
    expect(jsonDecode(pushBody!)['token'], 'fcm-rider-token-1234567890abcdefghijklmnop');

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
    expect(release.version, '1.4.1');
    expect(release.hasApk, isTrue);
    expect(kAppVersion, '1.8.1');
    expect(mfIsNewerVersion('1.8.2', kAppVersion), isTrue);
    expect(mfIsNewerVersion('1.8.1', kAppVersion), isFalse);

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
    // Push registration is a quiet no-op when Firebase is unavailable.
    await state.registerPush();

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
  test('order model parses store, items and order-specific statuses', () {
    final offer = MfRideBooking.fromJson(_orderJson(forOffer: true));
    expect(offer.isOrder, isTrue);
    expect(offer.isActive, isFalse);
    expect(offer.isSearching, isTrue);
    expect(offer.store?.label(true), 'মীরা কিচেন');
    expect(offer.storeName(false), 'Meera Kitchen');
    expect(offer.accentService, 'food');
    expect(offer.items.single.name(true), 'কাচ্চি বিরিয়ানি');
    expect(offer.items.single.variant(true), 'লার্জ');
    expect(offer.itemCount, 2);
    expect(offer.total, 1000);
    expect(offer.fare, 1000);
    expect(offer.customer.phone, '');
    final cached = MfRideBooking.tryParse(offer.toJson());
    expect(cached!.isOrder, isTrue);
    expect(cached.store!.id, 'meera-kitchen');
    expect(cached.items.single.lineTotal, 960);

    final accepted = MfRideBooking.fromJson(_orderJson(status: 'accepted'));
    expect(accepted.isActive, isTrue);
    expect(accepted.isPickedUp, isFalse);
    expect(accepted.customer.phone, '+8801812345678');
    final arrived = MfRideBooking.fromJson(_orderJson(status: 'arrived'));
    expect(arrived.isActive, isTrue);
    final picked = MfRideBooking.fromJson(_orderJson(status: 'picked_up'));
    expect(picked.isActive, isTrue);
    expect(picked.isPickedUp, isTrue);
    expect(picked.isCompleted, isFalse);
    final delivered = MfRideBooking.fromJson(_orderJson(status: 'delivered', earning: 34));
    expect(delivered.isActive, isFalse);
    expect(delivered.isCompleted, isTrue);
    expect(delivered.isCancelled, isFalse);
    expect(delivered.earning, 34);
    expect(MfRideBooking.fromJson(_orderJson(status: 'expired')).isCancelled, isTrue);

    final grocery = MfRideBooking.fromJson(_orderJson(service: 'grocery'));
    expect(grocery.accentService, 'grocery');
    expect(kindAccent('order', 'food'), RiderColors.primary);
    expect(kindAccent('order', 'grocery'), RiderColors.primary);
    expect(kindAccent('order', 'shop'), RiderColors.secondary);
    expect(kindAccent('order', 'pharmacy'), RiderColors.primary);
    expect(kindAccent('parcel'), RiderColors.secondary);
    expect(kindAccent('ride'), RiderColors.primary);
  });

  test('order UI helpers localise store, items and status labels', () async {
    final state = await _state(_orderClient());
    final offer = MfRideBooking.fromJson(_orderJson(forOffer: true));
    expect(bookingTitle(state, offer), 'মীরা কিচেন');
    final en = await _state(_orderClient(), prefs: {'mr.lang': 'en'});
    expect(bookingTitle(en, offer), 'Meera Kitchen');
    expect(kindLabel(state, 'order'), 'অর্ডার');
    expect(kindLabel(en, 'order'), 'Order');
    expect(statusLabel(state, offer), 'অর্ডারের অনুরোধ');
    expect(statusLabel(state, MfRideBooking.fromJson(_orderJson(status: 'accepted'))), 'দোকানে যাচ্ছেন');
    expect(statusLabel(state, MfRideBooking.fromJson(_orderJson(status: 'arrived'))), 'দোকানে পৌঁছেছেন');
    expect(statusLabel(state, MfRideBooking.fromJson(_orderJson(status: 'picked_up'))), 'ডেলিভারির পথে');
    expect(statusLabel(state, MfRideBooking.fromJson(_orderJson(status: 'delivered'))), 'ডেলিভারি সম্পন্ন');
    expect(statusLabel(en, MfRideBooking.fromJson(_orderJson(status: 'picked_up'))), 'On the way');
    expect(displayPickup(state, offer).name, 'মীরা কিচেন');
    expect(displayPickup(en, offer).name, 'Meera Kitchen');
    expect(orderItemLine(state, offer.items.single), '২× কাচ্চি বিরিয়ানি (লার্জ)');
    expect(orderItemLine(en, offer.items.single), '2× Kacchi Biryani (Large)');
    expect(serviceIcon('order', 'grocery'), Icons.local_grocery_store_rounded);
    expect(serviceIcon('order', 'shop'), Icons.shopping_bag_rounded);
    expect(serviceIcon('order', 'food'), Icons.restaurant_rounded);
    state.tracker.stop();
    en.tracker.stop();
  });

  test('order model parses merchant preparation stage and shows the stage hint', () async {
    final raw = _orderJson(status: 'accepted');
    raw['merchantStatus'] = 'preparing';
    final b = MfRideBooking.fromJson(raw);
    expect(b.merchantStatus, 'preparing');
    expect(b.merchantRejectReason, '');
    final cached = MfRideBooking.tryParse(b.toJson())!;
    expect(cached.merchantStatus, 'preparing');
    final state = await _state(_orderClient());
    final en = await _state(_orderClient(), prefs: {'mr.lang': 'en'});
    expect(merchantStatusHint(state, b), 'দোকান অর্ডার তৈরি করছে।');
    expect(merchantStatusHint(en, b), 'The store is preparing the order.');
    expect(merchantStatusHint(state, MfRideBooking.fromJson({...raw, 'status': 'picked_up'})), '');
    expect(
      merchantStatusHint(state, MfRideBooking.fromJson({...raw, 'service': 'custom'})),
      '',
    );
    expect(
      merchantStatusHint(state, MfRideBooking.fromJson({...raw, 'merchantStatus': 'ready'})),
      'দোকান অর্ডার প্যাক করেছে — পিকআপের জন্য প্রস্তুত।',
    );
    final rejected = _orderJson(status: 'cancelled');
    rejected['merchantStatus'] = 'rejected';
    rejected['merchantRejectReason'] = 'Out of stock';
    final rej = MfRideBooking.fromJson(rejected);
    expect(rej.merchantRejectReason, 'Out of stock');
    expect(rej.isCancelled, isTrue);
    expect(merchantStatusHint(state, rej), '');
    state.tracker.stop();
    en.tracker.stop();
  });

  test('rider API routes order calls to /v1/rider/orders and parses views', () async {
    final api = RiderApi(client: _orderClient());
    final offer = await api.requests('rider-token');
    expect(offer.requests.single.isOrder, isTrue);
    expect(offer.requests.single.store?.label(true), 'মীরা কিচেন');

    final accepted = await api.accept('rider-token', 'OD-A1B2C3D4E5');
    expect(accepted.status, 'accepted');
    expect(accepted.isOrder, isTrue);
    final arrived = await api.arrive('rider-token', 'OD-A1B2C3D4E5');
    expect(arrived.status, 'arrived');
    final picked = await api.pickupOrder('rider-token', 'OD-A1B2C3D4E5');
    expect(picked.status, 'picked_up');
    expect(picked.isPickedUp, isTrue);
    await expectLater(
      api.deliverOrder('rider-token', 'OD-A1B2C3D4E5', '0000'),
      throwsA(isA<RiderApiException>().having((e) => e.code, 'code', 'invalid_otp')),
    );
    final delivered = await api.deliverOrder('rider-token', 'OD-A1B2C3D4E5', '4821');
    expect(delivered.isCompleted, isTrue);
    expect(delivered.earning, 34);
    await api.decline('rider-token', 'OD-A1B2C3D4E5');
    await api.cancelTrip('rider-token', 'OD-A1B2C3D4E5');
    expect(RiderApi.isOrderId('OD-A1B2C3D4E5'), isTrue);
    expect(RiderApi.isOrderId('RD-A1B2C3D4E5'), isFalse);
  });

  test('state runs the full order flow: accept, arrive, pickup, delivery PIN', () async {
    final state = await _state(_orderClient(), prefs: {'mr.token': 'rider-token', 'mr.profile': jsonEncode(_riderJson())});
    state.restore();
    expect(await state.pollRequests(), isTrue);
    expect(state.requests.single.isOrder, isTrue);

    final accepted = await state.accept('OD-A1B2C3D4E5');
    expect(accepted.status, 'accepted');
    expect(state.active?.id, 'OD-A1B2C3D4E5');
    expect(state.active?.isActive, isTrue);
    expect(state.requests, isEmpty);

    final arrived = await state.arrive();
    expect(arrived.status, 'arrived');
    final picked = await state.pickupOrder();
    expect(picked.status, 'picked_up');
    expect(state.active?.isPickedUp, isTrue);
    expect(state.active?.isActive, isTrue);

    await expectLater(state.deliverOrder('0000'), throwsA(isA<RiderApiException>().having((e) => e.code, 'code', 'invalid_otp')));
    expect(state.active?.status, 'picked_up');
    final done = await state.deliverOrder('4821');
    expect(done.isCompleted, isTrue);
    expect(done.earning, 34);
    expect(state.active, isNull);
    expect(state.requests, isEmpty);
    state.tracker.stop();

    // Giving up an accepted order clears the active card and bumps dataVersion.
    final cancelState = await _state(_orderClient(), prefs: {'mr.token': 'rider-token', 'mr.profile': jsonEncode(_riderJson())});
    cancelState.restore();
    await cancelState.accept('OD-A1B2C3D4E5');
    final v = cancelState.dataVersion;
    await cancelState.cancelTrip();
    expect(cancelState.active, isNull);
    expect(cancelState.dataVersion, v + 1);
    cancelState.tracker.stop();
  });

  test('order route stages: accepted -> rider to store, arrived / picked_up -> store to drop', () {
    expect(riderRouteStage(hasActive: true, status: 'accepted', hasOffer: false), RiderRouteStage.toPickup);
    expect(riderRouteStage(hasActive: true, status: 'arrived', hasOffer: false), RiderRouteStage.trip);
    expect(riderRouteStage(hasActive: true, status: 'picked_up', hasOffer: false), RiderRouteStage.trip);
  });

  testWidgets('home screen shows an order offer and an active picked-up order without overflow', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final offerState = await _state(_orderClient(mode: 'offer'), prefs: {
      'mr.token': 'rider-token',
      'mr.profile': jsonEncode(_riderJson()),
    });
    offerState.restore();
    await tester.pumpWidget(_wrap(
      offerState,
      HomeScreen(onPaused: (_) {}, onResumed: (_) {}),
    ));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('নতুন অর্ডারের অনুরোধ'), findsOneWidget);
    expect(find.text('মীরা কিচেন'), findsWidgets);
    expect(find.text('অর্ডারের পণ্য'), findsOneWidget);
    expect(find.text('২× কাচ্চি বিরিয়ানি (লার্জ)'), findsOneWidget);
    expect(find.text('গ্রহণ করুন'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    offerState.tracker.stop();

    final activeState = await _state(_orderClient(mode: 'active'), prefs: {
      'mr.token': 'rider-token',
      'mr.profile': jsonEncode(_riderJson(activeBooking: _orderJson(status: 'picked_up'))),
    });
    activeState.restore();
    await tester.pumpWidget(_wrap(
      activeState,
      HomeScreen(onPaused: (_) {}, onResumed: (_) {}),
    ));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('চলতি অর্ডার'), findsOneWidget);
    expect(find.text('ডেলিভারির পথে'), findsOneWidget);
    expect(find.text('গন্তব্যের দিকে যান'), findsOneWidget);
    expect(find.text('রাস্তার দিকনির্দেশনা'), findsOneWidget);
    expect(find.textContaining('বাঁয়ে ঘুরুন'), findsWidgets);
    expect(find.text('ডেলিভারি সম্পন্ন করুন'), findsOneWidget);

    // Complete delivery asks for the customer's 4-digit delivery PIN.
    await tester.tap(find.text('ডেলিভারি সম্পন্ন করুন'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('গ্রাহকের ৪ সংখ্যার ডেলিভারি পিন'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '0000');
    await tester.tap(find.text('ডেলিভারি সম্পন্ন করুন').last);
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(find.text('পিনটি মেলেনি। গ্রাহকের কাছে আবার জিজ্ঞেস করুন।'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '4821');
    await tester.tap(find.text('ডেলিভারি সম্পন্ন করুন').last);
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('ডেলিভারি সম্পন্ন'), findsOneWidget);
    expect(find.textContaining('৳৩৪'), findsWidgets);
    expect(activeState.active, isNull);
    await tester.pumpWidget(const SizedBox());
    activeState.tracker.stop();
  });

  test('rider palette and theme use blue, violet, cream and dark navy', () {
    expect(RiderColors.primary, const Color(0xFF1D4ED8));
    expect(RiderColors.secondary, const Color(0xFF6D28D9));
    expect(RiderColors.cream, const Color(0xFFFEF6E5));
    expect(RiderColors.darkBg, const Color(0xFF0E1626));

    final light = RiderTheme.light();
    final dark = RiderTheme.dark();
    expect(light.colorScheme.primary, RiderColors.primary);
    expect(light.colorScheme.secondary, RiderColors.secondary);
    expect(light.colorScheme.primaryContainer, RiderColors.primarySoft);
    expect(light.scaffoldBackgroundColor, MfColors.cream);
    expect(dark.colorScheme.primary, RiderColors.primary);
    expect(dark.colorScheme.secondary, RiderColors.secondary);
    expect(dark.scaffoldBackgroundColor, MfColors.darkBg);
    // Customer defaults stay burnt orange / amber.
    final customer = MfTheme.light();
    expect(customer.colorScheme.primary, const Color(0xFFC8440B));
    expect(customer.colorScheme.secondary, const Color(0xFFF4A300));
  });

  test('route steps parse, localise left/right instructions and pick the active step', () {
    final steps = RiderApi.parseSteps([
      {'type': 'depart', 'name': 'Kazi Nazrul Islam Ave', 'distanceM': 300, 'durationS': 40, 'point': [23.7461, 90.3742]},
      {'type': 'turn', 'modifier': 'left', 'name': 'Mirpur Rd', 'distanceM': 700, 'durationS': 80, 'point': [23.77, 90.39]},
      {'type': 'turn', 'modifier': 'right', 'name': '', 'distanceM': 200, 'durationS': 30, 'point': [23.7925, 90.4078]},
      {'type': 'arrive', 'name': '', 'distanceM': 0, 'durationS': 0, 'point': [23.7925, 90.4078]},
    ]);
    expect(steps.length, 4);
    expect(steps[1].type, 'turn');
    expect(steps[1].modifier, 'left');
    expect(steps[1].name, 'Mirpur Rd');
    expect(steps[1].point, [23.77, 90.39]);
    expect(steps[3].type, 'arrive');

    final bn = MfStrings(true);
    final en = MfStrings(false);
    expect(routeStepInstruction(bn, steps[0]), contains('রওনা হোন'));
    expect(routeStepInstruction(en, steps[0]), contains('Head out'));
    expect(routeStepInstruction(en, steps[0]), contains('Kazi Nazrul Islam Ave'));
    expect(routeStepInstruction(bn, steps[1]), contains('বাঁয়ে ঘুরুন'));
    expect(routeStepInstruction(bn, steps[1]), contains('Mirpur Rd'));
    expect(routeStepInstruction(en, steps[1]), contains('Turn left'));
    expect(routeStepInstruction(en, steps[2]), 'Turn right');
    expect(routeStepInstruction(en, steps[3]), 'You have arrived');
    expect(routeStepIconKey(steps[1]), 'left');
    expect(routeStepIconKey(steps[2]), 'right');
    expect(routeStepIconKey(steps[3]), 'flag');

    // Slight / sharp / u-turn / roundabout variants.
    expect(
      routeStepInstruction(en, const RiderRouteStep(type: 'turn', modifier: 'slight right', name: 'Road 5')),
      'Keep slightly right · Road 5',
    );
    expect(routeStepInstruction(en, const RiderRouteStep(type: 'turn', modifier: 'sharp left', name: 'Road 7')), 'Sharp left · Road 7');
    expect(routeStepInstruction(en, const RiderRouteStep(type: 'turn', modifier: 'uturn', name: '')), 'Make a U-turn');
    expect(routeStepInstruction(en, const RiderRouteStep(type: 'roundabout', modifier: 'left', name: 'Circle')), 'Take the roundabout · Circle');
    expect(routeStepInstruction(en, const RiderRouteStep(type: 'merge', name: 'Highway')), 'Merge onto the road · Highway');
    expect(
      routeStepInstruction(en, const RiderRouteStep(type: 'weird', instruction: 'Custom provider text')),
      'Custom provider text',
    );

    final geometry = [
      [23.7461, 90.3742],
      [23.77, 90.39],
      [23.7925, 90.4078],
    ];
    expect(activeRouteStepIndex(steps, geometry), 0);
    expect(activeRouteStepIndex(steps, geometry, lat: 23.7461, lng: 90.3742), 1);
    expect(activeRouteStepIndex(steps, geometry, lat: 23.77, lng: 90.39), 2);
    expect(activeRouteStepIndex(const [], geometry), -1);
    final progress = routeProgressMeters(geometry, 23.77, 90.39);
    expect(progress, isNotNull);
    expect(progress!, greaterThan(1000));
  });

  test('permission bridge reads native status and routes permission actions', () async {
    const channel = MethodChannel('xyz.meerafoodi.rider/permissions');
    final calls = <String>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call.method);
      switch (call.method) {
        case 'status':
          return {
            'fineLocation': true,
            'coarseLocation': false,
            'backgroundLocation': false,
            'notifications': true,
            'canInstall': false,
          };
        case 'requestBackgroundLocation':
          return 'settings';
        case 'requestNotifications':
          return false;
        case 'openAppSettings':
        case 'openNotificationSettings':
        case 'openLocationSettings':
        case 'openInstallSettings':
          return true;
      }
      return null;
    });
    addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null));

    final st = await RiderPermissions.status();
    expect(st.foregroundLocation, isTrue);
    expect(st.backgroundLocation, isFalse);
    expect(st.notifications, isTrue);
    expect(st.canInstall, isFalse);
    expect(await RiderPermissions.requestBackgroundLocation(), 'settings');
    expect(await RiderPermissions.requestNotifications(), isFalse);
    expect(await RiderPermissions.openAppSettings(), isTrue);
    expect(await RiderPermissions.openNotificationSettings(), isTrue);
    expect(await RiderPermissions.openLocationSettings(), isTrue);
    expect(await RiderPermissions.openInstallSettings(), isTrue);
    expect(calls, [
      'status',
      'requestBackgroundLocation',
      'requestNotifications',
      'openAppSettings',
      'openNotificationSettings',
      'openLocationSettings',
      'openInstallSettings',
    ]);

    // Missing fields fall back to granted so tests/desktop never fake a prompt.
    final fallback = RiderPermissionStatus.fromMap(const <Object?, Object?>{});
    expect(fallback, RiderPermissionStatus.allGranted);
    final parsed = RiderPermissionStatus.fromMap(const {'backgroundLocation': false});
    expect(parsed.foregroundLocation, isTrue);
    expect(parsed.backgroundLocation, isFalse);
  });

  test('first-launch notification prompt runs once without blocking the rider app', () async {
    const channel = MethodChannel('xyz.meerafoodi.rider/permissions');
    var notifications = false;
    var requests = 0;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      if (call.method == 'status') {
        return {
          'fineLocation': false,
          'coarseLocation': false,
          'backgroundLocation': false,
          'notifications': notifications,
          'canInstall': true,
        };
      }
      if (call.method == 'requestNotifications') {
        requests++;
        notifications = true;
        return true;
      }
      return true;
    });
    addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null));
    final state = await _state(_fakeClient());
    await state.ensureNotificationPermissionOnLaunch();
    expect(requests, 1);
    await state.ensureNotificationPermissionOnLaunch();
    expect(requests, 1);
    state.tracker.stop();
  });

  test('rider state tracks the one-time background location prompt', () async {
    final state = await _state(_fakeClient());
    expect(state.bgLocPromptSeen, isFalse);
    await state.markBgLocPromptSeen();
    expect(state.bgLocPromptSeen, isTrue);
    expect(state.tracker.backgroundGranted, isTrue);
    state.tracker.stop();
  });

  test('external navigation targets prefer Google Maps turn-by-turn then web and geo', () {
    final targets = navigationTargetsFor(23.7925, 90.4078);
    expect(targets.length, 3);
    expect(targets[0].scheme, 'google.navigation');
    expect(targets[0].toString(), contains('q=23.792500,90.407800'));
    expect(targets[0].toString(), contains('mode=d'));
    expect(targets[1].host, 'www.google.com');
    expect(targets[1].queryParameters['destination'], '23.792500,90.407800');
    expect(targets[1].queryParameters['travelmode'], 'driving');
    expect(targets[2].scheme, 'geo');
    expect(navigationTargetsFor(double.nan, 90.4), isEmpty);
    expect(navigationTargetsFor(23.7, 200), isEmpty);
  });

  testWidgets('accepted active order shows navigate-to-store, pickup/drop pins and turn instructions', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final state = await _state(_orderClient(mode: 'active', activeStatus: 'accepted'), prefs: {
      'mr.token': 'rider-token',
      'mr.profile': jsonEncode(_riderJson(activeBooking: _orderJson(status: 'accepted'))),
    });
    state.restore();
    await tester.pumpWidget(_wrap(state, HomeScreen(onPaused: (_) {}, onResumed: (_) {})));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('দোকানের দিকে যান'), findsOneWidget);
    expect(find.text('দোকানে পৌঁছেছি'), findsOneWidget);
    expect(find.text('রাস্তার দিকনির্দেশনা'), findsOneWidget);
    expect(find.textContaining('বাঁয়ে ঘুরুন'), findsWidgets);
    expect(find.textContaining('Mirpur Rd'), findsWidgets);
    await tester.pumpWidget(const SizedBox());
    state.tracker.stop();
  });


  test('custom order model parses charges, item photos and violet helpers', () async {
    final o = MfRideBooking.fromJson(_customOrderJson(
      status: 'accepted',
      extraCharge: 80,
      imageUrl: 'https://api.meerafoodi.xyz/v1/media/abcdef0123456789abcdef01',
    ));
    expect(o.isOrder, isTrue);
    expect(o.isCustom, isTrue);
    expect(o.service, 'custom');
    expect(o.accentService, 'custom');
    expect(o.serviceCharge, 20);
    expect(o.extraCharge, 80);
    expect(o.subtotal, 740);
    expect(o.deliveryFee, 60);
    expect(o.total, 900);
    expect(o.fare, 900);
    expect(o.items.first.imageUrl, endsWith('/v1/media/abcdef0123456789abcdef01'));
    expect(o.items.last.imageUrl, isEmpty);
    expect(o.storeName(false), 'Custom Order');
    expect(o.storeName(true), 'কাস্টম অর্ডার');
    final cached = MfRideBooking.tryParse(o.toJson());
    expect(cached!.isCustom, isTrue);
    expect(cached.serviceCharge, 20);
    expect(cached.extraCharge, 80);
    expect(cached.total, 900);
    expect(cached.items.first.imageUrl, o.items.first.imageUrl);
    expect(MfRideBooking.fromJson(_customOrderJson()).isCustom, isTrue);
    expect(MfRideBooking.fromJson(_orderJson(service: 'food')).isCustom, isFalse);

    expect(kindAccent('order', 'custom'), RiderColors.secondary);
    expect(serviceIcon('order', 'custom'), Icons.edit_note_rounded);
    expect(serviceLabel(await _state(_customOrderClient()), 'custom'), 'কাস্টম অর্ডার');
    final st = await _state(_customOrderClient());
    final en = await _state(_customOrderClient(), prefs: {'mr.lang': 'en'});
    expect(serviceLabel(en, 'custom'), 'Custom Order');
    expect(bookingTitle(st, o), 'কাস্টম অর্ডার');
    expect(bookingTitle(en, o), 'Custom Order');
    expect(statusLabel(st, MfRideBooking.fromJson(_customOrderJson(status: 'accepted'))), 'পণ্য কিনতে যাচ্ছেন');
    expect(statusLabel(st, MfRideBooking.fromJson(_customOrderJson(status: 'arrived'))), 'কেনাকাটার জায়গায় পৌঁছেছেন');
    expect(statusLabel(st, MfRideBooking.fromJson(_customOrderJson(status: 'picked_up'))), 'ডেলিভারির পথে');
    expect(statusLabel(en, MfRideBooking.fromJson(_customOrderJson(status: 'accepted'))), 'Heading to buy items');
    expect(orderItemLine(st, o.items.first), '২× চিনি (২ কেজের প্যাকেট)');
    expect(RiderApi.isOrderId('CO-A1B2C3D4E5'), isTrue);
    expect(RiderApi.isOrderId('OD-A1B2C3D4E5'), isTrue);
    expect(RiderApi.isOrderId('RD-A1B2C3D4E5'), isFalse);
    expect(riderRouteStage(hasActive: true, status: 'picked_up', hasOffer: false, isCustom: true), RiderRouteStage.toPickup);
    expect(riderRouteStage(hasActive: true, status: 'picked_up', hasOffer: false), RiderRouteStage.trip);
    expect(st.t('errInvalidExtra'), isNotEmpty);
    expect(en.t('errOrderTooLarge'), isNotEmpty);
    st.tracker.stop();
    en.tracker.stop();
  });

  test('rider API and state run a custom order: extra price, arrive, pickup, delivery PIN', () async {
    final calls = <Map<String, dynamic>>[];
    final api = RiderApi(client: _customOrderClient(calls: calls));
    final extra = await api.extraPrice('rider-token', 'CO-A1B2C3D4E5', 75);
    expect(extra.extraCharge, 75);
    expect(extra.total, 895);
    expect(calls.last['path'], '/v1/rider/orders/CO-A1B2C3D4E5/extra');
    expect(calls.last['body'], {'extra': 75});

    final state = await _state(
      _customOrderClient(mode: 'offer', calls: calls),
      prefs: {'mr.token': 'rider-token', 'mr.profile': jsonEncode(_riderJson())},
    );
    expect(await state.pollRequests(), isTrue);
    expect(state.requests.single.isCustom, isTrue);
    final accepted = await state.accept('CO-A1B2C3D4E5');
    expect(accepted.isCustom, isTrue);
    expect(state.active?.status, 'accepted');
    final updated = await state.addExtraPrice(60);
    expect(updated.extraCharge, 60);
    expect(updated.total, 880);
    expect(state.active?.extraCharge, 60);
    expect(state.active?.fare, 880);
    expect((await state.arrive()).status, 'arrived');
    expect((await state.pickupOrder()).status, 'picked_up');
    await expectLater(
      state.deliverOrder('0000'),
      throwsA(isA<RiderApiException>().having((e) => e.code, 'code', 'invalid_otp')),
    );
    final done = await state.deliverOrder('4821');
    expect(done.isCompleted, isTrue);
    expect(done.earning, 51);
    expect(state.active, isNull);
    expect(calls.where((c) => c['path'] == '/v1/rider/orders/CO-A1B2C3D4E5/accept'), isNotEmpty);
    state.tracker.stop();
  });

  testWidgets('home screen shows a custom order offer with items, bill breakdown and no store point', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final state = await _state(_customOrderClient(mode: 'offer'), prefs: {
      'mr.token': 'rider-token',
      'mr.profile': jsonEncode(_riderJson()),
    });
    await tester.pumpWidget(_wrap(state, HomeScreen(onPaused: (_) {}, onResumed: (_) {})));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('নতুন কাস্টম অর্ডারের অনুরোধ'), findsOneWidget);
    expect(find.text('কাস্টম অর্ডার'), findsWidgets);
    expect(find.text('গ্রাহকের পণ্য তালিকা'), findsOneWidget);
    expect(find.text('২× চিনি (২ কেজের প্যাকেট)'), findsOneWidget);
    expect(find.text('২× ফ্যানের ব্লেড'), findsOneWidget);
    expect(find.text('পণ্যের আনুমানিক দাম'), findsOneWidget);
    expect(find.text('সার্ভিস চার্জ'), findsOneWidget);
    expect(find.text('ডেলিভারি চার্জ'), findsOneWidget);
    expect(find.text('৳৮২০'), findsWidgets);
    expect(find.text('গ্রহণ করুন'), findsOneWidget);
    expect(find.text('দোকানের দিকে যান'), findsNothing);
    expect(find.text('দোকান'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    state.tracker.stop();
  });

  testWidgets('active custom order lets the rider add an extra charge and updates the cash total', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final state = await _state(_customOrderClient(mode: 'active', activeStatus: 'accepted'), prefs: {
      'mr.token': 'rider-token',
      'mr.profile': jsonEncode(_riderJson(activeBooking: _customOrderJson(status: 'accepted'))),
    });
    await tester.pumpWidget(_wrap(state, HomeScreen(onPaused: (_) {}, onResumed: (_) {})));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('চলতি কাস্টম অর্ডার'), findsOneWidget);
    expect(find.text('পণ্য কিনতে যাচ্ছেন'), findsOneWidget);
    expect(find.text('কেনাকাটার জায়গায় পৌঁছেছি'), findsOneWidget);
    expect(find.text('দোকানের দিকে যান'), findsNothing);
    expect(find.text('অতিরিক্ত চার্জ যোগ করুন'), findsOneWidget);
    expect(find.text('কোনো অতিরিক্ত চার্জ নেই'), findsOneWidget);

    await tester.ensureVisible(find.text('অতিরিক্ত চার্জ যোগ করুন'));
    await tester.tap(find.text('অতিরিক্ত চার্জ যোগ করুন'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('নতুন মোট নগদ'), findsWidgets);
    await tester.enterText(find.byKey(const ValueKey('extra-amount')), '80');
    await tester.pump();
    expect(find.text('৳৯০০'), findsWidgets);
    await tester.tap(find.text('অতিরিক্ত চার্জ সংরক্ষণ করুন'));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(tester.takeException(), isNull);
    expect(state.active?.extraCharge, 80);
    expect(state.active?.total, 900);
    expect(state.active?.fare, 900);
    expect(find.textContaining('৳৯০০'), findsWidgets);
    expect(find.text('+৳৮০'), findsWidgets);
    expect(find.text('অতিরিক্ত চার্জ পরিবর্তন করুন'), findsOneWidget);
    expect(find.text('অতিরিক্ত চার্জ যোগ করুন'), findsNothing);
    await tester.pumpWidget(const SizedBox());
    state.tracker.stop();
  });

  testWidgets('picked-up custom order navigates to the delivery address and completes with the PIN', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final state = await _state(_customOrderClient(mode: 'active', activeStatus: 'picked_up'), prefs: {
      'mr.token': 'rider-token',
      'mr.profile': jsonEncode(_riderJson(activeBooking: _customOrderJson(status: 'picked_up'))),
    });
    await tester.pumpWidget(_wrap(state, HomeScreen(onPaused: (_) {}, onResumed: (_) {})));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('চলতি কাস্টম অর্ডার'), findsOneWidget);
    expect(find.text('ডেলিভারির পথে'), findsOneWidget);
    expect(find.text('ডেলিভারি ঠিকানার দিকে যান'), findsOneWidget);
    expect(find.text('ডেলিভারি সম্পন্ন করুন'), findsOneWidget);
    expect(find.text('অতিরিক্ত চার্জ যোগ করুন'), findsOneWidget);
    await tester.ensureVisible(find.text('ডেলিভারি সম্পন্ন করুন'));
    await tester.tap(find.text('ডেলিভারি সম্পন্ন করুন'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(find.text('গ্রাহকের ৪ সংখ্যার ডেলিভারি পিন'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '4821');
    await tester.tap(find.text('ডেলিভারি সম্পন্ন করুন').last);
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('ডেলিভারি সম্পন্ন'), findsOneWidget);
    expect(state.active, isNull);
    await tester.pumpWidget(const SizedBox());
    state.tracker.stop();
  });

}
