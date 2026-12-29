import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import 'api.dart';
import 'models.dart';
import 'state.dart';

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

String kmFor(bool isBn, double km) => '${digitsFor(isBn, km.toStringAsFixed(1))} ${isBn ? 'কিমি' : 'km'}';

String minFor(bool isBn, int minutes) => '${digitsFor(isBn, minutes)} ${isBn ? 'মিনিট' : 'min'}';

String ratingFor(bool isBn, double rating) => digitsFor(isBn, rating.toStringAsFixed(1));

String countFor(bool isBn, int value) {
  final s = value.toString();
  if (value < 1000) return digitsFor(isBn, s);
  final last3 = s.substring(s.length - 3);
  final rest = s.substring(0, s.length - 3);
  return digitsFor(isBn, '$rest,$last3');
}

/// `dd/MM HH:mm` in local time.
String dateTimeFor(bool isBn, int ms) {
  if (ms <= 0) return '';
  final d = DateTime.fromMillisecondsSinceEpoch(ms);
  final text = '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')} '
      '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  return digitsFor(isBn, text);
}

String serviceLabel(RiderState state, String service) {
  switch (service) {
    case 'bike':
      return state.t('serviceBike');
    case 'cng':
      return state.t('serviceCng');
    case 'car':
      return state.t('serviceCar');
    case 'bicycle':
      return state.t('serviceBicycle');
    case 'document':
      return state.t('serviceDocument');
    case 'food':
      return state.t('serviceFood');
    case 'gift':
      return state.t('serviceGift');
    case 'other':
      return state.t('serviceOther');
    default:
      return service;
  }
}

String kindLabel(RiderState state, String kind) => state.t(kind == 'parcel' ? 'kindParcel' : 'kindRide');

String bookingTitle(RiderState state, MfRideBooking b) =>
    '${serviceLabel(state, b.service)} · ${kindLabel(state, b.kind)}';

IconData serviceIcon(String kind, String service) {
  if (kind == 'parcel') {
    switch (service) {
      case 'document':
        return Icons.description_rounded;
      case 'food':
        return Icons.lunch_dining_rounded;
      case 'gift':
        return Icons.card_giftcard_rounded;
      default:
        return Icons.inventory_2_rounded;
    }
  }
  switch (service) {
    case 'bike':
      return Icons.two_wheeler_rounded;
    case 'cng':
      return Icons.electric_rickshaw_rounded;
    case 'car':
      return Icons.local_taxi_rounded;
    case 'bicycle':
      return Icons.pedal_bike_rounded;
    default:
      return Icons.directions_car_rounded;
  }
}

Color kindAccent(String kind) => kind == 'parcel' ? MfColors.parcel : MfColors.ride;

String statusLabel(RiderState state, MfRideBooking b) {
  switch (b.status) {
    case 'searching':
      return state.t('statusSearching');
    case 'accepted':
      return state.t('statusAccepted');
    case 'arrived':
      return state.t('statusArrived');
    case 'in_progress':
      return state.t('statusInProgress');
    case 'completed':
      return state.t('statusCompleted');
    case 'cancelled':
      return state.t('statusCancelled');
    case 'expired':
      return state.t('statusExpired');
    default:
      return b.status;
  }
}

/// Localised text for a failed rider API call.
String riderErrorText(RiderState state, Object error) {
  if (error is! RiderApiException) return state.t('serverError');
  switch (error.code) {
    case 'network':
      return state.t('networkError');
    case 'rate_limited':
    case 'too_many_attempts':
      return state.t('rateLimited');
    case 'invalid_phone':
      return state.t('invalidPhone');
    case 'invalid_email':
      return state.t('invalidEmail');
    case 'invalid_code':
    case 'code_invalid':
    case 'invalid_otp':
      return error.code == 'invalid_otp' ? state.t('otpInvalid') : state.t('invalidCode');
    case 'code_expired':
    case 'otp_expired':
      return state.t('codeExpired');
    case 'sms_not_configured':
      return state.t('smsNotConfigured');
    case 'email_not_configured':
      return state.t('emailNotConfigured');
    case 'already_on_trip':
      return state.t('errAlreadyOnTrip');
    case 'not_available':
      return state.t('errNotAvailable');
    case 'vehicle_mismatch':
      return state.t('errVehicleMismatch');
    case 'invalid_status':
      return state.t('errInvalidStatus');
    case 'booking_failed':
    case 'not_found':
      return state.t('errBookingFailed');
    case 'invalid_token':
    case 'invalid_login_token':
      return state.t('errSessionExpired');
    default:
      return state.t('serverError');
  }
}

/// Filled status pill (bg + fg) for a booking status.
(Color, Color) statusColors(BuildContext context, MfRideBooking b, Color accent) {
  if (b.isCompleted) {
    return (
      MfColors.success.withValues(alpha: context.isDark ? 0.24 : 0.12),
      context.isDark ? const Color(0xFF6EE7A8) : MfColors.success,
    );
  }
  if (b.isActive) return (accent.withValues(alpha: context.isDark ? 0.28 : 0.12), context.isDark ? accent == MfColors.parcel ? MfColors.amber : const Color(0xFF93B4FF) : accent);
  if (b.isCancelled) return (MfColors.danger.withValues(alpha: context.isDark ? 0.24 : 0.1), MfColors.danger);
  return (accent.withValues(alpha: context.isDark ? 0.28 : 0.12), accent);
}
