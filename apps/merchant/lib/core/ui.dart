import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import 'api.dart';
import 'areas.dart';
import 'models.dart';
import 'state.dart';
import 'theme.dart';

/// Converts Western digits to Bengali digits when [isBn] is true.
String digitsFor(bool isBn, Object input) {
  final s = input.toString();
  if (!isBn) return s;
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  final sb = StringBuffer();
  for (final ch in s.split('')) {
    final code = ch.codeUnitAt(0);
    if (code >= 48 && code <= 57) {
      sb.write(bn[code - 48]);
    } else {
      sb.write(ch);
    }
  }
  return sb.toString();
}

/// Formats an amount as taka, e.g. `৳320` or `৳৩২০`.
String moneyFor(bool isBn, num value) {
  final whole = value == value.roundToDouble();
  final raw = whole ? value.toInt().toString() : value.toStringAsFixed(1);
  return '৳${digitsFor(isBn, raw)}';
}

/// Amount with thousands separators (`৳12,500` / `৳১২,৫০০`).
String moneyGrouped(bool isBn, num value) {
  final n = value.round();
  final neg = n < 0;
  final s = n.abs().toString();
  final sb = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) sb.write(',');
    sb.write(s[i]);
  }
  return '${neg ? '-' : ''}৳${digitsFor(isBn, sb.toString())}';
}

String pctFor(bool isBn, num pct) {
  final v = (pct * 100).round() / 100;
  final raw = v == v.roundToDouble() ? v.toInt().toString() : v.toString();
  return '${digitsFor(isBn, raw)}%';
}

String countFor(bool isBn, int value) {
  final s = value.toString();
  if (value < 1000) return digitsFor(isBn, s);
  final last3 = s.substring(s.length - 3);
  final rest = s.substring(0, s.length - 3);
  return digitsFor(isBn, '$rest,$last3');
}

/// `dd/MM/yyyy HH:mm` (or `dd/MM HH:mm` when [short]) in local time.
String dateTimeFor(bool isBn, int ms, {bool short = false}) {
  if (ms <= 0) return '—';
  final d = DateTime.fromMillisecondsSinceEpoch(ms);
  final date = short
      ? '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}'
      : '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
  final text = '$date ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  return digitsFor(isBn, text);
}

/// Clock time `HH:mm`.
String clockFor(bool isBn, int ms) {
  if (ms <= 0) return '';
  final d = DateTime.fromMillisecondsSinceEpoch(ms);
  return digitsFor(isBn, '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}');
}

String dayMonthFor(bool isBn, String isoDate) {
  final parts = isoDate.split('-');
  if (parts.length != 3) return digitsFor(isBn, isoDate);
  return digitsFor(isBn, '${parts[2]}/${parts[1]}');
}

String normalizePhoneForApi(String raw) {
  final digits = raw.replaceAll(RegExp(r'\D'), '');
  if (digits.length == 11 && digits.startsWith('01')) return '+88$digits';
  if (digits.length == 13 && digits.startsWith('8801')) return '+$digits';
  if (digits.length == 14 && digits.startsWith('8801')) return '+${digits.substring(1)}';
  return digits;
}

bool isValidBdMobile(String raw) {
  var digits = raw.replaceAll(RegExp(r'\D'), '');
  if (digits.length == 13 && digits.startsWith('8801')) digits = digits.substring(2);
  return RegExp(r'^01[3-9]\d{8}$').hasMatch(digits);
}

/// Normalises a stored `+8801…` phone for display as `01XXXXXXXXX`.
String displayPhone(String raw) {
  var v = raw.replaceAll(RegExp(r'[\s\-()]'), '');
  if (v.startsWith('+88')) v = v.substring(3);
  if (v.startsWith('88') && v.length == 13) v = v.substring(2);
  return v;
}

String mediaUrl(MerchantState state, String id) {
  if (id.isEmpty) return '';
  if (id.startsWith('http://') || id.startsWith('https://')) return id;
  final clean = id.startsWith('media:') ? id.substring(6) : id;
  return '${state.api.baseUrl}/v1/media/$clean';
}

String categoryName(MerchantState state, String id) {
  final c = state.fees.category(id);
  if (c == null) return id;
  return state.isBn ? c.nameBn : c.nameEn;
}

String areaLabel(MerchantState state, String id) => areaLabelFor(state.isBn, id);

/// Text for a server-side application validation issue (field + code).
String issueText(MerchantState state, MfPartnerIssue issue) {
  final isBn = state.isBn;
  final fields = <String, List<String>>{
    'phone': ['Phone number', 'ফোন নম্বর'],
    'ownerName': ['Owner name', 'মালিকের নাম'],
    'shopName': ['Shop name', 'দোকানের নাম'],
    'category': ['Business category', 'ব্যবসার ক্যাটাগরি'],
    'nidNumber': ['NID number', 'NID নম্বর'],
    'nidFront': ['NID front photo', 'NID সামনের ছবি'],
    'nidBack': ['NID back photo', 'NID পেছনের ছবি'],
    'shopPhotos': ['Shop photos', 'দোকানের ছবি'],
    'tradeLicenceNo': ['Trade licence number', 'ট্রেড লাইসেন্স নম্বর'],
    'tradeLicencePhoto': ['Trade licence photo', 'ট্রেড লাইসেন্সের ছবি'],
    'selfiePhoto': ['Selfie (face check)', 'সেলফি (ফেস যাচাই)'],
    'faceReadyAt': ['Face verification ready time', 'ফেস যাচাইয়ের প্রস্তুত সময়'],
    'email': ['Email', 'ইমেইল'],
    'notes': ['Notes', 'অতিরিক্ত তথ্য'],
    'presentAddress.areaId': ['Present area', 'বর্তমান এলাকা'],
    'presentAddress.line': ['Present address', 'বর্তমান ঠিকানা'],
    'permanentAddress.areaId': ['Permanent area', 'স্থায়ী এলাকা'],
    'permanentAddress.line': ['Permanent address', 'স্থায়ী ঠিকানা'],
    'account.method': ['Payout method', 'পেআউট পদ্ধতি'],
    'account.name': ['Account holder name', 'অ্যাকাউন্টের নাম'],
    'account.number': ['Account number', 'অ্যাকাউন্ট নম্বর'],
    'account.bankName': ['Bank name', 'ব্যাংকের নাম'],
    'agreeTerms': ['Terms agreement', 'শর্তাবলীতে সম্মতি'],
    'name': ['Product name', 'পণ্যের নাম'],
    'price': ['Price', 'দাম'],
    'stock': ['Stock', 'স্টক'],
    'image': ['Product image', 'পণ্যের ছবি'],
  };
  final f = fields[issue.field];
  final field = f == null ? issue.field : (isBn ? f[1] : f[0]);
  final codes = <String, List<String>>{
    'required': ['missing or invalid', 'দেওয়া হয়নি বা সঠিক নয়'],
    'invalid_phone': ['enter a valid 11-digit number', 'সঠিক ১১ সংখ্যার নম্বর দিন'],
    'invalid_nid': ['NID must be 10–17 digits', 'NID ১০–১৭ সংখ্যার হতে হবে'],
    'invalid_mobile': ['invalid mobile number', 'মোবাইল নম্বর সঠিক নয়'],
    'invalid_account': ['invalid account number', 'অ্যাকাউন্ট নম্বর সঠিক নয়'],
    'media_missing': ['photo missing — upload it', 'ছবি পাওয়া যায়নি — আপলোড করুন'],
    'invalid_price': ['must be between ৳1 and ৳10,00,000', '১ থেকে ১০,০০,০০০ টাকার মধ্যে হতে হবে'],
    'invalid_stock': ['must be a whole number from 0 to 10,00,000', 'স্টক ০ থেকে ১০,০০,০০০-এর মধ্যে পূর্ণসংখ্যা হতে হবে'],
  };
  final c = codes[issue.code];
  final suffix = c == null ? issue.code : (isBn ? c[1] : c[0]);
  return '$field — $suffix';
}

/// Localised text for a failed merchant API call.
String merchantErrorText(MerchantState state, Object error) {
  if (error is! MerchantApiException) return state.t('serverError');
  switch (error.code) {
    case 'network':
      return state.t('networkError');
    case 'timeout':
      return state.t('timeout');
    case 'rate_limited':
    case 'too_many_attempts':
      return state.t('rateLimited');
    case 'invalid_phone':
      return state.t('invalidPhone');
    case 'code_invalid':
    case 'invalid_code':
      return state.t('invalidCode');
    case 'code_expired':
      return state.t('codeExpired');
    case 'too_many_attempts_otp':
      return state.t('rateLimited');
    case 'too_soon':
      return state.t('rateLimited');
    case 'daily_limit':
      return state.t('rateLimited');
    case 'sms_not_configured':
      return state.t('googleNotConfigured');
    case 'not_found':
    case 'no_application':
      return state.t('notRegistered');
    case 'already_applied':
      return state.t('alreadyAppliedLogin');
    case 'nid_already_used':
      return state.t('nidAlreadyUsed');
    case 'already_approved':
      return state.t('alreadyApproved');
    case 'invalid_account':
      return state.t('invalidAccount');
    case 'invalid_image':
      return state.t('errImageInvalid');
    case 'image_too_large':
    case 'payload_too_large':
      return state.t('errImageTooLarge');
    case 'media_missing':
      return state.t('errImageInvalid');
    case 'not_approved':
      return state.t('productsPendingGate');
    case 'invalid_product':
      return state.t('productInvalid');
    case 'product_limit':
      return state.t('productLimit');
    case 'invalid_status':
      return state.t('errInvalidStatus');
    case 'reason_required':
      return state.t('orderReasonRequired');
    case 'invalid_amount':
      return state.t('errInvalidAmount');
    case 'below_minimum':
      return state.t('errBelowMin');
    case 'insufficient_balance':
      return state.t('errInsufficient');
    case 'account_missing':
      return state.t('errAccountMissing');
    case 'invalid_action':
    case 'bad_request':
    case 'payload_invalid':
      return state.t('unknownError');
    case 'invalid_token':
    case 'invalid_login_token':
      return state.t('sessionExpired');
    case 'server_not_configured':
    case 'server_error':
    case 'http_500':
    case 'http_502':
    case 'http_503':
      return state.t('serverError');
    default:
      return state.t('serverError');
  }
}

String orderStatusText(MerchantState state, MfOrder o) {
  // The merchant workflow status is the most useful headline for the shop;
  // for terminal states fall back to the delivery lifecycle.
  if (o.isDelivered) return state.t('orderStatusDelivered');
  if (o.isCancelled) return state.t('orderStatusCancelled');
  switch (o.merchantStatus) {
    case 'new':
      return state.t('orderStatusNew');
    case 'accepted':
      return state.t('orderStatusAccepted');
    case 'preparing':
      return state.t('orderStatusPreparing');
    case 'ready':
      return state.t('orderStatusReady');
    case 'rejected':
      return state.t('orderStatusRejected');
  }
  return o.status;
}

/// Secondary line for the delivery / rider lifecycle of the order.
String orderProgressText(MerchantState state, MfOrder o) {
  if (o.isDelivered) return state.t('orderStatusDelivered');
  if (o.isCancelled) {
    return o.merchantStatus == 'rejected' ? state.t('orderStatusRejected') : state.t('orderStatusCancelled');
  }
  switch (o.status) {
    case 'searching':
      return state.t('orderStatusSearching');
    case 'accepted':
    case 'arrived':
      return o.riderName.isNotEmpty ? state.t('orderStatusRiderAssigned') : state.t('orderStatusAccepted');
    case 'picked_up':
      return state.t('orderStatusPickedUp');
    default:
      return '';
  }
}

MfTone orderTone(MfOrder o) {
  if (o.isDelivered) return MfTone.green;
  if (o.isCancelled) return MfTone.red;
  switch (o.merchantStatus) {
    case 'new':
      return MfTone.brand;
    case 'accepted':
    case 'preparing':
      return MfTone.amber;
    case 'ready':
      return MfTone.violet;
    default:
      return MfTone.neutral;
  }
}

MfTone productTone(String status) {
  switch (status) {
    case 'approved':
      return MfTone.green;
    case 'rejected':
      return MfTone.red;
    default:
      return MfTone.amber;
  }
}

String productStatusText(MerchantState state, String status) {
  switch (status) {
    case 'approved':
      return state.t('productApproved');
    case 'rejected':
      return state.t('productRejected');
    default:
      return state.t('productPending');
  }
}

MfTone payoutTone(String status) {
  switch (status) {
    case 'paid':
      return MfTone.green;
    case 'approved':
      return MfTone.blue;
    case 'rejected':
      return MfTone.red;
    default:
      return MfTone.amber;
  }
}

String payoutStatusText(MerchantState state, String status) {
  switch (status) {
    case 'approved':
      return state.t('earningsPayoutApproved');
    case 'paid':
      return state.t('earningsPayoutPaid');
    case 'rejected':
      return state.t('earningsPayoutRejected');
    default:
      return state.t('earningsPayoutPending');
  }
}

String payoutMethodText(MerchantState state, String method) {
  switch (method) {
    case 'bkash':
      return state.t('regPayoutBkash');
    case 'nagad':
      return state.t('regPayoutNagad');
    case 'bank':
      return state.t('regPayoutBank');
    default:
      return method;
  }
}

String ledgerTypeText(MerchantState state, String type) {
  switch (type) {
    case 'earning':
      return state.t('ledgerEarning');
    case 'payout':
      return state.t('ledgerPayout');
    case 'commission':
      return state.t('ledgerCommission');
    case 'fee':
      return state.t('ledgerFee');
    default:
      return state.t('ledgerAdjustment');
  }
}

String appStatusText(MerchantState state, String status) {
  switch (status) {
    case 'approved':
      return state.t('statusApprovedTitle');
    case 'needs_info':
      return state.t('statusNeedsInfoShort');
    case 'rejected':
      return state.t('statusRejectedShort');
    default:
      return state.t('statusPendingShort');
  }
}

MfTone appStatusTone(String status) {
  switch (status) {
    case 'approved':
      return MfTone.green;
    case 'needs_info':
      return MfTone.amber;
    case 'rejected':
      return MfTone.red;
    default:
      return MfTone.brand;
  }
}

String storeStatusText(MerchantState state, MfStoreState st) {
  switch (st.status) {
    case 'paused':
      return state.t('homeStorePaused');
    case 'busy':
      return state.t('homeStoreBusy');
    case 'closed':
      return state.t('homeStoreClosed');
    default:
      return state.t('homeStoreOpen');
  }
}

MfTone storeStatusTone(MfStoreState st) {
  switch (st.status) {
    case 'paused':
      return MfTone.amber;
    case 'busy':
      return MfTone.violet;
    case 'closed':
      return MfTone.red;
    default:
      return MfTone.green;
  }
}

String storeStatusHint(MerchantState state, MfStoreState st) {
  final isBn = state.isBn;
  switch (st.status) {
    case 'paused':
      return state.t('homeStorePausedHint').replaceAll('{time}', clockFor(isBn, st.pausedUntil));
    case 'busy':
      return state.t('homeStoreBusyHint').replaceAll('{time}', clockFor(isBn, st.busyUntil));
    case 'closed':
      return state.t('homeStoreClosedHint');
    default:
      return state.t('homeStoreOpenHint');
  }
}

IconData serviceIcon(String service) {
  switch (service) {
    case 'grocery':
      return Icons.local_grocery_store_rounded;
    case 'shop':
      return Icons.shopping_bag_rounded;
    case 'pharmacy':
      return Icons.medication_rounded;
    case 'custom':
      return Icons.edit_note_rounded;
    default:
      return Icons.restaurant_rounded;
  }
}

Color serviceAccent(String service) {
  switch (service) {
    case 'grocery':
    case 'pharmacy':
      return MfColors.grocery;
    case 'shop':
      return MerchantColors.secondary;
    case 'custom':
      return MfColors.custom;
    default:
      return MfColors.brand;
  }
}

String serviceText(MerchantState state, String service) {
  switch (service) {
    case 'grocery':
      return state.t('serviceGrocery');
    case 'shop':
      return state.t('serviceShop');
    case 'pharmacy':
      return state.t('servicePharmacy');
    case 'custom':
      return state.t('serviceCustom');
    default:
      return state.t('serviceFood');
  }
}
