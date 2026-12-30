import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:meera_merchant/app.dart';
import 'package:meera_merchant/core/api.dart';
import 'package:meera_merchant/core/state.dart';
import 'package:meera_merchant/core/theme.dart';
import 'package:meera_merchant/screens/login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response _json(Map<String, dynamic> body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

Map<String, dynamic> _fees() => {
      'ok': true,
      'fees': {
        'merchant': {
          'payoutFeeBdt': 10,
          'payoutFeePct': 0,
          'minPayoutBdt': 100,
          'payoutScheduleBn': 'প্রতি সোমবার',
          'payoutScheduleEn': 'Every Monday',
          'noteBn': '',
          'noteEn': '',
          'categories': [
            {'id': 'food', 'nameBn': 'খাবার', 'nameEn': 'Food', 'pct': 18},
            {'id': 'grocery', 'nameBn': 'গ্রোসারি', 'nameEn': 'Grocery', 'pct': 12},
          ],
        },
      },
    };

Map<String, dynamic> _app(String status) => {
      'id': 'M-ABCDEF',
      'type': 'merchant',
      'status': status,
      'issues': status == 'needs_info'
          ? [
              {'field': 'nidNumber', 'code': 'invalid_nid'},
            ]
          : [],
      'submittedAt': 1798500000000,
      'updatedAt': 1798500000000,
      'reviewDueAt': status == 'pending_review' ? 1798586400000 : 0,
      'data': {
        'ownerName': 'রহিম উদ্দিন',
        'shopName': 'রহিম স্টোর',
        'category': 'grocery',
        'phone': '+8801712345678',
        'email': 'rahim@example.com',
        'presentAddress': {'areaId': 'dhanmondi', 'line': 'বাসা ১২, রোড ৫'},
        'account': {'method': 'bkash', 'name': 'রহিম উদ্দিন', 'number': '01712345678', 'bankName': ''},
      },
    };

Map<String, dynamic> _order() => {
      'id': 'OD-ABCDEF1234',
      'service': 'food',
      'status': 'accepted',
      'merchantStatus': 'new',
      'items': [
        {'nameEn': 'Kacchi Biryani', 'nameBn': 'কাচ্চি বিরিয়ানি', 'qty': 2, 'unitPrice': 250, 'lineTotal': 500},
      ],
      'itemCount': 2,
      'subtotal': 500,
      'deliveryFee': 60,
      'discount': 0,
      'total': 560,
      'note': 'কম ঝাল',
      'customer': {'name': 'করিম', 'phone': '+8801812345678'},
      'drop': {'label': 'ধানমন্ডি ২৭'},
      'createdAt': 1798500000000,
    };

http.Client _fakeApi(String status, {bool unknownPhone = false}) => MockClient((req) async {
      final path = req.url.path;
      final method = req.method;
      if (path == '/v1/partner/auth/otp/request' && unknownPhone) {
        return _json({'ok': false, 'error': 'not_found'}, 404);
      }
      if (path == '/v1/partner/fees') return _json(_fees());
      if (path == '/v1/app/latest/merchant') {
        return _json({'ok': true, 'version': '2.0.0', 'tag': 'merchant-v2.0.0', 'apkUrl': 'https://example.test/app.apk', 'size': 10});
      }
      if (path == '/v1/partner/me') {
        return _json({'ok': true, 'application': _app(status), 'fees': _fees()['fees'], 'ledgerBalance': 0, 'ledgerCount': 0});
      }
      if (path == '/v1/partner/orders' && method == 'GET') {
        return _json({
          'ok': true,
          'orders': status == 'approved' ? [_order()] : [],
          'stats': {'total': 1, 'new': 1, 'accepted': 0, 'preparing': 0, 'ready': 0, 'rejected': 0, 'delivered': 0, 'cancelled': 0, 'active': 1},
          'store': {'status': 'open', 'prepMinutes': 20},
          'limited': false,
        });
      }
      if (path == '/v1/partner/store') return _json({'ok': true, 'store': {'status': 'open', 'prepMinutes': 20}});
      if (path == '/v1/partner/products') {
        return _json({
          'ok': true,
          'limit': 40,
          'products': [
            {
              'id': 'pr-1',
              'name': 'Miniket Rice',
              'nameBn': 'মিনিকেট চাল',
              'category': 'grocery',
              'price': 65,
              'unit': 'kg',
              'stock': 10,
              'image': 'm1',
              'status': 'pending',
            },
          ],
        });
      }
      if (path == '/v1/partner/payouts') {
        return _json({
          'ok': true,
          'balance': 500,
          'reserved': 0,
          'available': 500,
          'payouts': [],
          'config': {'payoutFeeBdt': 10, 'payoutFeePct': 0, 'minPayoutBdt': 100, 'scheduleBn': 'প্রতি সোমবার', 'scheduleEn': 'Every Monday'},
          'account': {'method': 'bkash', 'name': 'রহিম উদ্দিন', 'number': '01712345678', 'bankName': ''},
        });
      }
      if (path == '/v1/partner/earnings') {
        return _json({
          'ok': true,
          'balance': 500,
          'entries': [
            {'id': 'le-1', 'at': 1798500000000, 'type': 'earning', 'amount': 560, 'title': 'অর্ডার #OD-ABCDEF1234', 'note': ''},
          ],
        });
      }
      if (path == '/v1/partner/insights') {
        return _json({
          'ok': true,
          'days': 7,
          'commissionPct': 12,
          'limited': false,
          'stats': {
            'ordersPlaced': 1,
            'deliveredOrders': 1,
            'cancelledOrders': 0,
            'grossSales': 560,
            'commissionEstimate': 67,
            'netEstimate': 493,
            'avgOrderValue': 560,
            'itemsSold': 2,
          },
          'byDay': [
            {'date': '2026-01-05', 'orders': 1, 'sales': 560},
          ],
          'topItems': [
            {'productId': 'pr-1', 'nameEn': 'Miniket Rice', 'nameBn': 'মিনিকেট চাল', 'qty': 2, 'sales': 130},
          ],
        });
      }
      return _json({'ok': false, 'error': 'not_found'}, 404);
    });

Future<MerchantState> _state(Map<String, Object> prefs, String status, {bool unknownPhone = false}) async {
  SharedPreferences.setMockInitialValues(prefs);
  final sp = await SharedPreferences.getInstance();
  final state = MerchantState(
    prefs: sp,
    api: MerchantApi(client: _fakeApi(status, unknownPhone: unknownPhone), baseUrl: 'https://api.test'),
  );
  state.restore();
  return state;
}

void main() {
  testWidgets('login mirrors the customer app with no extra text', (tester) async {
    final state = await _state({}, 'pending_review');
    await tester.pumpWidget(
      AppScope(
        state: state,
        child: MaterialApp(
          theme: MerchantTheme.light(),
          home: const LoginScreen(),
        ),
      ),
    );
    await tester.pump();

    expect(find.text('মীরা ফুডিতে স্বাগতম'), findsOneWidget);
    expect(find.text('OTP পাঠান'), findsOneWidget);
    expect(find.text('Google দিয়ে চালিয়ে যান'), findsOneWidget);
    expect(find.text('নতুন মার্চেন্ট? আবেদন করুন'), findsOneWidget);
    expect(find.textContaining('অতিথি'), findsNothing);
    expect(find.textContaining('MERCHANT'), findsNothing);
    expect(find.textContaining('ইমেইল'), findsNothing);

    // Invalid phone shows the inline error instead of calling the API.
    await tester.enterText(find.byType(TextField).first, '123');
    await tester.tap(find.text('OTP পাঠান'));
    await tester.pump();
    expect(find.textContaining('সঠিক ১১ সংখ্যার মোবাইল নম্বর'), findsOneWidget);

    // Registration entry opens the merchant application form.
    final link = find.text('নতুন মার্চেন্ট? আবেদন করুন');
    await tester.ensureVisible(link);
    await tester.pump();
    await tester.tap(link);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('মার্চেন্ট আবেদন'), findsOneWidget);
    expect(find.textContaining('মালিকের পূর্ণ নাম'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('pending merchant is gated on the status screen', (tester) async {
    final state = await _state({
      'mm.token': 'tok',
      'mm.application': jsonEncode(_app('pending_review')),
    }, 'pending_review');
    await tester.pumpWidget(MeeraMerchantApp(state: state));
    await tester.pump(const Duration(seconds: 3));
    await tester.pumpAndSettle();

    expect(find.text('আবেদন যাচাই হচ্ছে'), findsOneWidget);
    expect(find.text('M-ABCDEF'), findsOneWidget);
    expect(find.text('হোম'), findsNothing);

    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('approved merchant opens the native dashboard and all tabs', (tester) async {
    final state = await _state({
      'mm.token': 'tok',
      'mm.application': jsonEncode(_app('approved')),
    }, 'approved');
    await tester.pumpWidget(MeeraMerchantApp(state: state));
    await tester.pump(const Duration(seconds: 3));
    await tester.pumpAndSettle();

    // Home dashboard content from the live API.
    expect(find.textContaining('স্বাগতম'), findsOneWidget);
    expect(find.text('খোলা আছে'), findsWidgets);
    expect(find.text('হোম'), findsOneWidget);

    // Orders tab.
    await tester.tap(find.byIcon(Icons.receipt_long_outlined).last);
    await tester.pumpAndSettle();
    expect(find.text('#OD-ABCDEF1234'), findsOneWidget);
    expect(find.text('অর্ডার গ্রহণ করুন'), findsOneWidget);

    // Products tab.
    await tester.tap(find.byIcon(Icons.inventory_2_outlined).last);
    await tester.pumpAndSettle();
    expect(find.text('মিনিকেট চাল'), findsOneWidget);
    expect(find.text('নতুন পণ্য'), findsWidgets);

    // Earnings tab.
    await tester.tap(find.byIcon(Icons.account_balance_wallet_outlined).first);
    await tester.pumpAndSettle();
    expect(find.textContaining('মোট ব্যালেন্স'), findsWidgets);
    expect(find.text('উত্তোলনযোগ্য'), findsWidgets);
    expect(find.text('পেআউট চান'), findsOneWidget);

    // Profile tab.
    await tester.tap(find.byIcon(Icons.person_outline_rounded).last);
    await tester.pumpAndSettle();
    expect(find.text('প্রোফাইল'), findsWidgets);
    expect(find.text('M-ABCDEF'), findsOneWidget);
    expect(find.text('লগআউট'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('unknown phone number routes into merchant registration', (tester) async {
    final state = await _state({}, 'pending_review', unknownPhone: true);
    await tester.pumpWidget(
      AppScope(
        state: state,
        child: MaterialApp(
          theme: MerchantTheme.light(),
          home: const LoginScreen(),
        ),
      ),
    );
    await tester.pump();
    await tester.enterText(find.byType(TextField).first, '01712345678');
    await tester.tap(find.text('OTP পাঠান'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 600));
    expect(find.text('মার্চেন্ট আবেদন'), findsOneWidget);
    expect(find.textContaining('মালিকের পূর্ণ নাম'), findsOneWidget);
    expect(find.text('01712345678'), findsWidgets);

    await tester.pumpWidget(const SizedBox());
  });
}
