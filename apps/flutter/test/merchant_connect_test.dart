// Live Admin/Merchant portal connections: coupons, store availability,
// merchant order stage and store rejection reasons on the customer app.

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
import 'package:meera_customer/screens/offers_tab.dart';
import 'package:meera_customer/screens/order_track_screen.dart';
import 'package:meera_customer/screens/store_screen.dart';
import 'package:meera_customer/widgets/order_parts.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response _json(Map<String, dynamic> body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

Future<AppState> _state(http.Client client, {bool bn = true}) async {
  SharedPreferences.setMockInitialValues({
    'mf.onboarded': true,
    'mf.lang': bn ? 'bn' : 'en',
    'mf.area': 'dhanmondi',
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

const _liveCoupons = [
  {
    'code': 'EID10',
    'kind': 'percent',
    'value': 10,
    'cap': 50,
    'min': 200,
    'c1': '#C8440B',
    'c2': '#F4A300',
    'emoji': '🎉',
    'titleEn': 'Eid 10% off',
    'titleBn': 'ঈদে ১০% ছাড়',
    'descEn': '10% off up to ৳50, min ৳200',
    'descBn': '১০% ছাড় সর্বোচ্চ ৳৫০, ন্যূনতম ৳২০০',
  },
];

Map<String, dynamic> _orderJson({
  String status = 'searching',
  String merchantStatus = '',
  String merchantRejectReason = '',
}) =>
    {
      'id': 'OD-A1B2C3D4E5',
      'kind': 'order',
      'service': 'food',
      'status': status,
      'payment': 'cash',
      'store': {
        'id': 'M-ST1',
        'service': 'food',
        'en': 'Rahima Kitchen',
        'bn': 'রহিমা কিচেন',
        'emoji': '🍛',
        'fee': 40,
        'areaEn': 'Mirpur',
        'areaBn': 'মিরপুর',
        'lat': 23.8,
        'lng': 90.3,
      },
      'pickup': {'name': 'Rahima Kitchen', 'label': 'Rahima Kitchen, Mirpur', 'lat': 23.8, 'lng': 90.3},
      'drop': {'name': 'Home', 'label': 'House 12, Dhanmondi', 'lat': 23.75, 'lng': 90.38},
      'items': [
        {
          'productId': 'P-1',
          'variantIndex': 0,
          'nameEn': 'Kacchi',
          'nameBn': 'কাচ্চি',
          'emoji': '🍛',
          'unitPrice': 300,
          'qty': 1,
          'lineTotal': 300,
        },
      ],
      'itemCount': 1,
      'subtotal': 300,
      'deliveryFee': 40,
      'discount': 0,
      'total': 340,
      'distanceM': 1200,
      'durationS': 480,
      'km': 1.2,
      'deliveryOtp': '4821',
      'customer': {'name': 'Rahim', 'phone': '+8801812345678'},
      'note': '',
      'createdAt': 1798500000000,
      'updatedAt': 1798500100000,
      'expiresAt': 1798500120000,
      if (merchantStatus.isNotEmpty) 'merchantStatus': merchantStatus,
      if (merchantRejectReason.isNotEmpty) 'merchantRejectReason': merchantRejectReason,
    };

void main() {
  test('MfOrder parses merchant stage and rejection reason and round-trips them', () {
    final preparing = MfOrder.fromJson(_orderJson(merchantStatus: 'preparing'));
    expect(preparing.merchantStatus, 'preparing');
    expect(preparing.isMerchantRejected, isFalse);
    expect(MfOrder.fromJson(preparing.toJson()).merchantStatus, 'preparing');

    final rejected = MfOrder.fromJson(_orderJson(
      status: 'cancelled',
      merchantStatus: 'rejected',
      merchantRejectReason: 'Out of stock today',
    ));
    expect(rejected.isMerchantRejected, isTrue);
    expect(rejected.merchantRejectReason, 'Out of stock today');
    expect(rejected.canCancel, isFalse);
    final again = MfOrder.fromJson(rejected.toJson());
    expect(again.merchantStatus, 'rejected');
    expect(again.merchantRejectReason, 'Out of stock today');
  });

  test('store availability parses from bundled/live JSON', () {
    final live = mfLiveStoreFromJson({
      'id': 'M-ST1',
      'service': 'shop',
      'category': 'toy',
      'name': 'Rahima Store',
      'nameBn': 'রহিমা স্টোর',
      'area': 'Mirpur',
      'areaBn': 'মিরপুর',
      'deliveryFee': 60,
      'open': false,
      'status': 'paused',
      'acceptingOrders': false,
      'prepMinutes': 35,
      'notice': 'Back at 6 PM',
      'noticeBn': 'বিকাল ৬টায় খুলব',
      'openHours': '10 AM - 10 PM',
    })!;
    expect(live.isOpen, isFalse);
    expect(live.status, 'paused');
    expect(live.prepMinutes, 35);
    expect(live.notice(false), 'Back at 6 PM');
    expect(live.notice(true), 'বিকাল ৬টায় খুলব');
    expect(live.openHours, '10 AM - 10 PM');

    final bundled = MfStore.fromJson({
      'id': 's1',
      'service': 'food',
      'en': 'Shop',
      'bn': 'দোকান',
      'fee': 40,
    });
    expect(bundled.isOpen, isTrue);
    expect(bundled.prepMinutes, 0);
  });

  test('MeeraApi.publicCoupons parses live public coupons', () async {
    final calls = <http.Request>[];
    final api = MeeraApi(client: MockClient((req) async {
      calls.add(req);
      if (req.url.path == '/v1/coupons') return _json({'ok': true, 'coupons': _liveCoupons, 'total': 1});
      return _json({'ok': false, 'error': 'not_found'}, 404);
    }));
    final list = await api.publicCoupons();
    expect(calls.single.method, 'GET');
    expect(list.length, 1);
    expect(list.single.code, 'EID10');
    expect(list.single.title(true), 'ঈদে ১০% ছাড়');
    expect(list.single.min, 200);
  });

  test('AppState.refreshOffers uses the live coupon list (including an empty list)', () async {
    List<Map<String, dynamic>> coupons = _liveCoupons;
    var fail = false;
    final client = MockClient((req) async {
      if (req.url.path == '/v1/coupons') {
        if (fail) return _json({'ok': false, 'error': 'server_error'}, 500);
        return _json({'ok': true, 'coupons': coupons, 'total': coupons.length});
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    expect(state.offersLoaded, isFalse);
    expect(state.offers.length, 3); // bundled fallback

    await state.refreshOffers();
    expect(state.offersLoaded, isTrue);
    expect(state.offers.map((o) => o.code).toList(), ['EID10']);

    coupons = [];
    await state.refreshOffers();
    expect(state.offersLoaded, isTrue);
    expect(state.offers, isEmpty);

    fail = true;
    await state.refreshOffers();
    expect(state.offers, isEmpty); // previous live result kept on failure
  });

  test('mfOrderMerchantHint and mfOrderErrorText cover merchant stages and pauses', () async {
    final state = await _state(MockClient((req) async => _json({'ok': false, 'error': 'not_found'}, 404)));
    expect(
      mfOrderMerchantHint(state, MfOrder.fromJson(_orderJson(merchantStatus: 'new'))),
      state.t('orderMerchantNew'),
    );
    expect(
      mfOrderMerchantHint(state, MfOrder.fromJson(_orderJson(status: 'accepted', merchantStatus: 'preparing'))),
      state.t('orderMerchantPreparing'),
    );
    expect(
      mfOrderMerchantHint(state, MfOrder.fromJson(_orderJson(status: 'picked_up', merchantStatus: 'ready'))),
      isEmpty,
    );
    expect(
      mfOrderMerchantHint(state, MfOrder.fromJson(_orderJson(status: 'cancelled', merchantStatus: 'rejected'))),
      isEmpty,
    );
    expect(
      mfOrderStatusText(
        state,
        MfOrder.fromJson(_orderJson(
          status: 'cancelled',
          merchantStatus: 'rejected',
          merchantRejectReason: 'Out of stock today',
        )),
      ),
      state.t('orderStatusMerchantRejected'),
    );
    expect(mfOrderErrorText(state, ApiException('store_paused')), state.t('orderStorePaused'));
  });

  testWidgets('OffersScreen renders live coupons and the empty live state', (tester) async {
    var coupons = _liveCoupons;
    final client = MockClient((req) async {
      if (req.url.path == '/v1/coupons') return _json({'ok': true, 'coupons': coupons, 'total': coupons.length});
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    await tester.pumpWidget(_app(state, const Scaffold(body: OffersScreen())));
    await tester.pumpAndSettle();
    expect(find.text('ঈদে ১০% ছাড়'), findsOneWidget);
    expect(find.text('EID10'), findsOneWidget);
    expect(find.text('MEERA20'), findsNothing);

    coupons = [];
    await state.refreshOffers();
    await tester.pumpAndSettle();
    expect(find.text('এখন কোনো অফার নেই'), findsOneWidget);
    expect(find.text('EID10'), findsNothing);
  });

  testWidgets('StoreScreen shows the paused banner, notice and prep time', (tester) async {
    final client = MockClient((req) async {
      if (req.url.path == '/v1/catalog/products') {
        return _json({
          'ok': true,
          'stores': [
            {
              'id': 'M-ST1',
              'service': 'shop',
              'category': 'toy',
              'name': 'Rahima Store',
              'nameBn': 'রহিমা স্টোর',
              'area': 'Mirpur',
              'areaBn': 'মিরপুর',
              'deliveryFee': 60,
              'open': false,
              'status': 'paused',
              'acceptingOrders': false,
              'prepMinutes': 35,
              'notice': 'Back at 6 PM',
              'noticeBn': 'বিকাল ৬টায় খুলব',
              'openHours': '10 AM - 10 PM',
            },
          ],
          'products': [
            {
              'id': 'P-ST1',
              'storeId': 'M-ST1',
              'category': 'toy',
              'name': 'Toy car',
              'nameBn': 'খেলনা গাড়ি',
              'price': 400,
              'stock': 5,
            },
          ],
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });
    final state = await _state(client);
    await state.refreshCatalog();
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(_app(state, const StoreScreen(storeId: 'M-ST1')));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('দোকানটি সাময়িক বন্ধ'), findsOneWidget);
    expect(find.text('বিকাল ৬টায় খুলব'), findsOneWidget);
    expect(find.text('প্রস্তুতির সময়'), findsOneWidget);
    expect(find.text('৩৫ মিনিট'), findsOneWidget);

    expect(state.catalog.store('M-ST1')!.isOpen, isFalse);
  });

  testWidgets('OrderTrackScreen shows the merchant preparation hint', (tester) async {
    var order = _orderJson(status: 'accepted', merchantStatus: 'preparing');
    final client = MockClient((req) async {
      final p = req.url.path;
      if (req.method == 'GET' && p == '/v1/orders/OD-A1B2C3D4E5') {
        return _json({'ok': true, 'order': order});
      }
      if (p == '/v1/route') {
        return _json({
          'ok': true,
          'distanceM': 1200,
          'durationS': 420,
          'provider': 'osrm',
          'geometry': [
            [23.8, 90.3],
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
    expect(find.text('দোকান আপনার অর্ডার তৈরি করছে।'), findsOneWidget);
  });
}
