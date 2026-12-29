// Data models for the Meera Foodi Rider app. They mirror the JSON shapes
// returned by the Worker (`services/cloudflare-worker/src/bookings.mjs`) and
// stay pure Dart so they can be unit-tested without Flutter bindings.

Map<String, dynamic> _map(Object? raw) =>
    raw is Map ? raw.cast<String, dynamic>() : const <String, dynamic>{};

double _d(Object? v, [double fallback = 0]) {
  if (v is num) return v.toDouble();
  return double.tryParse('${v ?? ''}') ?? fallback;
}

int _i(Object? v, [int fallback = 0]) {
  if (v is num) return v.round();
  return int.tryParse('${v ?? ''}') ?? fallback;
}

String _s(Object? v) => v == null ? '' : '$v';

class MfPoint {
  const MfPoint({required this.name, required this.label, required this.lat, required this.lng});

  final String name;
  final String label;
  final double lat;
  final double lng;

  factory MfPoint.fromJson(Map<String, dynamic> j) => MfPoint(
        name: _s(j['name']),
        label: _s(j['label']),
        lat: _d(j['lat']),
        lng: _d(j['lng']),
      );

  Map<String, dynamic> toJson() => {'name': name, 'label': label, 'lat': lat, 'lng': lng};
}

class MfContact {
  const MfContact({required this.name, required this.phone});

  final String name;
  final String phone;

  factory MfContact.fromJson(Map<String, dynamic> j) => MfContact(name: _s(j['name']), phone: _s(j['phone']));

  Map<String, dynamic> toJson() => {'name': name, 'phone': phone};
}

class MfRating {
  const MfRating({required this.stars, this.at = 0});

  final int stars;
  final int at;

  factory MfRating.fromJson(Map<String, dynamic> j) => MfRating(stars: _i(j['stars']), at: _i(j['at']));

  Map<String, dynamic> toJson() => {'stars': stars, 'at': at};
}

/// A ride or parcel booking as seen by the rider app.
class MfRideBooking {
  const MfRideBooking({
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
    required this.commission,
    required this.riderEarning,
    required this.note,
    required this.customer,
    required this.createdAt,
    required this.updatedAt,
    required this.expiresAt,
    required this.acceptedAt,
    required this.arrivedAt,
    required this.startedAt,
    required this.completedAt,
    required this.cancelledAt,
    required this.cancelBy,
    this.rating,
    this.earning,
    this.pickupDistanceM,
    this.pickupEtaS,
    this.nearby = false,
  });

  final String id;

  /// `ride` or `parcel`.
  final String kind;

  /// `bike`, `cng`, `car`, `bicycle` (rides) or `document`, `food`, `gift`, `other` (parcels).
  final String service;
  final String status;
  final String payment;
  final MfPoint pickup;
  final MfPoint drop;
  final int distanceM;
  final int durationS;
  final double km;
  final int fare;
  final int commission;
  final int riderEarning;
  final String note;
  final MfContact customer;
  final int createdAt;
  final int updatedAt;
  final int expiresAt;
  final int acceptedAt;
  final int arrivedAt;
  final int startedAt;
  final int completedAt;
  final int cancelledAt;
  final String cancelBy;
  final MfRating? rating;

  /// Set on the `complete` response: the net amount added to the ledger.
  final int? earning;

  /// Offer-only nearby dispatch hints: straight-line distance and rough ETA
  /// from the rider's live GPS to pickup, and whether it is inside the nearby
  /// dispatch radius.
  final int? pickupDistanceM;
  final int? pickupEtaS;
  final bool nearby;

  bool get isParcel => kind == 'parcel';
  bool get isSearching => status == 'searching';
  bool get isActive => status == 'accepted' || status == 'arrived' || status == 'in_progress';
  bool get isCompleted => status == 'completed';
  bool get isCancelled => status == 'cancelled' || status == 'expired';
  bool get isPickedUp => status == 'in_progress';

  factory MfRideBooking.fromJson(Map<String, dynamic> j) {
    final rawRating = j['rating'];
    return MfRideBooking(
      id: _s(j['id']),
      kind: _s(j['kind']),
      service: _s(j['service']),
      status: _s(j['status']),
      payment: _s(j['payment']).isEmpty ? 'cash' : _s(j['payment']),
      pickup: MfPoint.fromJson(_map(j['pickup'])),
      drop: MfPoint.fromJson(_map(j['drop'])),
      distanceM: _i(j['distanceM']),
      durationS: _i(j['durationS']),
      km: _d(j['km']),
      fare: _i(j['fare']),
      commission: _i(j['commission']),
      riderEarning: _i(j['riderEarning']),
      note: _s(j['note']),
      customer: MfContact.fromJson(_map(j['customer'])),
      createdAt: _i(j['createdAt']),
      updatedAt: _i(j['updatedAt']),
      expiresAt: _i(j['expiresAt']),
      acceptedAt: _i(j['acceptedAt']),
      arrivedAt: _i(j['arrivedAt']),
      startedAt: _i(j['startedAt']),
      completedAt: _i(j['completedAt']),
      cancelledAt: _i(j['cancelledAt']),
      cancelBy: _s(j['cancelBy']),
      rating: rawRating is Map ? MfRating.fromJson(rawRating.cast<String, dynamic>()) : null,
      earning: j['earning'] == null ? null : _i(j['earning']),
      pickupDistanceM: j['pickupDistanceM'] is num ? _i(j['pickupDistanceM']) : null,
      pickupEtaS: j['pickupEtaS'] is num ? _i(j['pickupEtaS']) : null,
      nearby: j['nearby'] == true,
    );
  }

  /// Cached local copy (drops the raw `earning` response-only field).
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
        'commission': commission,
        'riderEarning': riderEarning,
        'note': note,
        'customer': customer.toJson(),
        'createdAt': createdAt,
        'updatedAt': updatedAt,
        'expiresAt': expiresAt,
        'acceptedAt': acceptedAt,
        'arrivedAt': arrivedAt,
        'startedAt': startedAt,
        'completedAt': completedAt,
        'cancelledAt': cancelledAt,
        'cancelBy': cancelBy,
        if (rating != null) 'rating': rating!.toJson(),
        if (pickupDistanceM != null) 'pickupDistanceM': pickupDistanceM,
        if (pickupEtaS != null) 'pickupEtaS': pickupEtaS,
        if (nearby) 'nearby': true,
      };

  static MfRideBooking? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final b = MfRideBooking.fromJson(raw.cast<String, dynamic>());
    if (b.id.isEmpty) return null;
    return b;
  }
}

class MfPayoutAccount {
  const MfPayoutAccount({required this.method, required this.name, required this.numberLast4});

  final String method;
  final String name;
  final String numberLast4;

  bool get isEmpty => method.isEmpty && numberLast4.isEmpty;
  String get label => '$method · ****$numberLast4';

  factory MfPayoutAccount.fromJson(Map<String, dynamic> j) => MfPayoutAccount(
        method: _s(j['method']),
        name: _s(j['name']),
        numberLast4: _s(j['numberLast4']),
      );

  Map<String, dynamic> toJson() => {'method': method, 'name': name, 'numberLast4': numberLast4};
}

class MfRiderProfile {
  const MfRiderProfile({
    required this.id,
    required this.status,
    required this.fullName,
    required this.phone,
    required this.email,
    required this.vehicleType,
    required this.vehicleModel,
    required this.vehicleReg,
    required this.licenceNumber,
    required this.payoutAccount,
    required this.approvedAt,
    required this.rating,
    required this.ratingCount,
    required this.trips,
    required this.online,
    this.activeBooking,
  });

  final String id;
  final String status;
  final String fullName;
  final String phone;
  final String email;
  final String vehicleType;
  final String vehicleModel;
  final String vehicleReg;
  final String licenceNumber;
  final MfPayoutAccount payoutAccount;
  final int approvedAt;
  final double rating;
  final int ratingCount;
  final int trips;
  final bool online;
  final MfRideBooking? activeBooking;

  factory MfRiderProfile.fromJson(Map<String, dynamic> j) => MfRiderProfile(
        id: _s(j['id']),
        status: _s(j['status']),
        fullName: _s(j['fullName']),
        phone: _s(j['phone']),
        email: _s(j['email']),
        vehicleType: _s(j['vehicleType']),
        vehicleModel: _s(j['vehicleModel']),
        vehicleReg: _s(j['vehicleReg']),
        licenceNumber: _s(j['licenceNumber']),
        payoutAccount: MfPayoutAccount.fromJson(_map(j['payoutAccount'])),
        approvedAt: _i(j['approvedAt']),
        rating: _d(j['rating'], 5),
        ratingCount: _i(j['ratingCount']),
        trips: _i(j['trips']),
        online: j['online'] == true,
        activeBooking: MfRideBooking.tryParse(j['activeBooking']),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'status': status,
        'fullName': fullName,
        'phone': phone,
        'email': email,
        'vehicleType': vehicleType,
        'vehicleModel': vehicleModel,
        'vehicleReg': vehicleReg,
        'licenceNumber': licenceNumber,
        'payoutAccount': payoutAccount.toJson(),
        'approvedAt': approvedAt,
        'rating': rating,
        'ratingCount': ratingCount,
        'trips': trips,
        'online': online,
      };

  static MfRiderProfile? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final p = MfRiderProfile.fromJson(raw.cast<String, dynamic>());
    return p.id.isEmpty ? null : p;
  }
}

class MfRiderFees {
  const MfRiderFees({
    required this.rideCommissionPct,
    required this.parcelCommissionPct,
    required this.payoutFeeBdt,
    required this.minPayoutBdt,
    required this.payoutScheduleBn,
    required this.payoutScheduleEn,
    required this.noteBn,
    required this.noteEn,
  });

  final double rideCommissionPct;
  final double parcelCommissionPct;
  final double payoutFeeBdt;
  final double minPayoutBdt;
  final String payoutScheduleBn;
  final String payoutScheduleEn;
  final String noteBn;
  final String noteEn;

  static const defaults = MfRiderFees(
    rideCommissionPct: 15,
    parcelCommissionPct: 15,
    payoutFeeBdt: 10,
    minPayoutBdt: 100,
    payoutScheduleBn: 'প্রতি সোমবার ও বৃহস্পতিবার, বিকেল ৫টার মধ্যে',
    payoutScheduleEn: 'Every Monday & Thursday, by 5 PM',
    noteBn: '',
    noteEn: '',
  );

  String schedule(bool bn) => bn ? payoutScheduleBn : payoutScheduleEn;

  factory MfRiderFees.fromJson(Map<String, dynamic> j) => MfRiderFees(
        rideCommissionPct: _d(j['rideCommissionPct'], 15),
        parcelCommissionPct: _d(j['parcelCommissionPct'], 15),
        payoutFeeBdt: _d(j['payoutFeeBdt'], 10),
        minPayoutBdt: _d(j['minPayoutBdt'], 100),
        payoutScheduleBn: _s(j['payoutScheduleBn']).isEmpty ? defaults.payoutScheduleBn : _s(j['payoutScheduleBn']),
        payoutScheduleEn: _s(j['payoutScheduleEn']).isEmpty ? defaults.payoutScheduleEn : _s(j['payoutScheduleEn']),
        noteBn: _s(j['noteBn']),
        noteEn: _s(j['noteEn']),
      );

  Map<String, dynamic> toJson() => {
        'rideCommissionPct': rideCommissionPct,
        'parcelCommissionPct': parcelCommissionPct,
        'payoutFeeBdt': payoutFeeBdt,
        'minPayoutBdt': minPayoutBdt,
        'payoutScheduleBn': payoutScheduleBn,
        'payoutScheduleEn': payoutScheduleEn,
        'noteBn': noteBn,
        'noteEn': noteEn,
      };
}

class MfLedgerEntry {
  const MfLedgerEntry({
    required this.id,
    required this.type,
    required this.amount,
    required this.title,
    required this.note,
    required this.ref,
    required this.at,
  });

  final String id;
  final String type;
  final int amount;
  final String title;
  final String note;
  final String ref;
  final int at;

  bool get isCredit => amount >= 0;

  factory MfLedgerEntry.fromJson(Map<String, dynamic> j) => MfLedgerEntry(
        id: _s(j['id']),
        type: _s(j['type']),
        amount: _i(j['amount']),
        title: _s(j['title']),
        note: _s(j['note']),
        ref: _s(j['ref']),
        at: _i(j['at']),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'type': type,
        'amount': amount,
        'title': title,
        'note': note,
        'ref': ref,
        'at': at,
      };
}

class MfEarnings {
  const MfEarnings({
    required this.balance,
    required this.todayEarning,
    required this.todayTrips,
    required this.totalTrips,
    required this.entries,
    required this.fees,
  });

  final int balance;
  final int todayEarning;
  final int todayTrips;
  final int totalTrips;
  final List<MfLedgerEntry> entries;
  final MfRiderFees fees;

  factory MfEarnings.fromJson(Map<String, dynamic> j) => MfEarnings(
        balance: _i(j['balance']),
        todayEarning: _i(j['todayEarning']),
        todayTrips: _i(j['todayTrips']),
        totalTrips: _i(j['totalTrips']),
        fees: MfRiderFees.fromJson(_map(j['fees'])),
        entries: [
          for (final e in (j['entries'] is List ? j['entries'] as List : const []))
            if (e is Map) MfLedgerEntry.fromJson(e.cast<String, dynamic>()),
        ],
      );
}

/// Application summary sent by `/v1/rider/login` when the rider is not approved
/// (or has not applied yet).
class MfApplication {
  const MfApplication({
    required this.id,
    required this.status,
    required this.issues,
    required this.reviewNote,
    required this.submittedAt,
    required this.updatedAt,
    required this.approvedAt,
    required this.fullName,
    required this.vehicleType,
    required this.vehicleModel,
    required this.vehicleReg,
  });

  final String id;
  final String status;
  final List<String> issues;
  final String reviewNote;
  final int submittedAt;
  final int updatedAt;
  final int approvedAt;
  final String fullName;
  final String vehicleType;
  final String vehicleModel;
  final String vehicleReg;

  factory MfApplication.fromJson(Map<String, dynamic> j) => MfApplication(
        id: _s(j['id']),
        status: _s(j['status']),
        issues: [for (final i in (j['issues'] is List ? j['issues'] as List : const [])) _s(i)],
        reviewNote: _s(j['reviewNote']),
        submittedAt: _i(j['submittedAt']),
        updatedAt: _i(j['updatedAt']),
        approvedAt: _i(j['approvedAt']),
        fullName: _s(j['fullName']),
        vehicleType: _s(j['vehicleType']),
        vehicleModel: _s(j['vehicleModel']),
        vehicleReg: _s(j['vehicleReg']),
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'status': status,
        'issues': issues,
        'reviewNote': reviewNote,
        'submittedAt': submittedAt,
        'updatedAt': updatedAt,
        'approvedAt': approvedAt,
        'fullName': fullName,
        'vehicleType': vehicleType,
        'vehicleModel': vehicleModel,
        'vehicleReg': vehicleReg,
      };

  static MfApplication? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final a = MfApplication.fromJson(raw.cast<String, dynamic>());
    return a.id.isEmpty ? null : a;
  }
}

/// Response of `GET /v1/rider/requests`.
class MfRequestsSnapshot {
  const MfRequestsSnapshot({
    required this.online,
    required this.serverTime,
    required this.booking,
    required this.requests,
    required this.pollMs,
  });

  final bool online;
  final int serverTime;
  final MfRideBooking? booking;
  final List<MfRideBooking> requests;
  final int pollMs;

  factory MfRequestsSnapshot.fromJson(Map<String, dynamic> j) => MfRequestsSnapshot(
        online: j['online'] == true,
        serverTime: _i(j['serverTime']),
        booking: MfRideBooking.tryParse(j['booking']),
        pollMs: _i(j['pollMs'], 4000),
        requests: [
          for (final r in (j['requests'] is List ? j['requests'] as List : const []))
            if (MfRideBooking.tryParse(r) != null) MfRideBooking.tryParse(r)!,
        ],
      );
}
