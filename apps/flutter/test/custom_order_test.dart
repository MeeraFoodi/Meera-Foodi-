// Custom Order end-to-end client tests: model parsing, API request shape,
// the multi-item form with live estimate + fixed charges, live tracking with
// the rider's extra charge, and Orders-tab routing for CO- orders.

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
import 'package:meera_customer/core/order.dart';
import 'package:meera_customer/screens/custom_order_screen.dart';
import 'package:meera_customer/screens/custom_order_track_screen.dart';
import 'package:meera_customer/screens/orders_tab.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> _customJson({
  String status = 'searching',
  int extraCharge = 0,
  bool withRider = false,
  String? imageUrl,
}) {
  final subtotal = 740;
  final total = subtotal + 20 + 60 + extraCharge;
  return {
    'id': 'CO-ABCDEF0123',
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
    'pickup': {'name': 'Custom Order', 'label': 'ধানমন্ডি', 'lat': 23.75, 'lng': 90.38},
    'drop': {'name': 'ধানমন্ডি', 'label': 'ধানমন্ডি', 'lat': 23.75, 'lng': 90.38},
    'items': [
      {
        'productId': 'custom',
        'variantIndex': 0,
        'nameEn': 'Sugar',
        'nameBn': 'চিনি',
        'variantEn': '2 kg',
        'variantBn': '২ কেজ',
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
    'subtotal': subtotal,
    'serviceCharge': 20,
    'extraCharge': extraCharge,
    'deliveryFee': 60,
    'discount': 0,
    'total': total,
    'distanceM': 0,
    'durationS': 0,
    'km': 0,
    'deliveryOtp': '4821',
    'customer': {'name': 'Test User', 'phone': '+8801712345678'},
    'note': 'Call before delivery',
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
        ? {'lat': 23.7480, 'lng': 90.3760, 'at': 1798500105000, 'ageMs': 12000, 'stale': false}
        : null,
  };
}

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

http.Response _json(Map<String, dynamic> body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

Finder _field(String key) => find.descendant(
      of: find.byKey(ValueKey(key)),
      matching: find.byType(TextField),
    );

Future<void> _pumpFrames(WidgetTester tester, [int count = 8, int ms = 120]) async {
  for (var i = 0; i < count; i++) {
    await tester.pump(Duration(milliseconds: ms));
  }
}

void main() {
  test('custom order parses service/extra charges, item photos and round-trips', () {
    final o = MfOrder.fromJson(_customJson(extraCharge: 35, imageUrl: 'https://api.meerafoodi.xyz/v1/media/abcdef0123456789abcdef01'));
    expect(o.isCustom, isTrue);
    expect(o.service, 'custom');
    expect(o.store.id, 'custom');
    expect(o.subtotal, 740);
    expect(o.serviceCharge, 20);
    expect(o.deliveryFee, 60);
    expect(o.extraCharge, 35);
    expect(o.total, 855);
    expect(o.items.first.imageUrl, contains('/v1/media/'));
    expect(o.items.last.imageUrl, isEmpty);
    final again = MfOrder.fromJson(o.toJson());
    expect(again.isCustom, isTrue);
    expect(again.serviceCharge, 20);
    expect(again.extraCharge, 35);
    expect(again.total, 855);
    expect(again.items.first.imageUrl, o.items.first.imageUrl);
    final plain = MfOrder.fromJson(_customJson());
    expect(plain.isCustom, isTrue);
    expect(plain.extraCharge, 0);
  });

  test('MeeraApi creates custom orders and uploads item media with the expected payloads', () async {
    final calls = <Map<String, dynamic>>[];
    final client = MockClient((req) async {
      final p = req.url.path;
      calls.add({'path': p, 'body': jsonDecode(req.body)});
      if (p == '/v1/custom-orders') {
        return _json({'ok': true, 'order': _customJson(), 'tracking': {'pollMs': 3500, 'searchTtlSec': 120}});
      }
      if (p == '/v1/partner/media') {
        return _json({
          'ok': true,
          'id': 'abcdef0123456789abcdef01',
          'url': 'https://api.meerafoodi.xyz/v1/media/abcdef0123456789abcdef01',
          'bytes': 1234,
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final api = MeeraApi(client: client);
    final media = await api.uploadItemMedia('data:image/jpeg;base64,AAECAw==');
    expect(media.id, 'abcdef0123456789abcdef01');
    expect(media.url, endsWith('/v1/media/abcdef0123456789abcdef01'));
    expect(calls.first['body'], {'dataUrl': 'data:image/jpeg;base64,AAECAw=='});

    final order = await api.createCustomOrder(
      items: [
        {'name': 'Sugar', 'details': '2 kg', 'qty': 2, 'unitPrice': 120, 'imageId': media.id},
        {'name': 'Fan blade', 'details': '', 'qty': 2, 'unitPrice': 250},
      ],
      drop: const MfBookingPoint(name: 'ধানমন্ডি', label: 'ধানমন্ডি, ঢাকা', lat: 23.75, lng: 90.38),
      customerName: 'Test User',
      customerPhone: '+8801712345678',
      note: 'Call before delivery',
      notifyKey: 'notify-key-1234567890',
    );
    expect(order.id, 'CO-ABCDEF0123');
    expect(order.isCustom, isTrue);
    expect(order.total, 820);
    final body = calls.last['body'] as Map<String, dynamic>;
    expect(calls.last['path'], '/v1/custom-orders');
    expect(body['items'], [
      {'name': 'Sugar', 'details': '2 kg', 'qty': 2, 'unitPrice': 120, 'imageId': 'abcdef0123456789abcdef01'},
      {'name': 'Fan blade', 'details': '', 'qty': 2, 'unitPrice': 250},
    ]);
    expect(body['delivery'], {'name': 'ধানমন্ডি', 'label': 'ধানমন্ডি, ঢাকা', 'lat': 23.75, 'lng': 90.38});
    expect(body['customer'], {'name': 'Test User', 'phone': '+8801712345678'});
    expect(body['note'], 'Call before delivery');
    expect(body['notifyKey'], 'notify-key-1234567890');
  });

  testWidgets('CustomOrderScreen auto-fills contact, adds items, updates estimate and submits', (tester) async {
    Map<String, dynamic>? sent;
    final client = MockClient((req) async {
      final p = req.url.path;
      if (req.method == 'POST' && p == '/v1/custom-orders') {
        sent = (jsonDecode(req.body) as Map).cast<String, dynamic>();
        return _json({'ok': true, 'order': _customJson()});
      }
      if (req.method == 'GET' && p == '/v1/orders/CO-ABCDEF0123') {
        return _json({'ok': true, 'order': _customJson()});
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client, prefs: {
      'mf.session': jsonEncode({'name': 'Test User', 'contact': '+8801712345678', 'provider': 'sms'}),
    });
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(_app(state, const CustomOrderScreen()));
    await _pumpFrames(tester, 4);

    // Logged-in name + phone are prefilled from the session.
    expect(tester.widget<TextField>(_field('custom-name')).controller!.text, 'Test User');
    expect(tester.widget<TextField>(_field('custom-phone')).controller!.text, '+8801712345678');

    // Item 1: 2 pcs × ৳120 = ৳240.
    await tester.ensureVisible(_field('custom-item-0-name'));
    await tester.enterText(_field('custom-item-0-name'), 'চিনি');
    await tester.enterText(_field('custom-item-0-details'), '২ কেজ');
    await tester.enterText(_field('custom-item-0-qty'), '2');
    await tester.enterText(_field('custom-item-0-price'), '120');
    await tester.pump();
    expect(find.text('৳৩২০'), findsWidgets); // 240 + 20 + 60

    // Add a second item: 2 pcs × ৳250 = ৳500 → total ৳820.
    await tester.ensureVisible(find.text('আরও জিনিস যোগ করুন'));
    await tester.tap(find.text('আরও জিনিস যোগ করুন'));
    await tester.pump();
    await tester.ensureVisible(_field('custom-item-1-name'));
    await tester.enterText(_field('custom-item-1-name'), 'ফ্যানের ব্লেড');
    await tester.enterText(_field('custom-item-1-qty'), '2');
    await tester.enterText(_field('custom-item-1-price'), '250');
    await tester.pump();
    expect(find.text('৳৮২০'), findsWidgets);

    // Submit via the fixed bottom bar.
    await tester.tap(find.text('অর্ডার করুন'));
    await _pumpFrames(tester, 10, 150);
    expect(tester.takeException(), isNull);
    expect(sent, isNotNull);
    expect(sent!['items'], [
      {'name': 'চিনি', 'details': '২ কেজ', 'qty': 2, 'unitPrice': 120},
      {'name': 'ফ্যানের ব্লেড', 'details': '', 'qty': 2, 'unitPrice': 250},
    ]);
    final delivery = sent!['delivery'] as Map;
    expect(delivery['label'].toString(), contains('ধানমন্ডি'));
    expect(sent!['customer'], {'name': 'Test User', 'phone': '+8801712345678'});
    expect(state.orderHistory.single.id, 'CO-ABCDEF0123');
    expect(state.orderHistory.single.isCustom, isTrue);
    expect(find.byType(CustomOrderTrackScreen), findsOneWidget);
    expect(find.text('রাইডার খোঁজা হচ্ছে…'), findsOneWidget);
  });

  testWidgets('CustomOrderScreen validates an empty item before posting', (tester) async {
    var posted = false;
    final client = MockClient((req) async {
      if (req.url.path == '/v1/custom-orders') posted = true;
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const CustomOrderScreen()));
    await _pumpFrames(tester, 10, 120);
    await tester.tap(find.text('অর্ডার করুন'));
    await tester.pump();
    expect(find.text('প্রতিটি জিনিসের নাম কমপক্ষে ২ অক্ষরের হতে হবে।'), findsWidgets);
    expect(posted, isFalse);
  });

  testWidgets('CustomOrderTrackScreen updates the total live when the rider adds an extra charge', (tester) async {
    var calls = 0;
    final client = MockClient((req) async {
      final p = req.url.path;
      if (req.method == 'GET' && p == '/v1/orders/CO-ABCDEF0123') {
        calls++;
        return _json({
          'ok': true,
          'order': _customJson(
            status: 'accepted',
            extraCharge: calls >= 2 ? 120 : 0,
            withRider: true,
          ),
        });
      }
      if (p == '/v1/route') return _json({'ok': false, 'error': 'not_found'}, 404);
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const CustomOrderTrackScreen(orderId: 'CO-ABCDEF0123')));
    await _pumpFrames(tester, 8, 100);
    expect(tester.takeException(), isNull);
    expect(find.text('রাইডার পণ্য কিনতে যাচ্ছে'), findsOneWidget);
    expect(find.text('৳৮২০'), findsOneWidget);
    expect(find.text('অতিরিক্ত চার্জ (দোকানে বেশি দাম)'), findsNothing);

    // Advance past the 3.6 s poll: the server returns an extra ৳120 → total ৳940.
    await tester.pump(const Duration(milliseconds: 3700));
    await _pumpFrames(tester, 4, 100);
    expect(calls, greaterThanOrEqualTo(2));
    expect(find.text('৳৯৪০'), findsWidgets);
    expect(find.text('অতিরিক্ত চার্জ (দোকানে বেশি দাম)'), findsOneWidget);
    expect(find.text('+৳১২০'), findsOneWidget);
  });

  testWidgets('OrdersTab routes a custom order to CustomOrderTrackScreen', (tester) async {
    final client = MockClient((req) async {
      final p = req.url.path;
      if (req.method == 'GET' && p == '/v1/orders/CO-ABCDEF0123') {
        return _json({'ok': true, 'order': _customJson()});
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client, prefs: {
      'mf.orders': jsonEncode([_customJson()]),
      'mf.order.active': 'CO-ABCDEF0123',
    });
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const Scaffold(body: OrdersTab())));
    await _pumpFrames(tester, 4);
    await tester.tap(find.text('রাইডার খোঁজা হচ্ছে…').first);
    await _pumpFrames(tester, 10, 150);
    expect(tester.takeException(), isNull);
    expect(find.byType(CustomOrderTrackScreen), findsOneWidget);
  });
}
