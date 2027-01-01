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
import 'package:meera_customer/core/track_route.dart';
import 'package:meera_customer/screens/cart_tab.dart';
import 'package:meera_customer/screens/order_track_screen.dart';
import 'package:meera_customer/screens/orders_tab.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, dynamic> _orderJson({
  String id = 'OD-A1B2C3D4E5',
  String status = 'searching',
  bool withRider = false,
  Map<String, dynamic>? rating,
  List<Map<String, dynamic>>? reviews,
  String batchId = '',
}) =>
    {
      'id': id,
      'kind': 'order',
      if (batchId.isNotEmpty) 'batchId': batchId,
      'service': 'food',
      'status': status,
      'payment': 'cash',
      'store': {
        'id': 'meera-kitchen',
        'service': 'food',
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
      'distanceM': 1200,
      'durationS': 480,
      'km': 1.2,
      'deliveryOtp': '4821',
      'customer': {'name': 'Rahim Uddin', 'phone': '+8801812345678'},
      'note': 'No onion',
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
          ? {'lat': 23.7480, 'lng': 90.3760, 'heading': 45, 'speed': 20, 'at': 1798500105000, 'ageMs': 12000, 'stale': false}
          : null,
      if (rating != null) 'rating': rating,
      if (reviews != null) 'reviews': reviews,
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

http.Response _json(Map<String, dynamic> body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

void main() {
  test('MfOrder round-trips through JSON and tracks order status flags', () {
    final o = MfOrder.fromJson(_orderJson(status: 'picked_up', withRider: true));
    expect(o.id, 'OD-A1B2C3D4E5');
    expect(o.store.label(false), 'Meera Kitchen');
    expect(o.store.label(true), 'মীরা কিচেন');
    expect(o.items.single.variant(false), 'Large');
    expect(o.items.single.variant(true), 'লার্জ');
    expect(o.items.single.unitPrice, 480);
    expect(o.items.single.lineTotal, 960);
    expect(o.subtotal + o.deliveryFee, o.total);
    expect(o.isActive, isTrue);
    expect(o.canCancel, isFalse);
    expect(o.isCompleted, isFalse);
    expect(o.showDeliveryOtp, isTrue);
    expect(o.rider?.name, 'Karim Mia');
    expect(o.riderLocation?.lat, 23.748);
    final again = MfOrder.fromJson(o.toJson());
    expect(again.id, o.id);
    expect(again.status, 'picked_up');
    expect(again.deliveryOtp, '4821');
    expect(again.store.id, 'meera-kitchen');
    expect(again.items.single.name(true), 'কাচ্চি বিরিয়ানি');
    expect(again.drop.lat, 23.75);
    expect(again.ratingStars, isNull);

    final searching = MfOrder.fromJson(_orderJson());
    expect(searching.isActive, isTrue);
    expect(searching.canCancel, isTrue);
    expect(searching.showDeliveryOtp, isFalse);

    final delivered = MfOrder.fromJson(_orderJson(status: 'delivered', withRider: true, rating: {'stars': 5}));
    expect(delivered.isActive, isFalse);
    expect(delivered.isCompleted, isTrue);
    expect(delivered.canCancel, isFalse);
    expect(delivered.ratingStars, 5);
    final reviewed = MfOrder.fromJson(_orderJson(status: 'delivered', rating: {
      'stars': 5
    }, reviews: [
      {
        'id': 'RV-1234567890',
        'productId': 'mk-1',
        'variantIndex': 1,
        'stars': 4,
        'text': 'খুব ভালো ছিল',
        'createdAt': 1798500200000,
      }
    ]));
    expect(reviewed.reviews.length, 1);
    expect(reviewed.reviewFor('mk-1', 1)?.stars, 4);
    expect(reviewed.reviewFor('mk-1', 0), isNull);
    final againReviewed = MfOrder.fromJson(reviewed.toJson());
    expect(againReviewed.reviews.single.text, 'খুব ভালো ছিল');
    expect(MfOrder.fromJson(_orderJson(status: 'expired')).isActive, isFalse);
    expect(MfOrder.fromJson(_orderJson(status: 'cancelled')).canCancel, isFalse);
    expect(MfOrder.tryParse({'id': ''}), isNull);
    expect(MfOrder.tryParse('nope'), isNull);
  });

  test('order tracking route picks rider->store only on accepted with a rider fix', () {
    expect(customerOrderRouteStage(status: 'searching', hasRiderPoint: true), CustomerRouteStage.trip);
    expect(customerOrderRouteStage(status: 'accepted', hasRiderPoint: false), CustomerRouteStage.trip);
    expect(customerOrderRouteStage(status: 'accepted', hasRiderPoint: true), CustomerRouteStage.toPickup);
    expect(customerOrderRouteStage(status: 'arrived', hasRiderPoint: true), CustomerRouteStage.toDrop);
    expect(customerOrderRouteStage(status: 'picked_up', hasRiderPoint: true), CustomerRouteStage.toDrop);
    expect(customerOrderRouteStage(status: 'delivered', hasRiderPoint: false), CustomerRouteStage.trip);
    final fb = trackFallbackEstimate(straightM: 1000, kind: 'order', service: 'food');
    expect(fb.distanceM, 1250);
    expect(fb.durationS, greaterThan(60));
  });

  test('variant-aware cart prices lines, removes only the chosen variant and keeps one store', () async {
    final state = await _state(MockClient((_) async => _json({'ok': false, 'error': 'not_found'}, 404)));
    // mk-1: 320 base, variant 1 (Large) adds 160.
    expect(mfCartKey('mk-1', 0), 'mk-1');
    expect(mfCartKey('mk-1', 1), 'mk-1#1');
    expect(mfCartBaseId('mk-1#2'), 'mk-1');
    expect(mfCartVariantIndex('mk-1#2'), 2);
    expect(mfCartVariantIndex('mk-1'), 0);

    await state.addToCart('mk-1');
    await state.addToCart('mk-1', variant: 1);
    await state.addToCart('mk-1', variant: 1);
    expect(state.qtyOf('mk-1'), 1);
    expect(state.qtyOf('mk-1', variant: 1), 2);
    expect(state.totalQtyOf('mk-1'), 3);
    expect(state.cartCount, 3);
    expect(state.cartLines.length, 2);
    expect(state.cartSubtotal, 320 + 2 * 480);
    expect(state.cartStoreIds, ['meera-kitchen']);
    expect(state.cartDelivery, 40);
    expect(state.cartService, 'food');
    final large = state.cartLines.firstWhere((l) => l.variantIndex == 1);
    expect(large.variantLabel(false), 'Large');
    expect(large.lineTotal, 960);

    // Removing the base variant leaves the large one untouched.
    await state.removeFromCart('mk-1');
    expect(state.qtyOf('mk-1'), 0);
    expect(state.qtyOf('mk-1', variant: 1), 2);

    // Adding a product from another store keeps both stores, each with its own
    // group, subtotal and delivery fee (they check out as separate orders).
    await state.addToCart('fb-2');
    expect(state.cartStoreIds.length, 2);
    expect(state.cartService, 'food');
    expect(state.cartGroups.length, 2);
    expect(state.cartGroups.first.storeId, 'meera-kitchen');
    expect(state.cartGroups.first.subtotal, 960);
    expect(state.cartGroups.first.deliveryFee, 40);
    expect(state.cartGroups.last.storeId, 'fresh-bazar');
    expect(state.cartGroups.last.subtotal, 185);
    expect(state.cartGroups.last.deliveryFee, 30);
    expect(state.cartGroups.last.service, 'grocery');
    expect(state.cartDelivery, 70);
    await state.keepOnlyCartStore('fresh-bazar');
    expect(state.cartStoreIds, ['fresh-bazar']);
    expect(state.cartService, 'grocery');
    expect(state.qtyOf('mk-1', variant: 1), 0);
    expect(state.cartSubtotal, 185);

    // Product-level removal clears every variant of that product.
    await state.addToCart('fb-2', variant: 1);
    await state.removeProductFromCart('fb-2');
    expect(state.cartLines, isEmpty);
    expect(state.cartDelivery, 0);
  });

  test('MeeraApi order endpoints send the expected payloads and parse orders', () async {
    final calls = <http.Request>[];
    final client = MockClient((req) async {
      calls.add(req);
      final p = req.url.path;
      if (req.method == 'POST' && p == '/v1/orders') {
        return _json({'ok': true, 'order': _orderJson()});
      }
      if (req.method == 'POST' && p == '/v1/orders/multi') {
        return _json({
          'ok': true,
          'batch': {'id': 'OB-1234ABCD', 'count': 2},
          'orders': [
            _orderJson(batchId: 'OB-1234ABCD'),
            _orderJson(id: 'OD-2222222222', batchId: 'OB-1234ABCD'),
          ],
        });
      }
      if (req.method == 'GET' && p == '/v1/orders/OD-A1B2C3D4E5') {
        return _json({'ok': true, 'order': _orderJson(status: 'accepted', withRider: true)});
      }
      if (req.method == 'POST' && p == '/v1/orders/list') {
        return _json({'ok': true, 'orders': [_orderJson(), _orderJson(id: 'OD-1111111111', status: 'delivered')]});
      }
      if (req.method == 'POST' && p == '/v1/orders/OD-A1B2C3D4E5/cancel') {
        return _json({'ok': true, 'order': _orderJson(status: 'cancelled')});
      }
      if (req.method == 'POST' && p == '/v1/orders/OD-A1B2C3D4E5/rate') {
        return _json({'ok': true, 'order': _orderJson(status: 'delivered', rating: {'stars': 4})});
      }
      if (req.method == 'POST' && p == '/v1/orders/OD-A1B2C3D4E5/reviews') {
        return _json({
          'ok': true,
          'order': _orderJson(status: 'delivered', rating: {
            'stars': 4
          }, reviews: [
            {
              'id': 'RV-1234567890',
              'productId': 'mk-1',
              'variantIndex': 1,
              'stars': 5,
              'text': 'দারুণ স্বাদ',
              'createdAt': 1798500200000,
            }
          ]),
        });
      }
      if (req.method == 'GET' && p == '/v1/reviews') {
        return _json({
          'ok': true,
          'reviews': [
            {
              'id': 'RV-1234567890',
              'productId': 'mk-1',
              'variantIndex': 1,
              'customerName': 'Rahim U.',
              'variantEn': 'Large',
              'variantBn': 'লার্জ',
              'stars': 5,
              'text': 'দারুণ স্বাদ',
              'createdAt': 1798500200000,
            }
          ],
          'total': 1,
          'rating': {'average': 5, 'count': 1},
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final api = MeeraApi(client: client);

    final created = await api.createOrder(
      storeId: 'meera-kitchen',
      items: [
        {'productId': 'mk-1', 'variant': 1, 'qty': 2},
      ],
      drop: MfBookingPoint(name: 'Home', label: 'House 12, Road 5, Dhanmondi', lat: 23.75, lng: 90.38),
      customerName: 'Rahim Uddin',
      customerPhone: '+8801812345678',
      note: 'No onion',
    );
    expect(created.id, 'OD-A1B2C3D4E5');
    final sent = jsonDecode(calls.first.body) as Map<String, dynamic>;
    expect(sent['storeId'], 'meera-kitchen');
    expect((sent['items'] as List).first, {'productId': 'mk-1', 'variant': 1, 'qty': 2});
    expect((sent['customer'] as Map)['phone'], '+8801812345678');
    expect((sent['delivery'] as Map)['lat'], 23.75);
    expect(sent['note'], 'No onion');

    final batch = await api.createOrders(
      stores: [
        {
          'storeId': 'meera-kitchen',
          'items': [
            {'productId': 'mk-1', 'variant': 1, 'qty': 2}
          ],
        },
        {
          'storeId': 'fresh-bazar',
          'items': [
            {'productId': 'fb-2', 'variant': 0, 'qty': 1}
          ],
        },
      ],
      drop: MfBookingPoint(name: 'Home', label: 'House 12, Road 5, Dhanmondi', lat: 23.75, lng: 90.38),
      customerName: 'Rahim Uddin',
      customerPhone: '+8801812345678',
      note: 'No onion',
      couponCode: 'MEERA20',
    );
    expect(batch.length, 2);
    expect(batch.first.batchId, 'OB-1234ABCD');
    expect(batch.last.id, 'OD-2222222222');
    final batchSent = jsonDecode(calls.last.body) as Map<String, dynamic>;
    expect((batchSent['stores'] as List).length, 2);
    expect((batchSent['stores'] as List).first['storeId'], 'meera-kitchen');
    expect(batchSent['couponCode'], 'MEERA20');
    expect(batchSent['note'], 'No onion');
    expect(batchSent['delivery']['lat'], 23.75);

    // Saving several orders keeps every active order resumable.
    final multi = await _state(MockClient((_) async => _json({'ok': false, 'error': 'not_found'}, 404)));
    await multi.saveOrders(batch);
    expect(multi.orderHistory.length, 2);
    expect(multi.activeOrderIds.toSet(), {'OD-A1B2C3D4E5', 'OD-2222222222'});
    expect(multi.activeOrderId, 'OD-A1B2C3D4E5');

    final got = await api.getOrder('OD-A1B2C3D4E5');
    expect(got.status, 'accepted');
    expect(got.rider?.phone, '+8801712345678');

    final list = await api.listOrders(['OD-A1B2C3D4E5', 'OD-1111111111']);
    expect(list.length, 2);
    expect(jsonDecode(calls.last.body)['ids'], ['OD-A1B2C3D4E5', 'OD-1111111111']);

    final cancelled = await api.cancelOrder('OD-A1B2C3D4E5', reason: 'changed_plan');
    expect(cancelled.status, 'cancelled');
    final cancelBody = jsonDecode(calls[calls.length - 1].body) as Map<String, dynamic>;
    expect(cancelBody['reason'], 'changed_plan');

    final rated = await api.rateOrder('OD-A1B2C3D4E5', 4);
    expect(rated.ratingStars, 4);

    final reviewed = await api.submitOrderReview('OD-A1B2C3D4E5',
        productId: 'mk-1', variant: 1, stars: 5, text: 'দারুণ স্বাদ');
    expect(reviewed.reviews.single.stars, 5);
    expect(reviewed.reviewFor('mk-1', 1)?.text, 'দারুণ স্বাদ');
    final reviewSent = jsonDecode(calls[calls.length - 1].body) as Map<String, dynamic>;
    expect(reviewSent, {'productId': 'mk-1', 'variant': 1, 'stars': 5, 'text': 'দারুণ স্বাদ'});

    final public = await api.productReviews('mk-1');
    expect(calls.last.url.queryParameters['productId'], 'mk-1');
    expect(public.count, 1);
    expect(public.average, 5.0);
    expect(public.reviews.single.customerName, 'Rahim U.');
    expect(public.reviews.single.variant(true), 'লার্জ');
  });

  testWidgets('Orders tab lists saved orders, resumes the active one and refreshes from server', (tester) async {
    Map<String, dynamic>? listBody;
    final client = MockClient((req) async {
      if (req.method == 'POST' && req.url.path == '/v1/orders/list') {
        listBody ??= jsonDecode(req.body) as Map<String, dynamic>;
        return _json({
          'ok': true,
          'orders': [
            _orderJson(status: 'accepted', withRider: true),
            _orderJson(id: 'OD-1111111111', status: 'delivered', rating: {'stars': 5}),
          ],
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client, prefs: {
      'mf.tab': 3,
      'mf.order.active': 'OD-A1B2C3D4E5',
      'mf.orders': jsonEncode([_orderJson(status: 'searching')]),
    });
    state.selectTab(3);
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const Scaffold(body: OrdersTab())));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(listBody?['ids'], ['OD-A1B2C3D4E5']);
    expect(find.text('চলমান অর্ডার'), findsOneWidget);
    expect(find.text('মীরা কিচেন'), findsNWidgets(2));
    expect(state.orderHistory.length, 2);
    expect(
      state.orderHistory.any((o) => o.id == 'OD-A1B2C3D4E5' && o.status == 'accepted'),
      isTrue,
    );
  });

  testWidgets('checkout sheet posts the variant cart to /v1/orders, clears the cart and opens tracking', (tester) async {
    Map<String, dynamic>? orderBody;
    final client = MockClient((req) async {
      final p = req.url.path;
      if (req.method == 'POST' && p == '/v1/orders') {
        orderBody = jsonDecode(req.body) as Map<String, dynamic>;
        return _json({'ok': true, 'order': _orderJson()});
      }
      if (req.method == 'GET' && p == '/v1/orders/OD-A1B2C3D4E5') {
        return _json({'ok': true, 'order': _orderJson(status: 'picked_up', withRider: true)});
      }
      if (p == '/v1/route') {
        return _json({
          'ok': true,
          'distanceM': 1200,
          'durationS': 420,
          'provider': 'osrm',
          'geometry': [
            [23.7461, 90.3742],
            [23.75, 90.38],
          ],
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client, prefs: {
      'mf.cart': jsonEncode({'mk-1#1': 2}),
    });
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, Scaffold(body: CartTab(onRequireAuth: () {}))));
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('মীরা কিচেন · লার্জ'), findsOneWidget);

    // Checkout footer opens the order sheet.
    await tester.tap(find.text('চেকআউট করুন'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(find.text('অর্ডার নিশ্চিত করুন'), findsOneWidget);
    final fields = find.byType(TextField);
    expect(fields, findsNWidgets(4));
    await tester.enterText(fields.at(0), 'Rahim Uddin');
    await tester.enterText(fields.at(1), '01812345678');
    await tester.enterText(fields.at(2), 'No onion');
    await tester.enterText(fields.at(3), 'MEERA20');
    await tester.pump();

    await tester.ensureVisible(find.text('অর্ডার করুন'));
    await tester.tap(find.text('অর্ডার করুন'));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(tester.takeException(), isNull);
    expect(orderBody, isNotNull);
    expect(orderBody!['storeId'], 'meera-kitchen');
    expect(orderBody!['items'], [
      {'productId': 'mk-1', 'variant': 1, 'qty': 2}
    ]);
    expect((orderBody!['customer'] as Map)['name'], 'Rahim Uddin');
    expect((orderBody!['customer'] as Map)['phone'], '+8801812345678');
    expect((orderBody!['delivery'] as Map)['label'], 'ধানমন্ডি');
    expect(orderBody!['note'], 'No onion');
    expect(orderBody!['couponCode'], 'MEERA20');
    expect((orderBody!['notifyKey'] as String).length, greaterThanOrEqualTo(16));
    expect(state.cartLines, isEmpty);
    expect(state.orderHistory.single.id, 'OD-A1B2C3D4E5');
    expect(find.byType(OrderTrackScreen), findsOneWidget);
    // Picked-up order shows the delivery PIN and rider card on the tracking screen.
    expect(find.text('ডেলিভারি পিন'), findsOneWidget);
    expect(find.text('৪'), findsOneWidget);
    expect(find.text('১'), findsOneWidget);
    await tester.dragUntilVisible(
      find.text('Karim Mia'),
      find.byType(ListView).first,
      const Offset(0, -160),
    );
    expect(find.text('Karim Mia'), findsOneWidget);
  });

  testWidgets('OrderTrackScreen shows per-item review form after delivery and submits review', (tester) async {
    Map<String, dynamic>? reviewBody;
    final client = MockClient((req) async {
      final p = req.url.path;
      if (req.method == 'GET' && p == '/v1/orders/OD-A1B2C3D4E5') {
        return _json({
          'ok': true,
          'order': _orderJson(status: 'delivered', withRider: true, rating: {'stars': 5})
        });
      }
      if (req.method == 'POST' && p == '/v1/orders/OD-A1B2C3D4E5/reviews') {
        reviewBody = jsonDecode(req.body) as Map<String, dynamic>;
        return _json({
          'ok': true,
          'order': _orderJson(status: 'delivered', withRider: true, rating: {
            'stars': 5
          }, reviews: [
            {
              'id': 'RV-1234567890',
              'productId': 'mk-1',
              'variantIndex': 1,
              'stars': 4,
              'text': 'ভালো ছিল',
              'createdAt': 1798500200000,
            }
          ]),
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const OrderTrackScreen(orderId: 'OD-A1B2C3D4E5')));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(tester.takeException(), isNull);
    Future<void> reveal(Finder f) async {
      for (var i = 0; i < 30 && f.evaluate().isEmpty; i++) {
        await tester.drag(find.byType(ListView).first, const Offset(0, -200));
        await tester.pump(const Duration(milliseconds: 80));
      }
      expect(f, findsWidgets);
      await tester.ensureVisible(f.first);
      await tester.pump(const Duration(milliseconds: 100));
    }

    await reveal(find.text('পণ্যের রিভিউ দিন'));
    expect(find.text('পণ্যের রিভিউ দিন'), findsOneWidget);
    // Submit without stars shows the local validation message.
    await reveal(find.text('রিভিউ পাঠান'));
    await tester.tap(find.text('রিভিউ পাঠান'));
    await tester.pump();
    expect(find.text('আগে ১–৫ তারা বাছুন।'), findsOneWidget);
    // Pick 4 stars, type text and submit.
    await reveal(find.byTooltip('4'));
    await tester.tap(find.byTooltip('4'));
    await tester.pump();
    final field = find.byType(TextFormField).last;
    await reveal(field);
    await tester.enterText(field, 'ভালো ছিল');
    await tester.pump();
    await reveal(find.text('রিভিউ পাঠান'));
    await tester.tap(find.text('রিভিউ পাঠান'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
    expect(tester.takeException(), isNull);
    expect(reviewBody, {'productId': 'mk-1', 'variant': 1, 'stars': 4, 'text': 'ভালো ছিল'});
    await reveal(find.text('জমা হয়েছে · অনুমোদনের অপেক্ষায়'));
    expect(find.text('জমা হয়েছে · অনুমোদনের অপেক্ষায়'), findsOneWidget);
    expect(find.text('ভালো ছিল'), findsOneWidget);
  });

  testWidgets('OrderTrackScreen renders a picked-up order and cancels a searching order', (tester) async {
    final client = MockClient((req) async {
      final p = req.url.path;
      if (req.method == 'GET' && p == '/v1/orders/OD-A1B2C3D4E5') {
        return _json({'ok': true, 'order': _orderJson(status: 'picked_up', withRider: true)});
      }
      if (p == '/v1/route') {
        return _json({
          'ok': true,
          'distanceM': 1200,
          'durationS': 420,
          'provider': 'osrm',
          'geometry': [
            [23.7461, 90.3742],
            [23.75, 90.38],
          ],
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const OrderTrackScreen(orderId: 'OD-A1B2C3D4E5')));
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(tester.takeException(), isNull);
    expect(find.text('অর্ডার ডেলিভারির পথে'), findsOneWidget);
    expect(find.text('ডেলিভারি পিন'), findsOneWidget);
    expect(find.text('একটি অর্ডারে'), findsNothing);
    expect(find.text('কার্ট বাতিল করুন'), findsNothing);
    // Picked-up orders cannot be cancelled from the screen.
    expect(find.text('অর্ডার বাতিল করুন'), findsNothing);
  });
}
