import 'place.dart';

/// Statuses a live booking moves through on the Worker (`bookings.mjs`):
/// `searching` → `accepted` → `arrived` → `in_progress` → `completed`,
/// or `cancelled` / `expired`.
class MfBookingPoint {
  const MfBookingPoint({required this.name, required this.label, required this.lat, required this.lng});

  final String name;
  final String label;
  final double lat;
  final double lng;

  factory MfBookingPoint.fromJson(Map<String, dynamic> j) => MfBookingPoint(
        name: (j['name'] ?? '').toString(),
        label: (j['label'] ?? j['name'] ?? '').toString(),
        lat: (j['lat'] as num?)?.toDouble() ?? 0,
        lng: (j['lng'] as num?)?.toDouble() ?? 0,
      );

  Map<String, dynamic> toJson() => {'name': name, 'label': label, 'lat': lat, 'lng': lng};

  MfPlace toPlace() => MfPlace(name: name, label: label, lat: lat, lng: lng, kind: 'booking', source: 'booking');
}

class MfRiderInfo {
  const MfRiderInfo({
    required this.id,
    required this.name,
    required this.phone,
    required this.vehicleType,
    required this.vehicleModel,
    required this.vehicleReg,
    this.vehiclePhotoUrl,
    this.rating = 5,
    this.trips = 0,
  });

  final String id;
  final String name;
  final String phone;
  final String vehicleType;
  final String vehicleModel;
  final String vehicleReg;
  final String? vehiclePhotoUrl;
  final double rating;
  final int trips;

  factory MfRiderInfo.fromJson(Map<String, dynamic> j) => MfRiderInfo(
        id: (j['id'] ?? '').toString(),
        name: (j['name'] ?? '').toString(),
        phone: (j['phone'] ?? '').toString(),
        vehicleType: (j['vehicleType'] ?? '').toString(),
        vehicleModel: (j['vehicleModel'] ?? '').toString(),
        vehicleReg: (j['vehicleReg'] ?? '').toString(),
        vehiclePhotoUrl: j['vehiclePhotoUrl']?.toString(),
        rating: (j['rating'] as num?)?.toDouble() ?? 5,
        trips: (j['trips'] as num?)?.toInt() ?? 0,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'phone': phone,
        'vehicleType': vehicleType,
        'vehicleModel': vehicleModel,
        'vehicleReg': vehicleReg,
        'vehiclePhotoUrl': vehiclePhotoUrl,
        'rating': rating,
        'trips': trips,
      };
}

class MfRiderLocation {
  const MfRiderLocation({
    required this.lat,
    required this.lng,
    this.heading,
    this.speed,
    this.accuracy,
    this.at = 0,
    this.ageMs = 0,
    this.stale = false,
  });

  final double lat;
  final double lng;
  final double? heading;
  final double? speed;
  final double? accuracy;
  final int at;
  final int ageMs;
  final bool stale;

  factory MfRiderLocation.fromJson(Map<String, dynamic> j) => MfRiderLocation(
        lat: (j['lat'] as num?)?.toDouble() ?? 0,
        lng: (j['lng'] as num?)?.toDouble() ?? 0,
        heading: (j['heading'] as num?)?.toDouble(),
        speed: (j['speed'] as num?)?.toDouble(),
        accuracy: (j['accuracy'] as num?)?.toDouble(),
        at: (j['at'] as num?)?.toInt() ?? 0,
        ageMs: (j['ageMs'] as num?)?.toInt() ?? 0,
        stale: j['stale'] == true,
      );

  Map<String, dynamic> toJson() => {
        'lat': lat,
        'lng': lng,
        'heading': heading,
        'speed': speed,
        'accuracy': accuracy,
        'at': at,
        'ageMs': ageMs,
        'stale': stale,
      };
}

/// A ride (`kind: "ride"`) or parcel (`kind: "parcel"`) booking as returned by
/// the Worker customer endpoints. [toJson] round-trips the same keys so the
/// device can keep the active booking and a local history without a server
/// account.
class MfBooking {
  const MfBooking({
    required this.id,
    required this.kind,
    required this.service,
    required this.status,
    required this.payment,
    required this.pickup,
    required this.drop,
    required this.distanceM,
    required this.durationS,
    required this.km,
    required this.fare,
    required this.createdAt,
    required this.updatedAt,
    this.pickupOtp = '',
    this.customerName = '',
    this.customerPhone = '',
    this.note = '',
    this.expiresAt = 0,
    this.acceptedAt = 0,
    this.arrivedAt = 0,
    this.startedAt = 0,
    this.completedAt = 0,
    this.cancelledAt = 0,
    this.cancelBy = '',
    this.cancelReason = '',
    this.rider,
    this.riderLocation,
    this.ratingStars,
  });

  final String id;
  final String kind;
  final String service;
  final String status;
  final String payment;
  final MfBookingPoint pickup;
  final MfBookingPoint drop;
  final double distanceM;
  final double durationS;
  final double km;
  final int fare;
  final int createdAt;
  final int updatedAt;
  final String pickupOtp;
  final String customerName;
  final String customerPhone;
  final String note;
  final int expiresAt;
  final int acceptedAt;
  final int arrivedAt;
  final int startedAt;
  final int completedAt;
  final int cancelledAt;
  final String cancelBy;
  final String cancelReason;
  final MfRiderInfo? rider;
  final MfRiderLocation? riderLocation;
  final int? ratingStars;

  bool get isParcel => kind == 'parcel';

  /// Still being dispatched or on the road — the screens keep polling and show
  /// the resume card.
  bool get isActive => status == 'searching' || status == 'accepted' || status == 'arrived' || status == 'in_progress';

  bool get isCompleted => status == 'completed';

  bool get isSearching => status == 'searching';

  bool get canCancel => status == 'searching' || status == 'accepted' || status == 'arrived';

  bool get needsPickupOtp => status == 'accepted' || status == 'arrived';

  factory MfBooking.fromJson(Map<String, dynamic> j) {
    final riderRaw = j['rider'];
    final locRaw = j['riderLocation'];
    final cust = j['customer'];
    final rating = j['rating'];
    return MfBooking(
      id: (j['id'] ?? '').toString(),
      kind: (j['kind'] ?? 'ride').toString(),
      service: (j['service'] ?? '').toString(),
      status: (j['status'] ?? 'searching').toString(),
      payment: (j['payment'] ?? 'cash').toString(),
      pickup: MfBookingPoint.fromJson((j['pickup'] as Map?)?.cast<String, dynamic>() ?? const {}),
      drop: MfBookingPoint.fromJson((j['drop'] as Map?)?.cast<String, dynamic>() ?? const {}),
      distanceM: (j['distanceM'] as num?)?.toDouble() ?? 0,
      durationS: (j['durationS'] as num?)?.toDouble() ?? 0,
      km: (j['km'] as num?)?.toDouble() ?? 0,
      fare: (j['fare'] as num?)?.toInt() ?? 0,
      createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
      updatedAt: (j['updatedAt'] as num?)?.toInt() ?? 0,
      pickupOtp: (j['pickupOtp'] ?? '').toString(),
      customerName: cust is Map ? (cust['name'] ?? '').toString() : (j['customerName'] ?? '').toString(),
      customerPhone: cust is Map ? (cust['phone'] ?? '').toString() : (j['customerPhone'] ?? '').toString(),
      note: (j['note'] ?? '').toString(),
      expiresAt: (j['expiresAt'] as num?)?.toInt() ?? 0,
      acceptedAt: (j['acceptedAt'] as num?)?.toInt() ?? 0,
      arrivedAt: (j['arrivedAt'] as num?)?.toInt() ?? 0,
      startedAt: (j['startedAt'] as num?)?.toInt() ?? 0,
      completedAt: (j['completedAt'] as num?)?.toInt() ?? 0,
      cancelledAt: (j['cancelledAt'] as num?)?.toInt() ?? 0,
      cancelBy: (j['cancelBy'] ?? '').toString(),
      cancelReason: (j['cancelReason'] ?? '').toString(),
      rider: riderRaw is Map ? MfRiderInfo.fromJson(riderRaw.cast<String, dynamic>()) : null,
      riderLocation: locRaw is Map ? MfRiderLocation.fromJson(locRaw.cast<String, dynamic>()) : null,
      ratingStars: rating is Map ? (rating['stars'] as num?)?.toInt() : (j['ratingStars'] as num?)?.toInt(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'kind': kind,
        'service': service,
        'status': status,
        'payment': payment,
        'pickup': pickup.toJson(),
        'drop': drop.toJson(),
        'distanceM': distanceM,
        'durationS': durationS,
        'km': km,
        'fare': fare,
        'createdAt': createdAt,
        'updatedAt': updatedAt,
        'pickupOtp': pickupOtp,
        'customer': {'name': customerName, 'phone': customerPhone},
        'note': note,
        'expiresAt': expiresAt,
        'acceptedAt': acceptedAt,
        'arrivedAt': arrivedAt,
        'startedAt': startedAt,
        'completedAt': completedAt,
        'cancelledAt': cancelledAt,
        'cancelBy': cancelBy,
        'cancelReason': cancelReason,
        if (rider != null) 'rider': rider!.toJson(),
        if (riderLocation != null) 'riderLocation': riderLocation!.toJson(),
        if (ratingStars != null) 'rating': {'stars': ratingStars},
      };

  static MfBooking? tryParse(Object? raw) {
    if (raw is! Map) return null;
    try {
      final b = MfBooking.fromJson(raw.cast<String, dynamic>());
      return b.id.isEmpty ? null : b;
    } catch (_) {
      return null;
    }
  }
}

/// Customer contact + note collected by the booking confirm sheet.
class MfBookingContact {
  const MfBookingContact({required this.name, required this.phone, required this.note});

  final String name;
  final String phone;
  final String note;
}
