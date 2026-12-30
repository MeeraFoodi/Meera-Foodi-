import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import 'api.dart';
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
    case 'grocery':
      return state.t('serviceGrocery');
    case 'shop':
      return state.t('serviceShop');
    case 'custom':
      return state.t('serviceCustom');
    case 'pharmacy':
      return state.t('servicePharmacy');
    default:
      return service;
  }
}

String kindLabel(RiderState state, String kind) {
  switch (kind) {
    case 'parcel':
      return state.t('kindParcel');
    case 'order':
      return state.t('kindOrder');
    default:
      return state.t('kindRide');
  }
}

/// Headline for an offer / active job: store name for orders, otherwise
/// `service · kind`.
String bookingTitle(RiderState state, MfRideBooking b) {
  if (b.isOrder) {
    final name = b.storeName(state.isBn);
    if (name.isNotEmpty) return name;
  }
  return '${serviceLabel(state, b.service)} · ${kindLabel(state, b.kind)}';
}

/// Merchant-portal preparation stage hint for partner-store orders (empty for
/// Custom Orders and once the rider has picked the items up).
String merchantStatusHint(RiderState state, MfRideBooking b) {
  if (!b.isOrder || b.isCustom || b.status == 'picked_up') return '';
  switch (b.merchantStatus) {
    case 'new':
      return state.t('merchantNew');
    case 'accepted':
      return state.t('merchantAccepted');
    case 'preparing':
      return state.t('merchantPreparing');
    case 'ready':
      return state.t('merchantReady');
    default:
      return '';
  }
}

/// Localised pickup point: orders show the store name / area in the active
/// language instead of the English snapshot stored on the order.
MfPoint displayPickup(RiderState state, MfRideBooking b) {
  final s = b.store;
  if (!b.isOrder || s == null) return b.pickup;
  final name = s.label(state.isBn);
  final area = s.area(state.isBn);
  return MfPoint(
    name: name,
    label: area.isEmpty ? name : '$name, $area',
    lat: b.pickup.lat,
    lng: b.pickup.lng,
  );
}

/// One cart line of an order for the rider card: `2× Kacchi Biryani (Large)`.
String orderItemLine(RiderState state, MfOrderItem item) {
  final isBn = state.isBn;
  final variant = item.variant(isBn);
  return '${digitsFor(isBn, item.qty)}× ${item.name(isBn)}${variant.isEmpty ? '' : ' ($variant)'}';
}

IconData serviceIcon(String kind, String service) {
  if (kind == 'order') {
    switch (service) {
      case 'grocery':
        return Icons.local_grocery_store_rounded;
      case 'shop':
        return Icons.shopping_bag_rounded;
      case 'custom':
        return Icons.edit_note_rounded;
      case 'pharmacy':
        return Icons.medication_rounded;
      default:
        return Icons.restaurant_rounded;
    }
  }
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

Color kindAccent(String kind, [String? service]) {
  if (kind == 'order') {
    switch (service) {
      case 'grocery':
      case 'pharmacy':
        return RiderColors.primary;
      case 'shop':
      case 'custom':
        return RiderColors.secondary;
      default:
        return RiderColors.primary;
    }
  }
  return kind == 'parcel' ? RiderColors.secondary : RiderColors.primary;
}

String statusLabel(RiderState state, MfRideBooking b) {
  if (b.isCustom) {
    switch (b.status) {
      case 'searching':
        return state.t('statusOrderSearching');
      case 'accepted':
        return state.t('statusCustomAccepted');
      case 'arrived':
        return state.t('statusCustomArrived');
      case 'picked_up':
        return state.t('statusCustomPickedUp');
      case 'delivered':
        return state.t('statusOrderDelivered');
      case 'cancelled':
        return state.t('statusCancelled');
      case 'expired':
        return state.t('statusExpired');
      default:
        return b.status;
    }
  }
  if (b.isOrder) {
    switch (b.status) {
      case 'searching':
        return state.t('statusOrderSearching');
      case 'accepted':
        return state.t('statusOrderAccepted');
      case 'arrived':
        return state.t('statusOrderArrived');
      case 'picked_up':
        return state.t('statusOrderPickedUp');
      case 'delivered':
        return state.t('statusOrderDelivered');
      case 'cancelled':
        return state.t('statusCancelled');
      case 'expired':
        return state.t('statusExpired');
      default:
        return b.status;
    }
  }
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
    case 'already_assigned':
      return state.t('errNotAvailable');
    case 'vehicle_mismatch':
      return state.t('errVehicleMismatch');
    case 'invalid_extra':
      return state.t('errInvalidExtra');
    case 'order_too_large':
      return state.t('errOrderTooLarge');
    case 'invalid_status':
      return state.t('errInvalidStatus');
    case 'booking_failed':
    case 'not_found':
    case 'not_your_booking':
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
  if (b.isActive) {
    final darkFg = accent == RiderColors.secondary ? const Color(0xFFC3A6FF) : const Color(0xFF93B4FF);
    return (accent.withValues(alpha: context.isDark ? 0.28 : 0.12), context.isDark ? darkFg : accent);
  }
  if (b.isCancelled) return (MfColors.danger.withValues(alpha: context.isDark ? 0.24 : 0.1), MfColors.danger);
  return (accent.withValues(alpha: context.isDark ? 0.28 : 0.12), accent);
}
