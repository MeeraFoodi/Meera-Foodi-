import 'booking.dart';

/// Store snapshot attached to an order (server view of the catalog store).
class MfOrderStore {
  const MfOrderStore({
    required this.id,
    required this.service,
    required this.en,
    required this.bn,
    required this.emoji,
    required this.fee,
    required this.areaEn,
    required this.areaBn,
    required this.lat,
    required this.lng,
  });

  final String id;
  final String service;
  final String en;
  final String bn;
  final String emoji;
  final int fee;
  final String areaEn;
  final String areaBn;
  final double lat;
  final double lng;

  String label(bool isBn) => isBn ? bn : en;
  String area(bool isBn) => isBn ? areaBn : areaEn;

  factory MfOrderStore.fromJson(Map<String, dynamic> j) => MfOrderStore(
        id: (j['id'] ?? '').toString(),
        service: (j['service'] ?? 'food').toString(),
        en: (j['en'] ?? '').toString(),
        bn: (j['bn'] ?? '').toString(),
        emoji: (j['emoji'] ?? '🍽️').toString(),
        fee: (j['fee'] as num?)?.toInt() ?? 0,
        areaEn: (j['areaEn'] ?? '').toString(),
        areaBn: (j['areaBn'] ?? '').toString(),
        lat: (j['lat'] as num?)?.toDouble() ?? 0,
        lng: (j['lng'] as num?)?.toDouble() ?? 0,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'service': service,
        'en': en,
        'bn': bn,
        'emoji': emoji,
        'fee': fee,
        'areaEn': areaEn,
        'areaBn': areaBn,
        'lat': lat,
        'lng': lng,
      };
}

/// A customer product review snapshot attached to a delivered order
/// (`reviews` array in the Worker order view). Reviews are stored pending and
/// appear publicly once approved by the Meera Foodi team.
class MfOrderReview {
  const MfOrderReview({
    required this.id,
    required this.productId,
    required this.variantIndex,
    required this.stars,
    required this.text,
    required this.createdAt,
  });

  final String id;
  final String productId;
  final int variantIndex;
  final int stars;
  final String text;
  final int createdAt;

  factory MfOrderReview.fromJson(Map<String, dynamic> j) => MfOrderReview(
        id: (j['id'] ?? '').toString(),
        productId: (j['productId'] ?? '').toString(),
        variantIndex: (j['variantIndex'] as num?)?.toInt() ?? 0,
        stars: (j['stars'] as num?)?.toInt() ?? 0,
        text: (j['text'] ?? '').toString(),
        createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'productId': productId,
        'variantIndex': variantIndex,
        'stars': stars,
        'text': text,
        'createdAt': createdAt,
      };
}

/// One billed line of an order (product + chosen variant + quantity).
class MfOrderItem {
  const MfOrderItem({
    required this.productId,
    required this.variantIndex,
    required this.nameEn,
    required this.nameBn,
    required this.variantEn,
    required this.variantBn,
    required this.emoji,
    required this.unitPrice,
    required this.qty,
    required this.lineTotal,
    this.imageUrl = '',
  });

  final String productId;
  final int variantIndex;
  final String nameEn;
  final String nameBn;
  final String variantEn;
  final String variantBn;
  final String emoji;
  final int unitPrice;
  final int qty;
  final int lineTotal;

  /// Uploaded item photo URL (custom orders; empty for catalog items).
  final String imageUrl;

  String name(bool isBn) => isBn ? nameBn : nameEn;
  String variant(bool isBn) => isBn ? variantBn : variantEn;

  factory MfOrderItem.fromJson(Map<String, dynamic> j) => MfOrderItem(
        productId: (j['productId'] ?? '').toString(),
        variantIndex: (j['variantIndex'] as num?)?.toInt() ?? 0,
        nameEn: (j['nameEn'] ?? '').toString(),
        nameBn: (j['nameBn'] ?? '').toString(),
        variantEn: (j['variantEn'] ?? '').toString(),
        variantBn: (j['variantBn'] ?? '').toString(),
        emoji: (j['emoji'] ?? '🍽️').toString(),
        unitPrice: (j['unitPrice'] as num?)?.toInt() ?? 0,
        qty: (j['qty'] as num?)?.toInt() ?? 0,
        lineTotal: (j['lineTotal'] as num?)?.toInt() ?? 0,
        imageUrl: (j['imageUrl'] ?? '').toString(),
      );

  Map<String, dynamic> toJson() => {
        'productId': productId,
        'variantIndex': variantIndex,
        'nameEn': nameEn,
        'nameBn': nameBn,
        'variantEn': variantEn,
        'variantBn': variantBn,
        'emoji': emoji,
        'unitPrice': unitPrice,
        'qty': qty,
        'lineTotal': lineTotal,
        if (imageUrl.isNotEmpty) 'imageUrl': imageUrl,
      };
}

/// A food / grocery / shop order as returned by the Worker order endpoints
/// (`POST /v1/orders`, `GET /v1/orders/<id>`).
///
/// Statuses: `searching` → `accepted` (rider heading to store) → `arrived`
/// (rider at store) → `picked_up` (on the way to the customer) → `delivered`,
/// or `cancelled` / `expired`. Payment is cash on delivery; [deliveryOtp] is
/// the customer PIN the rider enters at the door.
class MfOrder {
  const MfOrder({
    required this.id,
    required this.service,
    required this.status,
    required this.payment,
    required this.store,
    required this.pickup,
    required this.drop,
    required this.items,
    required this.itemCount,
    required this.subtotal,
    required this.deliveryFee,
    required this.total,
    required this.distanceM,
    required this.durationS,
    required this.km,
    required this.createdAt,
    required this.updatedAt,
    this.batchId = '',
    this.serviceCharge = 0,
    this.extraCharge = 0,
    this.discount = 0,
    this.couponCode = '',
    this.couponSkipped = '',
    this.deliveryOtp = '',
    this.customerName = '',
    this.customerPhone = '',
    this.note = '',
    this.expiresAt = 0,
    this.acceptedAt = 0,
    this.arrivedAt = 0,
    this.pickedUpAt = 0,
    this.deliveredAt = 0,
    this.cancelledAt = 0,
    this.cancelBy = '',
    this.cancelReason = '',
    this.merchantStatus = '',
    this.merchantRejectReason = '',
    this.rider,
    this.riderLocation,
    this.ratingStars,
    this.reviews = const <MfOrderReview>[],
  });

  final String id;
  final String service;
  final String status;
  final String payment;

  /// Shared id for orders created together in one multi-store checkout
  /// (`POST /v1/orders/multi`); empty for single-store orders.
  final String batchId;
  final MfOrderStore store;
  final MfBookingPoint pickup;
  final MfBookingPoint drop;
  final List<MfOrderItem> items;
  final int itemCount;
  final int subtotal;
  final int serviceCharge;

  /// Extra item cost added by the rider when the real shop price is higher
  /// than the customer's quoted price (custom orders; live-updated).
  final int extraCharge;
  final int deliveryFee;
  final int discount;
  final String couponCode;

  /// Why a valid coupon was skipped for this store order in a multi-store
  /// checkout (e.g. `coupon_min_order`); empty when applied or not supplied.
  final String couponSkipped;
  final int total;
  final double distanceM;
  final double durationS;
  final double km;
  final int createdAt;
  final int updatedAt;
  final String deliveryOtp;
  final String customerName;
  final String customerPhone;
  final String note;
  final int expiresAt;
  final int acceptedAt;
  final int arrivedAt;
  final int pickedUpAt;
  final int deliveredAt;
  final int cancelledAt;
  final String cancelBy;
  final String cancelReason;

  /// Partner-store preparation stage set by the merchant portal
  /// (`new` → `accepted` → `preparing` → `ready`, or `rejected`). Empty for
  /// Custom Orders and older records.
  final String merchantStatus;

  /// Why the store rejected the order (shown to the customer when rejected).
  final String merchantRejectReason;
  final MfRiderInfo? rider;
  final MfRiderLocation? riderLocation;
  final int? ratingStars;
  final List<MfOrderReview> reviews;

  /// Existing review for one order line (product + variant), if submitted.
  MfOrderReview? reviewFor(String productId, int variantIndex) {
    for (final r in reviews) {
      if (r.productId == productId && r.variantIndex == variantIndex) return r;
    }
    return null;
  }

  bool get isCustom => service == 'custom' || id.startsWith('CO-');

  /// True when the store rejected the order (cancelled with a reason).
  bool get isMerchantRejected =>
      merchantStatus == 'rejected' || cancelReason == 'merchant_rejected';

  bool get isActive =>
      status == 'searching' || status == 'accepted' || status == 'arrived' || status == 'picked_up';

  bool get isCompleted => status == 'delivered';

  bool get isSearching => status == 'searching';

  /// Before pickup the customer can still cancel; once the items are picked
  /// up the order must be delivered (or refused at the door).
  bool get canCancel => status == 'searching' || status == 'accepted' || status == 'arrived';

  /// Delivery PIN is revealed while the rider is on the way to the customer.
  bool get showDeliveryOtp => status == 'picked_up' && deliveryOtp.isNotEmpty;

  factory MfOrder.fromJson(Map<String, dynamic> j) {
    final storeRaw = j['store'];
    final riderRaw = j['rider'];
    final locRaw = j['riderLocation'];
    final cust = j['customer'];
    final rating = j['rating'];
    final rawItems = j['items'];
    final items = <MfOrderItem>[];
    if (rawItems is List) {
      for (final it in rawItems) {
        if (it is Map) items.add(MfOrderItem.fromJson(it.cast<String, dynamic>()));
      }
    }
    final reviews = <MfOrderReview>[];
    final rawReviews = j['reviews'];
    if (rawReviews is List) {
      for (final rv in rawReviews) {
        if (rv is Map) reviews.add(MfOrderReview.fromJson(rv.cast<String, dynamic>()));
      }
    }
    return MfOrder(
      id: (j['id'] ?? '').toString(),
      batchId: (j['batchId'] ?? '').toString(),
      service: (j['service'] ?? 'food').toString(),
      status: (j['status'] ?? 'searching').toString(),
      payment: (j['payment'] ?? 'cash').toString(),
      store: MfOrderStore.fromJson((storeRaw as Map?)?.cast<String, dynamic>() ?? const {}),
      pickup: MfBookingPoint.fromJson((j['pickup'] as Map?)?.cast<String, dynamic>() ?? const {}),
      drop: MfBookingPoint.fromJson((j['drop'] as Map?)?.cast<String, dynamic>() ?? const {}),
      items: items,
      itemCount: (j['itemCount'] as num?)?.toInt() ?? items.fold<int>(0, (s, e) => s + e.qty),
      subtotal: (j['subtotal'] as num?)?.toInt() ?? 0,
      serviceCharge: (j['serviceCharge'] as num?)?.toInt() ?? 0,
      extraCharge: (j['extraCharge'] as num?)?.toInt() ?? 0,
      deliveryFee: (j['deliveryFee'] as num?)?.toInt() ?? 0,
      discount: (j['discount'] as num?)?.toInt() ?? 0,
      couponCode: (j['couponCode'] ?? '').toString(),
      couponSkipped: (j['couponSkipped'] ?? '').toString(),
      total: (j['total'] as num?)?.toInt() ?? 0,
      distanceM: (j['distanceM'] as num?)?.toDouble() ?? 0,
      durationS: (j['durationS'] as num?)?.toDouble() ?? 0,
      km: (j['km'] as num?)?.toDouble() ?? 0,
      createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
      updatedAt: (j['updatedAt'] as num?)?.toInt() ?? 0,
      deliveryOtp: (j['deliveryOtp'] ?? '').toString(),
      customerName: cust is Map ? (cust['name'] ?? '').toString() : (j['customerName'] ?? '').toString(),
      customerPhone: cust is Map ? (cust['phone'] ?? '').toString() : (j['customerPhone'] ?? '').toString(),
      note: (j['note'] ?? '').toString(),
      expiresAt: (j['expiresAt'] as num?)?.toInt() ?? 0,
      acceptedAt: (j['acceptedAt'] as num?)?.toInt() ?? 0,
      arrivedAt: (j['arrivedAt'] as num?)?.toInt() ?? 0,
      pickedUpAt: (j['pickedUpAt'] as num?)?.toInt() ?? (j['startedAt'] as num?)?.toInt() ?? 0,
      deliveredAt: (j['deliveredAt'] as num?)?.toInt() ?? (j['completedAt'] as num?)?.toInt() ?? 0,
      cancelledAt: (j['cancelledAt'] as num?)?.toInt() ?? 0,
      cancelBy: (j['cancelBy'] ?? '').toString(),
      cancelReason: (j['cancelReason'] ?? '').toString(),
      merchantStatus: (j['merchantStatus'] ?? '').toString(),
      merchantRejectReason: (j['merchantRejectReason'] ?? '').toString(),
      rider: riderRaw is Map ? MfRiderInfo.fromJson(riderRaw.cast<String, dynamic>()) : null,
      riderLocation: locRaw is Map ? MfRiderLocation.fromJson(locRaw.cast<String, dynamic>()) : null,
      ratingStars: rating is Map ? (rating['stars'] as num?)?.toInt() : (j['ratingStars'] as num?)?.toInt(),
      reviews: reviews,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'kind': 'order',
        'batchId': batchId,
        'service': service,
        'status': status,
        'payment': payment,
        'store': store.toJson(),
        'pickup': pickup.toJson(),
        'drop': drop.toJson(),
        'items': items.map((e) => e.toJson()).toList(),
        'itemCount': itemCount,
        'subtotal': subtotal,
        'serviceCharge': serviceCharge,
        'extraCharge': extraCharge,
        'deliveryFee': deliveryFee,
        'discount': discount,
        'couponCode': couponCode,
        if (couponSkipped.isNotEmpty) 'couponSkipped': couponSkipped,
        'total': total,
        'distanceM': distanceM,
        'durationS': durationS,
        'km': km,
        'deliveryOtp': deliveryOtp,
        'customer': {'name': customerName, 'phone': customerPhone},
        'note': note,
        'createdAt': createdAt,
        'updatedAt': updatedAt,
        'expiresAt': expiresAt,
        'acceptedAt': acceptedAt,
        'arrivedAt': arrivedAt,
        'pickedUpAt': pickedUpAt,
        'deliveredAt': deliveredAt,
        'cancelledAt': cancelledAt,
        'cancelBy': cancelBy,
        'cancelReason': cancelReason,
        if (merchantStatus.isNotEmpty) 'merchantStatus': merchantStatus,
        if (merchantRejectReason.isNotEmpty) 'merchantRejectReason': merchantRejectReason,
        if (rider != null) 'rider': rider!.toJson(),
        if (riderLocation != null) 'riderLocation': riderLocation!.toJson(),
        if (ratingStars != null) 'rating': {'stars': ratingStars},
        if (reviews.isNotEmpty) 'reviews': reviews.map((e) => e.toJson()).toList(),
      };

  static MfOrder? tryParse(Object? raw) {
    if (raw is! Map) return null;
    try {
      final o = MfOrder.fromJson(raw.cast<String, dynamic>());
      return o.id.isEmpty ? null : o;
    } catch (_) {
      return null;
    }
  }
}
