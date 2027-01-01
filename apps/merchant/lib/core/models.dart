// Data models for the Meera Foodi partner APIs used by the Merchant app.
// Every parser is defensive: missing or malformed fields fall back to safe
// defaults so a partial server response never crashes the app.

Map<String, dynamic> mfMap(Object? raw) =>
    raw is Map ? raw.map((k, v) => MapEntry(k.toString(), v)) : const <String, dynamic>{};

String mfStr(Object? raw, [String fallback = '']) {
  final v = raw?.toString().trim() ?? '';
  return v.isEmpty ? fallback : v;
}

int mfInt(Object? raw, [int fallback = 0]) {
  if (raw is num) return raw.round();
  if (raw is String) return int.tryParse(raw) ?? double.tryParse(raw)?.round() ?? fallback;
  return fallback;
}

class MfPartnerIssue {
  const MfPartnerIssue({required this.field, required this.code});

  final String field;
  final String code;

  factory MfPartnerIssue.fromJson(Map<String, dynamic> j) =>
      MfPartnerIssue(field: mfStr(j['field']), code: mfStr(j['code'], 'required'));
}

/// Pending/decided profile change request stored on the partner application.
/// Edits only take effect after an admin approves them in the console.
class MfProfileRequest {
  const MfProfileRequest({
    required this.id,
    required this.status,
    this.changes = const <String, String>{},
    this.requestedAt = 0,
    this.decidedAt = 0,
    this.note = '',
  });

  final String id;
  final String status; // pending | approved | rejected
  final Map<String, String> changes;
  final int requestedAt;
  final int decidedAt;
  final String note;

  bool get isPending => status == 'pending';
  bool get isApproved => status == 'approved';
  bool get isRejected => status == 'rejected';

  Map<String, dynamic> toJson() => {
        'id': id,
        'status': status,
        'changes': changes,
        'requestedAt': requestedAt,
        'decidedAt': decidedAt,
        'note': note,
      };

  static MfProfileRequest? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final j = mfMap(raw);
    final id = mfStr(j['id']);
    if (id.isEmpty) return null;
    final out = <String, String>{};
    final c = j['changes'];
    if (c is Map) {
      mfMap(c).forEach((k, v) {
        if (v != null) out[k] = v.toString();
      });
    }
    return MfProfileRequest(
      id: id,
      status: mfStr(j['status'], 'pending'),
      changes: out,
      requestedAt: mfInt(j['requestedAt']),
      decidedAt: mfInt(j['decidedAt']),
      note: mfStr(j['note']),
    );
  }
}

class MfApplication {
  const MfApplication({
    required this.id,
    required this.type,
    required this.status,
    required this.issues,
    required this.data,
    this.reviewNote = '',
    this.autoVerified = false,
    this.submittedAt = 0,
    this.updatedAt = 0,
    this.reviewDueAt = 0,
    this.approvedAt = 0,
    this.rejectedAt = 0,
    this.profileRequest,
  });

  final String id;
  final String type;
  final String status;
  final List<MfPartnerIssue> issues;
  final Map<String, dynamic> data;
  final String reviewNote;
  final bool autoVerified;
  final int submittedAt;
  final int updatedAt;
  final int reviewDueAt;
  final int approvedAt;
  final int rejectedAt;
  final MfProfileRequest? profileRequest;

  bool get isApproved => status == 'approved';
  bool get isPending => status == 'pending_review';
  bool get needsInfo => status == 'needs_info';
  bool get isRejected => status == 'rejected';
  bool get canResubmit => needsInfo || isRejected;

  String get shopName => mfStr(data['shopName']);
  String get ownerName => mfStr(data['ownerName']);
  String get phone => mfStr(data['phone']);
  String get email => mfStr(data['email']);
  String get category => mfStr(data['category']);
  String get areaId => mfStr(mfMap(data['presentAddress'])['areaId']);
  String get addressLine => mfStr(mfMap(data['presentAddress'])['line']);
  MfPayoutAccount get payoutAccount => MfPayoutAccount.fromJson(mfMap(data['account']));

  Map<String, dynamic> toJson() => {
        'id': id,
        'type': type,
        'status': status,
        'autoVerified': autoVerified,
        'issues': [for (final i in issues) {'field': i.field, 'code': i.code}],
        'reviewNote': reviewNote,
        'submittedAt': submittedAt,
        'updatedAt': updatedAt,
        'reviewDueAt': reviewDueAt,
        'approvedAt': approvedAt,
        'rejectedAt': rejectedAt,
        if (profileRequest != null) 'profileRequest': profileRequest!.toJson(),
        'data': data,
      };

  static MfApplication? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final j = mfMap(raw);
    final id = mfStr(j['id']);
    if (id.isEmpty) return null;
    return MfApplication(
      id: id,
      type: mfStr(j['type'], 'merchant'),
      status: mfStr(j['status'], 'pending_review'),
      autoVerified: j['autoVerified'] == true,
      issues: [
        if (j['issues'] is List)
          for (final it in j['issues'] as List)
            if (it is Map) MfPartnerIssue.fromJson(mfMap(it)),
      ],
      data: mfMap(j['data']),
      reviewNote: mfStr(j['reviewNote']),
      submittedAt: mfInt(j['submittedAt']),
      updatedAt: mfInt(j['updatedAt']),
      reviewDueAt: mfInt(j['reviewDueAt']),
      approvedAt: mfInt(j['approvedAt']),
      rejectedAt: mfInt(j['rejectedAt']),
      profileRequest: MfProfileRequest.tryParse(j['profileRequest']),
    );
  }
}

class MfLedgerEntry {
  const MfLedgerEntry({
    required this.id,
    required this.at,
    required this.type,
    required this.amount,
    this.title = '',
    this.note = '',
    this.ref = '',
  });

  final String id;
  final int at;
  final String type;
  final int amount;
  final String title;
  final String note;
  final String ref;

  bool get isCredit => amount > 0;

  factory MfLedgerEntry.fromJson(Map<String, dynamic> j) => MfLedgerEntry(
        id: mfStr(j['id']),
        at: mfInt(j['at']),
        type: mfStr(j['type'], 'adjustment'),
        amount: mfInt(j['amount']),
        title: mfStr(j['title']),
        note: mfStr(j['note']),
        ref: mfStr(j['ref']),
      );
}

class MfCategory {
  const MfCategory({required this.id, required this.nameBn, required this.nameEn, required this.pct});

  final String id;
  final String nameBn;
  final String nameEn;
  final double pct;

  String name(bool isBn) => isBn ? nameBn : nameEn;

  factory MfCategory.fromJson(Map<String, dynamic> j) => MfCategory(
        id: mfStr(j['id']),
        nameBn: mfStr(j['nameBn'], mfStr(j['id'])),
        nameEn: mfStr(j['nameEn'], mfStr(j['id'])),
        pct: (j['pct'] as num?)?.toDouble() ?? 0,
      );
}

class MfMerchantFees {
  const MfMerchantFees({
    this.payoutFeeBdt = 10,
    this.payoutFeePct = 0,
    this.minPayoutBdt = 100,
    this.payoutScheduleBn = '',
    this.payoutScheduleEn = '',
    this.noteBn = '',
    this.noteEn = '',
    this.categories = const <MfCategory>[],
  });

  final int payoutFeeBdt;
  final double payoutFeePct;
  final int minPayoutBdt;
  final String payoutScheduleBn;
  final String payoutScheduleEn;
  final String noteBn;
  final String noteEn;
  final List<MfCategory> categories;

  static const MfMerchantFees defaults = MfMerchantFees(
    categories: [
      MfCategory(id: 'food', nameBn: 'খাবার / রেস্টুরেন্ট', nameEn: 'Food / Restaurant', pct: 18),
      MfCategory(id: 'grocery', nameBn: 'গ্রোসারি / বাজার', nameEn: 'Grocery / Bazaar', pct: 12),
      MfCategory(id: 'toy', nameBn: 'খেলনা', nameEn: 'Toy', pct: 10),
      MfCategory(id: 'gadget', nameBn: 'গ্যাজেট / ইলেকট্রনিক্স', nameEn: 'Gadget / Electronics', pct: 10),
      MfCategory(id: 'fashion', nameBn: 'ফ্যাশন / পোশাক', nameEn: 'Fashion / Clothing', pct: 12),
      MfCategory(id: 'pharmacy', nameBn: 'ঔষধ / ফার্মেসি', nameEn: 'Medicine / Pharmacy', pct: 10),
      MfCategory(id: 'home', nameBn: 'হোম ও লাইফস্টাইল', nameEn: 'Home & Lifestyle', pct: 12),
      MfCategory(id: 'other', nameBn: 'অন্যান্য', nameEn: 'Other', pct: 12),
    ],
  );

  static MfMerchantFees fromFees(Map<String, dynamic> fees) {
    final m = mfMap(fees['merchant']);
    if (m.isEmpty) return defaults;
    final cats = [
      if (m['categories'] is List)
        for (final c in m['categories'] as List)
          if (c is Map) MfCategory.fromJson(mfMap(c)),
    ];
    return MfMerchantFees(
      payoutFeeBdt: mfInt(m['payoutFeeBdt'], 10),
      payoutFeePct: (m['payoutFeePct'] as num?)?.toDouble() ?? 0,
      minPayoutBdt: mfInt(m['minPayoutBdt'], 100),
      payoutScheduleBn: mfStr(m['payoutScheduleBn']),
      payoutScheduleEn: mfStr(m['payoutScheduleEn']),
      noteBn: mfStr(m['noteBn']),
      noteEn: mfStr(m['noteEn']),
      categories: cats.isEmpty ? defaults.categories : cats,
    );
  }

  MfCategory? category(String id) {
    for (final c in categories) {
      if (c.id == id) return c;
    }
    return null;
  }
}

class MfProduct {
  const MfProduct({
    required this.id,
    required this.name,
    required this.nameBn,
    required this.category,
    required this.price,
    required this.unit,
    required this.image,
    required this.imageUrl,
    required this.status,
    this.stock,
    this.description = '',
    this.rejectReason = '',
    this.updatedAt = 0,
  });

  final String id;
  final String name;
  final String nameBn;
  final String category;
  final int price;
  final String unit;
  final int? stock;
  final String description;
  final String image;
  final String imageUrl;
  final String status;
  final String rejectReason;
  final int updatedAt;

  String displayName(bool isBn) => isBn && nameBn.isNotEmpty ? nameBn : name;

  factory MfProduct.fromJson(Map<String, dynamic> j) => MfProduct(
        id: mfStr(j['id']),
        name: mfStr(j['name']),
        nameBn: mfStr(j['nameBn']),
        category: mfStr(j['category']),
        price: mfInt(j['price']),
        unit: mfStr(j['unit']),
        stock: j['stock'] is num ? (j['stock'] as num).round() : null,
        description: mfStr(j['description']),
        image: mfStr(j['image']),
        imageUrl: mfStr(j['imageUrl']),
        status: mfStr(j['status'], 'pending'),
        rejectReason: mfStr(j['rejectReason']),
        updatedAt: mfInt(j['updatedAt']),
      );
}

class MfOrderItem {
  const MfOrderItem({
    required this.nameEn,
    required this.nameBn,
    required this.qty,
    this.variantEn = '',
    this.variantBn = '',
    this.emoji = '',
    this.unitPrice = 0,
    this.lineTotal = 0,
  });

  final String nameEn;
  final String nameBn;
  final String variantEn;
  final String variantBn;
  final String emoji;
  final int qty;
  final int unitPrice;
  final int lineTotal;

  String name(bool isBn) => isBn && nameBn.isNotEmpty ? nameBn : nameEn;
  String variant(bool isBn) => isBn ? variantBn : variantEn;

  factory MfOrderItem.fromJson(Map<String, dynamic> j) => MfOrderItem(
        nameEn: mfStr(j['nameEn'], mfStr(j['name'])),
        nameBn: mfStr(j['nameBn']),
        variantEn: mfStr(j['variantEn']),
        variantBn: mfStr(j['variantBn']),
        emoji: mfStr(j['emoji']),
        qty: mfInt(j['qty'], 1),
        unitPrice: mfInt(j['unitPrice']),
        lineTotal: mfInt(j['lineTotal']),
      );
}

class MfOrder {
  const MfOrder({
    required this.id,
    required this.status,
    required this.merchantStatus,
    required this.items,
    required this.itemCount,
    required this.subtotal,
    required this.deliveryFee,
    required this.discount,
    required this.total,
    required this.createdAt,
    this.service = '',
    this.merchantRejectReason = '',
    this.couponCode = '',
    this.note = '',
    this.customerName = '',
    this.customerPhone = '',
    this.dropLabel = '',
    this.km = 0,
    this.riderName = '',
    this.riderPhone = '',
    this.deliveredAt = 0,
    this.cancelledAt = 0,
    this.cancelReason = '',
  });

  final String id;
  final String service;
  final String status;
  final String merchantStatus;
  final String merchantRejectReason;
  final List<MfOrderItem> items;
  final int itemCount;
  final int subtotal;
  final int deliveryFee;
  final int discount;
  final int total;
  final String couponCode;
  final String note;
  final String customerName;
  final String customerPhone;
  final String dropLabel;
  final int km;
  final String riderName;
  final String riderPhone;
  final int createdAt;
  final int deliveredAt;
  final int cancelledAt;
  final String cancelReason;

  bool get isTerminal => status == 'delivered' || status == 'cancelled' || status == 'expired';
  bool get needsAction => merchantStatus == 'new' && !isTerminal;
  bool get isCancelled => status == 'cancelled' || status == 'expired';
  bool get isDelivered => status == 'delivered';

  factory MfOrder.fromJson(Map<String, dynamic> j) {
    final c = mfMap(j['customer']);
    final d = mfMap(j['drop']);
    final r = mfMap(j['rider']);
    return MfOrder(
      id: mfStr(j['id']),
      service: mfStr(j['service']),
      status: mfStr(j['status']),
      merchantStatus: mfStr(j['merchantStatus'], 'new'),
      merchantRejectReason: mfStr(j['merchantRejectReason']),
      items: [
        if (j['items'] is List)
          for (final it in j['items'] as List)
            if (it is Map) MfOrderItem.fromJson(mfMap(it)),
      ],
      itemCount: mfInt(j['itemCount']),
      subtotal: mfInt(j['subtotal']),
      deliveryFee: mfInt(j['deliveryFee']),
      discount: mfInt(j['discount']),
      couponCode: mfStr(j['couponCode']),
      total: mfInt(j['total']),
      note: mfStr(j['note']),
      customerName: mfStr(c['name']),
      customerPhone: mfStr(c['phone']),
      dropLabel: mfStr(d['label'], mfStr(d['name'])),
      km: (j['km'] as num?)?.round() ?? 0,
      riderName: mfStr(r['name']),
      riderPhone: mfStr(r['phone']),
      createdAt: mfInt(j['createdAt']),
      deliveredAt: mfInt(j['deliveredAt']),
      cancelledAt: mfInt(j['cancelledAt']),
      cancelReason: mfStr(j['cancelReason']),
    );
  }
}

class MfOrderStats {
  const MfOrderStats({
    this.total = 0,
    this.newOrders = 0,
    this.accepted = 0,
    this.preparing = 0,
    this.ready = 0,
    this.rejected = 0,
    this.delivered = 0,
    this.cancelled = 0,
    this.active = 0,
  });

  final int total;
  final int newOrders;
  final int accepted;
  final int preparing;
  final int ready;
  final int rejected;
  final int delivered;
  final int cancelled;
  final int active;

  factory MfOrderStats.fromJson(Map<String, dynamic> j) => MfOrderStats(
        total: mfInt(j['total']),
        newOrders: mfInt(j['new']),
        accepted: mfInt(j['accepted']),
        preparing: mfInt(j['preparing']),
        ready: mfInt(j['ready']),
        rejected: mfInt(j['rejected']),
        delivered: mfInt(j['delivered']),
        cancelled: mfInt(j['cancelled']),
        active: mfInt(j['active']),
      );
}

class MfStoreState {
  const MfStoreState({
    this.open = true,
    this.status = 'open',
    this.pausedUntil = 0,
    this.busyUntil = 0,
    this.closed = false,
    this.prepMinutes = 20,
    this.note = '',
    this.noteBn = '',
    this.openHours = '',
    this.updatedAt = 0,
  });

  final bool open;
  final String status;
  final int pausedUntil;
  final int busyUntil;
  final bool closed;
  final int prepMinutes;
  final String note;
  final String noteBn;
  final String openHours;
  final int updatedAt;

  String displayNote(bool isBn) => isBn && noteBn.isNotEmpty ? noteBn : note;

  factory MfStoreState.fromJson(Map<String, dynamic> j) => MfStoreState(
        open: j['open'] != false,
        status: mfStr(j['status'], 'open'),
        pausedUntil: mfInt(j['pausedUntil']),
        busyUntil: mfInt(j['busyUntil']),
        closed: j['closed'] == true,
        prepMinutes: mfInt(j['prepMinutes'], 20),
        note: mfStr(j['note']),
        noteBn: mfStr(j['noteBn']),
        openHours: mfStr(j['openHours']),
        updatedAt: mfInt(j['updatedAt']),
      );
}

class MfInsights {
  const MfInsights({
    required this.days,
    required this.stats,
    required this.byDay,
    required this.topItems,
    this.commissionPct = 0,
    this.limited = false,
  });

  final int days;
  final MfInsightsStats stats;
  final List<MfDayPoint> byDay;
  final List<MfTopItem> topItems;
  final double commissionPct;
  final bool limited;

  factory MfInsights.fromJson(Map<String, dynamic> j) {
    final s = mfMap(j['stats']);
    return MfInsights(
      days: mfInt(j['days'], 7),
      commissionPct: (j['commissionPct'] as num?)?.toDouble() ?? 0,
      limited: j['limited'] == true,
      stats: MfInsightsStats(
        ordersPlaced: mfInt(s['ordersPlaced']),
        deliveredOrders: mfInt(s['deliveredOrders']),
        cancelledOrders: mfInt(s['cancelledOrders']),
        grossSales: mfInt(s['grossSales']),
        commissionEstimate: mfInt(s['commissionEstimate']),
        netEstimate: mfInt(s['netEstimate']),
        avgOrderValue: mfInt(s['avgOrderValue']),
        itemsSold: mfInt(s['itemsSold']),
      ),
      byDay: [
        if (j['byDay'] is List)
          for (final d in j['byDay'] as List)
            if (d is Map)
              MfDayPoint(
                date: mfStr(mfMap(d)['date']),
                orders: mfInt(mfMap(d)['orders']),
                sales: mfInt(mfMap(d)['sales']),
              ),
      ],
      topItems: [
        if (j['topItems'] is List)
          for (final it in j['topItems'] as List)
            if (it is Map)
              MfTopItem(
                nameEn: mfStr(mfMap(it)['nameEn']),
                nameBn: mfStr(mfMap(it)['nameBn']),
                qty: mfInt(mfMap(it)['qty']),
                sales: mfInt(mfMap(it)['sales']),
              ),
      ],
    );
  }
}

class MfInsightsStats {
  const MfInsightsStats({
    this.ordersPlaced = 0,
    this.deliveredOrders = 0,
    this.cancelledOrders = 0,
    this.grossSales = 0,
    this.commissionEstimate = 0,
    this.netEstimate = 0,
    this.avgOrderValue = 0,
    this.itemsSold = 0,
  });

  final int ordersPlaced;
  final int deliveredOrders;
  final int cancelledOrders;
  final int grossSales;
  final int commissionEstimate;
  final int netEstimate;
  final int avgOrderValue;
  final int itemsSold;
}

class MfDayPoint {
  const MfDayPoint({required this.date, required this.orders, required this.sales});
  final String date;
  final int orders;
  final int sales;
}

class MfTopItem {
  const MfTopItem({required this.nameEn, required this.nameBn, required this.qty, required this.sales});
  final String nameEn;
  final String nameBn;
  final int qty;
  final int sales;

  String name(bool isBn) => isBn && nameBn.isNotEmpty ? nameBn : nameEn;
}

class MfPayoutAccount {
  const MfPayoutAccount({this.method = 'bkash', this.name = '', this.number = '', this.bankName = ''});

  final String method;
  final String name;
  final String number;
  final String bankName;

  bool get isComplete => method.isNotEmpty && name.isNotEmpty && number.isNotEmpty && (method != 'bank' || bankName.isNotEmpty);

  factory MfPayoutAccount.fromJson(Map<String, dynamic> j) => MfPayoutAccount(
        method: mfStr(j['method'], 'bkash'),
        name: mfStr(j['name']),
        number: mfStr(j['number']),
        bankName: mfStr(j['bankName']),
      );
}

class MfPayout {
  const MfPayout({
    required this.id,
    required this.amount,
    required this.fee,
    required this.netAmount,
    required this.status,
    required this.requestedAt,
    this.method = '',
    this.accountName = '',
    this.accountNumber = '',
    this.bankName = '',
    this.adminNote = '',
    this.paidAt = 0,
  });

  final String id;
  final int amount;
  final int fee;
  final int netAmount;
  final String status;
  final int requestedAt;
  final String method;
  final String accountName;
  final String accountNumber;
  final String bankName;
  final String adminNote;
  final int paidAt;

  factory MfPayout.fromJson(Map<String, dynamic> j) => MfPayout(
        id: mfStr(j['id']),
        amount: mfInt(j['amount']),
        fee: mfInt(j['fee']),
        netAmount: mfInt(j['netAmount']),
        status: mfStr(j['status'], 'pending'),
        requestedAt: mfInt(j['requestedAt']),
        method: mfStr(j['method']),
        accountName: mfStr(j['accountName']),
        accountNumber: mfStr(j['accountNumber']),
        bankName: mfStr(j['bankName']),
        adminNote: mfStr(j['adminNote']),
        paidAt: mfInt(j['paidAt']),
      );
}

class MfPayoutSummary {
  const MfPayoutSummary({
    this.balance = 0,
    this.reserved = 0,
    this.available = 0,
    this.payouts = const <MfPayout>[],
    this.payoutFeeBdt = 10,
    this.payoutFeePct = 0,
    this.minPayoutBdt = 100,
    this.scheduleBn = '',
    this.scheduleEn = '',
    this.account,
  });

  final int balance;
  final int reserved;
  final int available;
  final List<MfPayout> payouts;
  final int payoutFeeBdt;
  final double payoutFeePct;
  final int minPayoutBdt;
  final String scheduleBn;
  final String scheduleEn;
  final MfPayoutAccount? account;

  factory MfPayoutSummary.fromJson(Map<String, dynamic> j) {
    final cfg = mfMap(j['config']);
    return MfPayoutSummary(
      balance: mfInt(j['balance']),
      reserved: mfInt(j['reserved']),
      available: mfInt(j['available']),
      payouts: [
        if (j['payouts'] is List)
          for (final p in j['payouts'] as List)
            if (p is Map) MfPayout.fromJson(mfMap(p)),
      ],
      payoutFeeBdt: mfInt(cfg['payoutFeeBdt'], 10),
      payoutFeePct: (cfg['payoutFeePct'] as num?)?.toDouble() ?? 0,
      minPayoutBdt: mfInt(cfg['minPayoutBdt'], 100),
      scheduleBn: mfStr(cfg['scheduleBn']),
      scheduleEn: mfStr(cfg['scheduleEn']),
      account: j['account'] is Map ? MfPayoutAccount.fromJson(mfMap(j['account'])) : null,
    );
  }
}
