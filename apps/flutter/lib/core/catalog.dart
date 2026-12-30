import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;

class MfArea {
  const MfArea({required this.id, required this.en, required this.bn, required this.lat, required this.lng});
  final String id;
  final String en;
  final String bn;
  final double lat;
  final double lng;

  String label(bool isBn) => isBn ? bn : en;
}

class MfStore {
  const MfStore({
    required this.id,
    required this.service,
    required this.en,
    required this.bn,
    required this.emoji,
    required this.c1,
    required this.c2,
    required this.rating,
    required this.reviews,
    required this.etaMin,
    required this.etaMax,
    required this.fee,
    required this.tagsEn,
    required this.tagsBn,
    required this.promoEn,
    required this.promoBn,
    required this.featured,
    this.isOpen = true,
    this.status = '',
    this.prepMinutes = 0,
    this.noticeEn = '',
    this.noticeBn = '',
    this.openHours = '',
  });

  final String id;
  final String service;
  final String en;
  final String bn;
  final String emoji;
  final String c1;
  final String c2;
  final double rating;
  final int reviews;
  final int etaMin;
  final int etaMax;
  final int fee;
  final List<String> tagsEn;
  final List<String> tagsBn;
  final String promoEn;
  final String promoBn;
  final bool featured;

  /// Live availability from the merchant portal (`open`/`paused`/`busy`/
  /// `closed`). Bundled stores default to open.
  final bool isOpen;
  final String status;

  /// Merchant preparation time in minutes (0 when unknown).
  final int prepMinutes;
  final String noticeEn;
  final String noticeBn;
  final String openHours;

  String label(bool isBn) => isBn ? bn : en;
  String notice(bool isBn) {
    if (isBn) return noticeBn.isNotEmpty ? noticeBn : noticeEn;
    return noticeEn.isNotEmpty ? noticeEn : noticeBn;
  }
  String get promo => promoBn.isNotEmpty && promoEn.isEmpty ? promoBn : promoEn;
  List<String> tags(bool isBn) => isBn ? tagsBn : tagsEn;

  factory MfStore.fromJson(Map<String, dynamic> j) {
    final eta = j['eta'];
    return MfStore(
      id: (j['id'] ?? '').toString(),
      service: (j['service'] ?? '').toString(),
      en: (j['en'] ?? '').toString(),
      bn: (j['bn'] ?? '').toString(),
      emoji: (j['emoji'] ?? '🍽️').toString(),
      c1: (j['c1'] ?? '#C8440B').toString(),
      c2: (j['c2'] ?? '#F4A300').toString(),
      rating: (j['rating'] as num?)?.toDouble() ?? 0,
      reviews: (j['reviews'] as num?)?.toInt() ?? 0,
      etaMin: eta is List && eta.isNotEmpty ? (eta[0] as num).toInt() : 0,
      etaMax: eta is List && eta.length > 1 ? (eta[1] as num).toInt() : 0,
      fee: (j['fee'] as num?)?.toInt() ?? 0,
      tagsEn: (j['tagsEn'] as List?)?.map((e) => e.toString()).toList() ?? const [],
      tagsBn: (j['tagsBn'] as List?)?.map((e) => e.toString()).toList() ?? const [],
      promoEn: (j['promoEn'] ?? '').toString(),
      promoBn: (j['promoBn'] ?? '').toString(),
      featured: j['featured'] == true,
      isOpen: _openFlag(j),
      status: (j['status'] ?? '').toString(),
      prepMinutes: (j['prepMinutes'] as num?)?.toInt() ?? 0,
      noticeEn: (j['notice'] ?? '').toString(),
      noticeBn: (j['noticeBn'] ?? '').toString(),
      openHours: (j['openHours'] ?? '').toString(),
    );
  }
}

bool _openFlag(Map<String, dynamic> j) {
  if (j['acceptingOrders'] is bool) return j['acceptingOrders'] as bool;
  if (j['open'] is bool) return j['open'] as bool;
  final status = (j['status'] ?? '').toString();
  if (status.isNotEmpty) return status == 'open';
  return true;
}

class MfProduct {
  const MfProduct({
    required this.id,
    required this.storeId,
    required this.cat,
    required this.en,
    required this.bn,
    required this.price,
    required this.emoji,
    required this.descEn,
    required this.descBn,
    required this.tag,
    required this.variants,
    this.stock,
    this.imageUrl = '',
    this.rating = 0,
    this.reviewCount = 0,
  });

  final String id;
  final String storeId;
  final String cat;
  final String en;
  final String bn;
  final int price;
  final String emoji;
  final String descEn;
  final String descBn;
  final String tag;
  final List<MfVariant> variants;

  /// Null means unlimited (bundled catalog and merchant products without a
  /// stock count); 0 means out of stock.
  final int? stock;

  /// Remote photo URL for approved merchant products (empty when none).
  final String imageUrl;

  /// Approved review average (0 when no approved reviews yet) and count.
  final double rating;
  final int reviewCount;

  bool get outOfStock => stock != null && stock! <= 0;

  String label(bool isBn) => isBn ? bn : en;
  String desc(bool isBn) => isBn ? (descBn.isEmpty ? descEn : descBn) : descEn;

  factory MfProduct.fromJson(Map<String, dynamic> j) {
    final list = <MfVariant>[];
    final raw = j['variants'];
    if (raw is List) {
      for (final v in raw) {
        if (v is List && v.length >= 3) {
          list.add(MfVariant(delta: (v[0] as num).toInt(), en: v[1].toString(), bn: v[2].toString()));
        }
      }
    }
    return MfProduct(
      id: (j['id'] ?? '').toString(),
      storeId: (j['storeId'] ?? '').toString(),
      cat: (j['cat'] ?? '').toString(),
      en: (j['en'] ?? '').toString(),
      bn: (j['bn'] ?? '').toString(),
      price: (j['price'] as num?)?.toInt() ?? 0,
      emoji: (j['emoji'] ?? '🍽️').toString(),
      descEn: (j['descEn'] ?? '').toString(),
      descBn: (j['descBn'] ?? '').toString(),
      tag: (j['tag'] ?? '').toString(),
      variants: list,
    );
  }
}

class MfVariant {
  const MfVariant({required this.delta, required this.en, required this.bn});
  final int delta;
  final String en;
  final String bn;

  String label(bool isBn) => isBn ? bn : en;
}

class MfOffer {
  const MfOffer({
    required this.code,
    required this.kind,
    required this.value,
    required this.cap,
    required this.min,
    required this.c1,
    required this.c2,
    required this.emoji,
    required this.titleEn,
    required this.titleBn,
    required this.descEn,
    required this.descBn,
  });

  final String code;
  final String kind;
  final num value;
  final num cap;
  final num min;
  final String c1;
  final String c2;
  final String emoji;
  final String titleEn;
  final String titleBn;
  final String descEn;
  final String descBn;

  String title(bool isBn) => isBn ? titleBn : titleEn;
  String desc(bool isBn) => isBn ? descBn : descEn;

  factory MfOffer.fromJson(Map<String, dynamic> j) => MfOffer(
        code: (j['code'] ?? '').toString(),
        kind: (j['kind'] ?? '').toString(),
        value: (j['value'] as num?) ?? 0,
        cap: (j['cap'] as num?) ?? 0,
        min: (j['min'] as num?) ?? 0,
        c1: (j['c1'] ?? '#D62839').toString(),
        c2: (j['c2'] ?? '#F4A300').toString(),
        emoji: (j['emoji'] ?? '🎟️').toString(),
        titleEn: (j['titleEn'] ?? '').toString(),
        titleBn: (j['titleBn'] ?? '').toString(),
        descEn: (j['descEn'] ?? '').toString(),
        descBn: (j['descBn'] ?? '').toString(),
      );
}

class MfVehicle {
  const MfVehicle({
    required this.id,
    required this.bn,
    required this.en,
    required this.emoji,
    required this.base,
    required this.perKm,
    required this.speed,
    required this.seats,
    required this.tagBn,
    required this.tagEn,
  });

  final String id;
  final String bn;
  final String en;
  final String emoji;
  final num base;
  final num perKm;
  final num speed;
  final int seats;
  final String tagBn;
  final String tagEn;

  String label(bool isBn) => isBn ? bn : en;
  String tag(bool isBn) => isBn ? tagBn : tagEn;
}

class MfParcelType {
  const MfParcelType({
    required this.id,
    required this.bn,
    required this.en,
    required this.emoji,
    required this.base,
    required this.descBn,
    required this.descEn,
  });

  final String id;
  final String bn;
  final String en;
  final String emoji;
  final num base;
  final String descBn;
  final String descEn;

  String label(bool isBn) => isBn ? bn : en;
  String desc(bool isBn) => isBn ? descBn : descEn;
}

/// Immutable catalogue bundled with the app (converted from the v1 data set).
class MfCatalog {
  const MfCatalog({
    required this.areas,
    required this.stores,
    required this.products,
    required this.offers,
    required this.vehicles,
    required this.parcelTypes,
    required this.cats,
  });

  final List<MfArea> areas;
  final List<MfStore> stores;
  final List<MfProduct> products;
  final List<MfOffer> offers;
  final List<MfVehicle> vehicles;
  final List<MfParcelType> parcelTypes;

  /// category id → [english, bangla]
  final Map<String, List<String>> cats;

  static Future<MfCatalog> load() async {
    final raw = await rootBundle.loadString('assets/data/catalog.json');
    return MfCatalog.fromJson(jsonDecode(raw) as Map<String, dynamic>);
  }

  factory MfCatalog.fromJson(Map<String, dynamic> j) {
    final areas = <MfArea>[];
    for (final a in (j['AREAS'] as List? ?? const [])) {
      if (a is List && a.length >= 5) {
        areas.add(MfArea(
          id: a[0].toString(),
          en: a[1].toString(),
          bn: a[2].toString(),
          lat: (a[3] as num).toDouble(),
          lng: (a[4] as num).toDouble(),
        ));
      }
    }
    final allStores = (j['STORES'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => MfStore.fromJson(e.cast<String, dynamic>()))
        .toList(growable: false);
    // The Shops module has been replaced by Custom Order; legacy shop stores
    // and their products are no longer exposed in the customer catalogue.
    final removedShopIds = allStores.where((s) => s.service == 'shop').map((s) => s.id).toSet();
    final stores = allStores.where((s) => s.service != 'shop').toList(growable: false);
    final products = (j['PRODUCTS'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => MfProduct.fromJson(e.cast<String, dynamic>()))
        .where((p) => !removedShopIds.contains(p.storeId))
        .toList(growable: false);
    final offers = (j['OFFERS'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => MfOffer.fromJson(e.cast<String, dynamic>()))
        .toList(growable: false);
    final vehicles = <MfVehicle>[];
    final rawVehicles = j['VEHICLES'];
    if (rawVehicles is Map) {
      for (final entry in rawVehicles.entries) {
        final v = entry.value;
        if (v is Map) {
          vehicles.add(MfVehicle(
            id: entry.key.toString(),
            bn: (v['bn'] ?? '').toString(),
            en: (v['en'] ?? '').toString(),
            emoji: (v['emoji'] ?? '🚗').toString(),
            base: (v['base'] as num?) ?? 0,
            perKm: (v['perKm'] as num?) ?? 0,
            speed: (v['speed'] as num?) ?? 20,
            seats: (v['seats'] as num?)?.toInt() ?? 1,
            tagBn: (v['tagBn'] ?? '').toString(),
            tagEn: (v['tagEn'] ?? '').toString(),
          ));
        }
      }
    }
    final parcelTypes = (j['PARCEL_TYPES'] as List? ?? const [])
        .whereType<Map>()
        .map((e) => MfParcelType(
              id: (e['id'] ?? '').toString(),
              bn: (e['bn'] ?? '').toString(),
              en: (e['en'] ?? '').toString(),
              emoji: (e['emoji'] ?? '📦').toString(),
              base: (e['base'] as num?) ?? 0,
              descBn: (e['descBn'] ?? '').toString(),
              descEn: (e['descEn'] ?? '').toString(),
            ))
        .toList(growable: false);
    final cats = <String, List<String>>{};
    final rawCats = j['CATS'];
    if (rawCats is Map) {
      for (final entry in rawCats.entries) {
        final v = entry.value;
        if (v is List && v.length >= 2) {
          cats[entry.key.toString()] = [v[0].toString(), v[1].toString()];
        }
      }
    }
    return MfCatalog(
      areas: areas,
      stores: stores,
      products: products,
      offers: offers,
      vehicles: vehicles,
      parcelTypes: parcelTypes,
      cats: cats,
    );
  }

  MfArea? area(String id) {
    for (final a in areas) {
      if (a.id == id) return a;
    }
    return null;
  }

  MfStore? store(String id) {
    for (final s in stores) {
      if (s.id == id) return s;
    }
    return null;
  }

  MfProduct? product(String id) {
    for (final p in products) {
      if (p.id == id) return p;
    }
    return null;
  }

  List<MfStore> storesOf(String service) => stores.where((s) => s.service == service).toList(growable: false);

  List<MfProduct> productsOfStore(String storeId) =>
      products.where((p) => p.storeId == storeId).toList(growable: false);

  List<MfProduct> productsOf(String service) {
    final ids = storesOf(service).map((s) => s.id).toSet();
    return products.where((p) => ids.contains(p.storeId)).toList(growable: false);
  }

  String storeName(String storeId, bool isBn) {
    final s = store(storeId);
    if (s == null) return '';
    return s.label(isBn);
  }

  String catLabel(String cat, bool isBn) {
    final c = cats[cat];
    if (c != null) return isBn ? c[1] : c[0];
    final live = mfMerchantCategoryLabel(cat, isBn);
    return live.isEmpty ? cat : live;
  }

  /// Returns a new catalogue with the old live (approved merchant) stores and
  /// products replaced by [stores]/[products] while keeping the bundled
  /// catalogue untouched.
  MfCatalog mergedWith({required List<MfStore> stores, required List<MfProduct> products}) {
    // Bundled legacy shop stores are already removed in `fromJson`; live
    // approved merchant storefronts in every category (including toys,
    // gadgets and fashion which use the `shop` service accent) stay visible.
    final liveStores = stores;
    final liveIds = liveStores.map((s) => s.id).toSet();
    final liveProducts = products.where((p) => liveIds.contains(p.storeId)).toList(growable: false);
    final keepStores = this.stores.where((s) => !s.id.startsWith('M-') && s.service != 'shop').toList(growable: false);
    final keepProducts = this.products.where((p) => !p.id.startsWith('P-')).toList(growable: false);
    return MfCatalog(
      areas: areas,
      stores: [...keepStores, ...liveStores],
      products: [...keepProducts, ...liveProducts],
      offers: offers,
      vehicles: vehicles,
      parcelTypes: parcelTypes,
      cats: cats,
    );
  }
}

const Map<String, List<String>> _merchantCats = {
  'food': ['Food', 'খাবার'],
  'grocery': ['Grocery', 'মুদি বাজার'],
  'toy': ['Toy', 'খেলনা'],
  'gadget': ['Gadget', 'গ্যাজেট'],
  'fashion': ['Fashion', 'ফ্যাশন'],
  'pharmacy': ['Pharmacy', 'ফার্মেসি'],
  'home': ['Home', 'হোম'],
  'other': ['Shopping', 'কেনাকাটা'],
};

String mfMerchantCategoryLabel(String category, bool isBn) {
  final c = _merchantCats[category];
  if (c == null) return '';
  return isBn ? c[1] : c[0];
}

String _gradientFor(String service, String category) {
  switch (service) {
    case 'food':
      return '#C8440B|#F4A300';
    case 'grocery':
    case 'pharmacy':
      return '#15803D|#22C55E';
    default:
      return '#6D28D9|#A78BFA';
  }
}

/// Maps a Worker `/v1/catalog/products` store row into a storefront.
MfStore? mfLiveStoreFromJson(Map<String, dynamic> j) {
  final id = (j['id'] ?? '').toString();
  if (id.isEmpty) return null;
  final rawService = (j['service'] ?? '').toString();
  final service = const ['food', 'grocery', 'shop', 'pharmacy'].contains(rawService) ? rawService : 'shop';
  final category = (j['category'] ?? 'other').toString();
  final grad = _gradientFor(service, category).split('|');
  final catEn = mfMerchantCategoryLabel(category, false);
  final catBn = mfMerchantCategoryLabel(category, true);
  final areaEn = (j['area'] ?? 'Dhaka').toString();
  final areaBn = (j['areaBn'] ?? 'ঢাকা').toString();
  final name = (j['name'] ?? j['nameBn'] ?? '').toString();
  final nameBn = (j['nameBn'] ?? j['name'] ?? '').toString();
  return MfStore(
    id: id,
    service: service,
    en: name,
    bn: nameBn,
    emoji: (j['emoji'] ?? (service == 'food' ? '🍽️' : (service == 'grocery' ? '🛒' : '🛍️'))).toString(),
    c1: grad[0],
    c2: grad[1],
    rating: (j['rating'] as num?)?.toDouble() ?? 0,
    reviews: (j['reviewCount'] as num?)?.toInt() ?? 0,
    etaMin: 25,
    etaMax: 40,
    fee: (j['deliveryFee'] as num?)?.toInt() ?? (j['fee'] as num?)?.toInt() ?? 0,
    tagsEn: [if (catEn.isNotEmpty) catEn, if (areaEn.isNotEmpty) areaEn],
    tagsBn: [if (catBn.isNotEmpty) catBn, if (areaBn.isNotEmpty) areaBn],
    promoEn: '',
    promoBn: '',
    featured: false,
    isOpen: _openFlag(j),
    status: (j['status'] ?? '').toString(),
    prepMinutes: (j['prepMinutes'] as num?)?.toInt() ?? 0,
    noticeEn: (j['notice'] ?? '').toString(),
    noticeBn: (j['noticeBn'] ?? '').toString(),
    openHours: (j['openHours'] ?? '').toString(),
  );
}

/// Maps a Worker `/v1/catalog/products` product row into a catalog product.
MfProduct? mfLiveProductFromJson(Map<String, dynamic> j) {
  final id = (j['id'] ?? '').toString();
  final storeId = (j['storeId'] ?? j['merchantId'] ?? '').toString();
  if (id.isEmpty || storeId.isEmpty) return null;
  final category = (j['category'] ?? 'other').toString();
  final name = (j['name'] ?? j['nameBn'] ?? '').toString();
  final nameBn = (j['nameBn'] ?? '').toString();
  final rawStock = j['stock'];
  final stock = rawStock is num ? rawStock.toInt() : null;
  return MfProduct(
    id: id,
    storeId: storeId,
    cat: category,
    en: name,
    bn: nameBn.isEmpty ? name : nameBn,
    price: (j['price'] as num?)?.toInt() ?? 0,
    emoji: (j['emoji'] ?? (category == 'food' ? '🍽️' : (category == 'grocery' ? '🛒' : '🛍️'))).toString(),
    descEn: (j['description'] ?? '').toString(),
    descBn: '',
    tag: '',
    variants: const [],
    stock: stock == null ? null : (stock < 0 ? 0 : stock),
    imageUrl: (j['imageUrl'] ?? '').toString(),
    rating: (j['rating'] as num?)?.toDouble() ?? 0,
    reviewCount: (j['reviewCount'] as num?)?.toInt() ?? 0,
  );
}
