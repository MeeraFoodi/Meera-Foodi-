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
import 'package:meera_customer/core/images.dart';
import 'package:meera_customer/core/order.dart';
import 'package:meera_customer/screens/messages_screen.dart';
import 'package:meera_customer/screens/support_screen.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response _json(Map<String, dynamic> body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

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

Map<String, dynamic> _ticketJson({String status = 'open'}) => {
      'id': 'ST-ABCDEF1234',
      'status': status,
      'subject': 'Wrong item',
      'orderId': '',
      'createdAt': 1798500000000,
      'updatedAt': 1798500000000,
      'history': [
        {'at': 1798500000000, 'by': 'customer', 'message': 'I got the wrong item', 'status': 'open'},
        {'at': 1798500060000, 'by': 'support', 'message': 'We are checking this now', 'status': 'open'},
      ],
    };

void main() {
  test('refreshCatalog merges approved merchant stores/products and keeps bundled ones', () async {
    final client = MockClient((req) async {
      if (req.method == 'GET' && req.url.path == '/v1/catalog/products') {
        return _json({
          'ok': true,
          'products': [
            {
              'id': 'P-AAAAAAAA',
              'storeId': 'M-ABC123',
              'merchantId': 'M-ABC123',
              'shopName': 'Test Bazar',
              'name': 'Test Rice',
              'nameBn': 'টেস্ট চাল',
              'category': 'grocery',
              'price': 120,
              'unit': 'kg',
              'stock': 0,
              'description': 'Fresh rice',
              'imageUrl': 'https://cdn.example/rice.jpg',
              'emoji': '🌾',
              'service': 'grocery',
              'deliveryFee': 40,
              'status': 'approved',
            },
          ],
          'stores': [
            {
              'id': 'M-ABC123',
              'service': 'grocery',
              'category': 'grocery',
              'emoji': '🛒',
              'name': 'Test Bazar',
              'nameBn': 'টেস্ট বাজার',
              'area': 'Gulshan, Dhaka',
              'areaBn': 'গুলশান, ঢাকা',
              'lat': 23.79,
              'lng': 90.41,
              'deliveryFee': 40,
              'productCount': 1,
            },
          ],
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    final bundledStores = state.catalog.stores.length;
    final bundledProducts = state.catalog.products.length;
    await state.refreshCatalog();
    expect(state.catalog.stores.length, bundledStores + 1);
    expect(state.catalog.products.length, bundledProducts + 1);
    final store = state.catalog.store('M-ABC123');
    expect(store, isNotNull);
    expect(store!.service, 'grocery');
    expect(store.fee, 40);
    expect(store.label(true), 'টেস্ট বাজার');
    final product = state.catalog.product('P-AAAAAAAA');
    expect(product, isNotNull);
    expect(product!.label(true), 'টেস্ট চাল');
    expect(product.outOfStock, isTrue);
    expect(product.imageUrl, 'https://cdn.example/rice.jpg');
    expect(state.catalog.productsOfStore('M-ABC123').single.id, 'P-AAAAAAAA');
    expect(state.catalog.catLabel('grocery', true), 'মুদি');

    // A second refresh replaces live entries instead of duplicating them.
    await state.refreshCatalog();
    expect(state.catalog.stores.length, bundledStores + 1);
    expect(state.catalog.products.length, bundledProducts + 1);
  });

  test('registerPush is a quiet no-op when Firebase is unavailable', () async {
    final state = await _state(MockClient((_) async => _json({'ok': false}, 500)));
    await state.registerPush();
  });

  test('notifyKey is generated once and persisted on the device', () async {
    final state = await _state(MockClient((_) async => _json({'ok': false}, 404)));
    final first = state.notifyKey;
    expect(first.length, greaterThanOrEqualTo(16));
    expect(first, matches(RegExp(r'^[A-Za-z0-9_-]+$')));
    expect(state.notifyKey, first);
    final again = await _state(MockClient((_) async => _json({'ok': false}, 404)), prefs: {'mf.notifyKey': first});
    expect(again.notifyKey, first);
  });

  test('order discount and couponCode round-trip', () {
    final raw = {
      'id': 'OD-A1B2C3D4E5',
      'service': 'grocery',
      'status': 'searching',
      'subtotal': 400,
      'deliveryFee': 40,
      'discount': 72,
      'couponCode': 'MEERA20',
      'total': 368,
      'store': const <String, dynamic>{},
      'items': const <dynamic>[],
    };
    final o = MfOrder.fromJson(raw);
    expect(o.discount, 72);
    expect(o.couponCode, 'MEERA20');
    expect(o.total, 368);
    final again = MfOrder.fromJson(o.toJson());
    expect(again.discount, 72);
    expect(again.couponCode, 'MEERA20');
  });

  test('MeeraApi notifications and support ticket endpoints', () async {
    final calls = <http.Request>[];
    final client = MockClient((req) async {
      calls.add(req);
      final p = req.url.path;
      if (req.method == 'POST' && p == '/v1/notifications/register') {
        return _json({'ok': true, 'registered': true, 'push': true});
      }
      if (req.method == 'POST' && p == '/v1/notifications/list') {
        return _json({
          'ok': true,
          'notifications': [
            {
              'id': 'n1',
              'kind': 'order',
              'ref': 'OD-A1B2C3D4E5',
              'title': 'Order placed',
              'titleBn': 'অর্ডার দেওয়া হয়েছে',
              'body': 'Finding a rider',
              'bodyBn': 'রাইডার খোঁজা হচ্ছে',
              'at': 1798500000000,
            },
          ],
        });
      }
      if (req.method == 'POST' && p == '/v1/support/tickets') {
        return _json({'ok': true, 'ticket': _ticketJson()});
      }
      if (req.method == 'GET' && p == '/v1/support/tickets/ST-ABCDEF1234') {
        return _json({'ok': true, 'ticket': _ticketJson()});
      }
      if (req.method == 'POST' && p == '/v1/support/tickets/ST-ABCDEF1234/reply') {
        return _json({'ok': true, 'ticket': _ticketJson()});
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final api = MeeraApi(client: client);
    await api.registerPush('abcdefghijklmnop', 'fcm-test-token-1234567890abcdefghijklmnop');
    final reg = jsonDecode(calls.single.body) as Map<String, dynamic>;
    expect(reg['key'], 'abcdefghijklmnop');
    expect(reg['token'], 'fcm-test-token-1234567890abcdefghijklmnop');
    expect(reg['platform'], 'customer');
    final notes = await api.listNotifications('abcdefghijklmnop');
    expect(notes.single.titleOf(true), 'অর্ডার দেওয়া হয়েছে');
    expect(notes.single.ref, 'OD-A1B2C3D4E5');
    expect(jsonDecode(calls.first.body)['key'], 'abcdefghijklmnop');

    final ticket = await api.createSupportTicket(
      name: 'Rahim',
      phone: '01812345678',
      subject: 'Wrong item',
      message: 'I got the wrong item',
      notifyKey: 'abcdefghijklmnop',
    );
    expect(ticket.id, 'ST-ABCDEF1234');
    final sent = jsonDecode(calls[2].body) as Map<String, dynamic>;
    expect(sent['phone'], '01812345678');
    expect(sent['notifyKey'], 'abcdefghijklmnop');
    final thread = await api.getSupportTicket('ST-ABCDEF1234');
    expect(thread.history.length, 2);
    expect(thread.history.first.fromCustomer, isTrue);
    final replied = await api.replySupportTicket('ST-ABCDEF1234', 'Any update?');
    expect(replied.id, 'ST-ABCDEF1234');
    expect(jsonDecode(calls.last.body)['message'], 'Any update?');
  });

  testWidgets('MessagesScreen lists server notifications and marks them read', (tester) async {
    String? sentKey;
    final client = MockClient((req) async {
      if (req.method == 'POST' && req.url.path == '/v1/notifications/list') {
        sentKey = (jsonDecode(req.body) as Map<String, dynamic>)['key'] as String?;
        return _json({
          'ok': true,
          'notifications': [
            {
              'id': 'n1',
              'kind': 'order',
              'ref': 'OD-A1B2C3D4E5',
              'title': 'Order placed',
              'titleBn': 'অর্ডার দেওয়া হয়েছে',
              'body': 'Finding a rider',
              'bodyBn': 'রাইডার খোঁজা হচ্ছে',
              'at': 1798500000000,
            },
          ],
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const MessagesScreen()));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(sentKey, state.notifyKey);
    expect(find.text('অর্ডার দেওয়া হয়েছে'), findsOneWidget);
    expect(find.text('রাইডার খোঁজা হচ্ছে'), findsOneWidget);
    expect(state.readNotificationIds.contains('n1'), isTrue);
  });

  testWidgets('SupportScreen sends a ticket and opens its thread', (tester) async {
    Map<String, dynamic>? sent;
    final client = MockClient((req) async {
      final p = req.url.path;
      if (req.method == 'POST' && p == '/v1/support/tickets') {
        sent = jsonDecode(req.body) as Map<String, dynamic>;
        return _json({'ok': true, 'ticket': _ticketJson()});
      }
      if (req.method == 'GET' && p == '/v1/support/tickets/ST-ABCDEF1234') {
        return _json({'ok': true, 'ticket': _ticketJson()});
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    tester.view.physicalSize = const Size(360, 1000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const SupportScreen()));
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    final fields = find.byType(TextField);
    expect(fields, findsNWidgets(5));
    await tester.enterText(fields.at(0), 'Rahim Uddin');
    await tester.enterText(fields.at(1), '01812345678');
    await tester.enterText(fields.at(2), 'Wrong item');
    await tester.enterText(fields.at(3), 'I got the wrong item');
    await tester.pump();
    await tester.ensureVisible(find.text('টিকেট পাঠান'));
    await tester.tap(find.text('টিকেট পাঠান'));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(tester.takeException(), isNull);
    expect(sent?['subject'], 'Wrong item');
    expect(sent?['message'], 'I got the wrong item');
    expect(sent?['phone'], '+8801812345678');
    expect(state.supportTicketIds, ['ST-ABCDEF1234']);
    expect(find.byType(SupportTicketThreadScreen), findsOneWidget);
    expect(find.text('I got the wrong item'), findsOneWidget);
    expect(find.text('We are checking this now'), findsOneWidget);
  });
}
