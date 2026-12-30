import 'package:flutter_test/flutter_test.dart';
import 'package:meera_merchant/core/api.dart';
import 'package:meera_merchant/core/app_release.dart';
import 'package:meera_merchant/core/areas.dart';
import 'package:meera_merchant/core/models.dart';
import 'package:meera_merchant/core/state.dart';
import 'package:meera_merchant/core/strings.dart';
import 'package:meera_merchant/core/ui.dart';
import 'package:meera_merchant/screens/login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<MerchantState> _makeState() async {
  SharedPreferences.setMockInitialValues({});
  final prefs = await SharedPreferences.getInstance();
  final state = MerchantState(prefs: prefs, api: MerchantApi(baseUrl: 'https://api.test'));
  state.restore();
  return state;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('phone helpers', () {
    test('normalizePhoneForApi handles local and 88-prefixed numbers', () {
      expect(normalizePhoneForApi('01712345678'), '+8801712345678');
      expect(normalizePhoneForApi('+8801712345678'), '+8801712345678');
      expect(normalizePhoneForApi('8801712345678'), '+8801712345678');
      expect(normalizePhoneForApi('01712-345678'), '+8801712345678');
      expect(normalizePhoneForApi('12345'), '12345');
    });

    test('isValidBdMobile accepts operator prefixes and rejects bad ones', () {
      expect(isValidBdMobile('01712345678'), isTrue);
      expect(isValidBdMobile('+8801912345678'), isTrue);
      expect(isValidBdMobile('01212345678'), isFalse);
      expect(isValidBdMobile('0171234567'), isFalse);
      expect(isValidBdMobile('017123456789'), isFalse);
    });

    test('displayPhone strips country code', () {
      expect(displayPhone('+8801712345678'), '01712345678');
      expect(displayPhone('8801712345678'), '01712345678');
      expect(displayPhone('01712345678'), '01712345678');
    });

    test('LoginScreen.normalisePhone', () {
      expect(LoginScreen.normalisePhone('+88 01712-345678'), '01712345678');
      expect(LoginScreen.normalisePhone('8801712345678'), '01712345678');
      expect(LoginScreen.normalisePhone('01712345678'), '01712345678');
      expect(LoginScreen.normalisePhone('01212345678'), isNull);
      expect(LoginScreen.normalisePhone(''), isNull);
    });
  });

  group('formatting', () {
    test('Bangla digits and money', () {
      expect(digitsFor(true, '01712345678'), '০১৭১২৩৪৫৬৭৮');
      expect(digitsFor(false, '01712345678'), '01712345678');
      expect(moneyFor(true, 320), '৳৩২০');
      expect(moneyFor(false, 320), '৳320');
      expect(moneyFor(false, 12.5), '৳12.5');
      expect(moneyGrouped(false, 12500), '৳12,500');
      expect(moneyGrouped(true, 12500), '৳১২,৫০০');
      expect(moneyGrouped(false, -1500), '-৳1,500');
      expect(pctFor(false, 18), '18%');
      expect(pctFor(false, 12.5), '12.5%');
      expect(countFor(false, 12500), '12,500');
      expect(countFor(false, 999), '999');
    });

    test('dates', () {
      final ms = DateTime(2026, 1, 5, 9, 7).millisecondsSinceEpoch;
      expect(dateTimeFor(false, ms, short: true), '05/01 09:07');
      expect(dateTimeFor(false, ms), '05/01/2026 09:07');
      expect(clockFor(false, ms), '09:07');
      expect(dayMonthFor(false, '2026-01-05'), '05/01');
      expect(dateTimeFor(false, 0), '—');
    });
  });

  group('app release version compare', () {
    test('newer versions', () {
      expect(mfIsNewerVersion('2.0.0', '1.0.1'), isTrue);
      expect(mfIsNewerVersion('2.0.0', '2.0.0'), isFalse);
      expect(mfIsNewerVersion('1.9.9', '1.10.0'), isFalse);
      expect(mfIsNewerVersion('v2.1.0+5', '2.0.9+3'), isTrue);
      expect(mfIsNewerVersion('1.0.1', '1.0.1+1'), isFalse);
      expect(mfIsNewerVersion('', '1.0.0'), isFalse);
    });

    test('release parsing', () {
      final r = MfAppRelease.fromJson({
        'version': '2.0.0',
        'tag': 'merchant-v2.0.0',
        'apkUrl': 'https://example.test/x.apk',
        'size': 20000000,
        'sha256': 'A' * 64,
        'notes': 'Native app',
      });
      expect(r.hasApk, isTrue);
      expect(r.apkFileName, 'MeeraFoodiMerchant-v2.0.0.apk');
      expect(r.sizeLabel, '19.1 MB');
      expect(r.sha256, 'a' * 64);
      expect(MfAppRelease.fromJson({'version': '', 'apkUrl': ''}).hasApk, isFalse);
    });
  });

  group('areas', () {
    test('15 partner areas with unique ids', () {
      expect(kPartnerAreas.length, 15);
      expect(kPartnerAreas.map((a) => a.id).toSet().length, 15);
      expect(kPartnerAreas.first.id, 'dhanmondi');
      expect(partnerAreaById('gulshan')?.en, 'Gulshan');
      expect(areaLabelFor(true, 'gulshan'), 'গুলশান');
      expect(areaLabelFor(false, 'gulshan'), 'Gulshan');
      expect(areaLabelFor(false, 'unknown-id'), 'unknown-id');
    });
  });

  group('models', () {
    test('MfApplication parses issues and resubmit ability', () {
      final app = MfApplication.tryParse({
        'id': 'M-ABCDEF',
        'type': 'merchant',
        'status': 'needs_info',
        'issues': [
          {'field': 'nidNumber', 'code': 'invalid_nid'},
        ],
        'reviewNote': 'Fix NID',
        'data': {
          'ownerName': 'Rahima Begum',
          'shopName': 'Rahima Store',
          'category': 'grocery',
          'phone': '+8801712345678',
          'presentAddress': {'areaId': 'dhanmondi', 'line': 'House 12, Road 5'},
          'account': {'method': 'bkash', 'name': 'Rahima', 'number': '01712345678', 'bankName': ''},
        },
      })!;
      expect(app.isApproved, isFalse);
      expect(app.canResubmit, isTrue);
      expect(app.issues.single.field, 'nidNumber');
      expect(app.shopName, 'Rahima Store');
      expect(app.payoutAccount.isComplete, isTrue);
      expect(MfApplication.tryParse({'id': ''}), isNull);
    });

    test('MfOrder parses items, customer, rider and flags', () {
      final o = MfOrder.fromJson({
        'id': 'OD-ABCDEF1234',
        'service': 'food',
        'status': 'accepted',
        'merchantStatus': 'new',
        'items': [
          {'nameEn': 'Kacchi', 'nameBn': 'কাচ্চি', 'qty': 2, 'unitPrice': 250, 'lineTotal': 500},
        ],
        'itemCount': 2,
        'subtotal': 500,
        'deliveryFee': 60,
        'discount': 20,
        'total': 540,
        'customer': {'name': 'Rahim', 'phone': '+8801812345678'},
        'drop': {'label': 'Dhanmondi 27'},
        'rider': {'name': 'Karim', 'phone': '+8801912345678'},
        'createdAt': 1798500000000,
      });
      expect(o.needsAction, isTrue);
      expect(o.isTerminal, isFalse);
      expect(o.items.single.name(true), 'কাচ্চি');
      expect(o.items.single.lineTotal, 500);
      expect(o.customerPhone, '+8801812345678');
      expect(o.riderName, 'Karim');
      expect(o.total, 540);
      final cancelled = MfOrder.fromJson({'id': 'OD-1', 'status': 'cancelled', 'merchantStatus': 'rejected'});
      expect(cancelled.isCancelled, isTrue);
      expect(cancelled.needsAction, isFalse);
    });

    test('store, product, insights and payout parsing', () {
      final st = MfStoreState.fromJson({
        'status': 'paused',
        'pausedUntil': DateTime.now().millisecondsSinceEpoch + 600000,
        'prepMinutes': 25,
        'note': 'Back soon',
        'noteBn': 'শীঘ্রই ফিরছি',
        'openHours': '9 AM - 10 PM',
      });
      expect(st.status, 'paused');
      expect(st.prepMinutes, 25);
      expect(st.displayNote(true), 'শীঘ্রই ফিরছি');
      expect(st.displayNote(false), 'Back soon');

      final p = MfProduct.fromJson({
        'id': 'pr-1',
        'name': 'Rice',
        'nameBn': 'চাল',
        'category': 'grocery',
        'price': 65,
        'unit': 'kg',
        'stock': 10,
        'image': 'media:abc',
        'status': 'pending',
      });
      expect(p.displayName(true), 'চাল');
      expect(p.displayName(false), 'Rice');
      expect(p.stock, 10);

      final ins = MfInsights.fromJson({
        'days': 7,
        'commissionPct': 12,
        'stats': {
          'ordersPlaced': 4,
          'deliveredOrders': 3,
          'cancelledOrders': 1,
          'grossSales': 1500,
          'commissionEstimate': 180,
          'netEstimate': 1320,
          'avgOrderValue': 500,
          'itemsSold': 9,
        },
        'byDay': [
          {'date': '2026-01-05', 'orders': 2, 'sales': 1000},
        ],
        'topItems': [
          {'productId': 'pr-1', 'nameEn': 'Rice', 'nameBn': 'চাল', 'qty': 4, 'sales': 260},
        ],
      });
      expect(ins.stats.grossSales, 1500);
      expect(ins.byDay.single.sales, 1000);
      expect(ins.topItems.single.name(false), 'Rice');
      expect(ins.topItems.single.name(true), 'চাল');

      final pay = MfPayoutSummary.fromJson({
        'balance': 5000,
        'reserved': 1000,
        'available': 4000,
        'config': {'payoutFeeBdt': 10, 'payoutFeePct': 1, 'minPayoutBdt': 500, 'scheduleEn': 'Sun & Wed', 'scheduleBn': 'রবি ও বুধ'},
        'account': {'method': 'nagad', 'name': 'Rahima', 'number': '01712345678', 'bankName': ''},
        'payouts': [
          {'id': 'po-1', 'amount': 2000, 'fee': 30, 'netAmount': 1970, 'status': 'pending', 'requestedAt': 1798500000000},
        ],
      });
      expect(pay.available, 4000);
      expect(pay.minPayoutBdt, 500);
      expect(pay.payouts.single.netAmount, 1970);
      expect(pay.account?.method, 'nagad');
    });
  });

  group('UI labels', () {
    late MerchantState state;
    setUp(() async {
      state = await _makeState();
    });

    test('order status prefers delivery lifecycle and merchant workflow', () {
      final delivered = MfOrder.fromJson({'id': 'OD-1', 'status': 'delivered', 'merchantStatus': 'ready'});
      expect(orderStatusText(state, delivered), state.t('orderStatusDelivered'));
      final freshly = MfOrder.fromJson({'id': 'OD-2', 'status': 'searching', 'merchantStatus': 'new'});
      expect(orderStatusText(state, freshly), state.t('orderStatusNew'));
      final preparing = MfOrder.fromJson({'id': 'OD-3', 'status': 'accepted', 'merchantStatus': 'preparing'});
      expect(orderStatusText(state, preparing), state.t('orderStatusPreparing'));
      final rejected = MfOrder.fromJson({'id': 'OD-4', 'status': 'cancelled', 'merchantStatus': 'rejected'});
      expect(orderStatusText(state, rejected), state.t('orderStatusCancelled'));
    });

    test('server issues and API errors map to localized text', () {
      expect(issueText(state, const MfPartnerIssue(field: 'nidNumber', code: 'invalid_nid')), contains('NID'));
      expect(issueText(state, const MfPartnerIssue(field: 'account.number', code: 'invalid_mobile')), contains('মোবাইল নম্বর সঠিক নয়'));
      expect(merchantErrorText(state, MerchantApiException('network')), state.t('networkError'));
      expect(merchantErrorText(state, MerchantApiException('below_minimum')), state.t('errBelowMin'));
      expect(merchantErrorText(state, MerchantApiException('not_approved')), state.t('productsPendingGate'));
      expect(merchantErrorText(state, MerchantApiException('already_applied')), state.t('alreadyAppliedLogin'));
      expect(merchantErrorText(state, MerchantApiException('not_found')), state.t('notRegistered'));
      expect(merchantErrorText(state, MerchantApiException('weird_unknown')), state.t('serverError'));
    });

    test('state language and theme preferences persist', () async {
      expect(state.isBn, isTrue);
      await state.setLang(MfStrings.enCode);
      expect(state.isBn, isFalse);
      await state.setTheme('dark');
      expect(state.themeCode, 'dark');
      await state.setTheme('bogus');
      expect(state.themeCode, 'system');
    });
  });
}
