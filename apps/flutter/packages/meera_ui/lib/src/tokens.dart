import 'package:flutter/material.dart';

/// Raw colour tokens of the Meera Foodi design system.
///
/// The palette follows the observed super-app design language: a burnt-orange
/// home header, one accent per service module, warm cream paper and a
/// neutral ink scale that has matching dark-mode values.
class MfColors {
  MfColors._();

  // Brand / module accents (header bands, active controls, tinted cards).
  static const Color brand = Color(0xFFC8440B);
  static const Color brandBright = Color(0xFFE8590C);
  static const Color brandSoft = Color(0xFFFFE7D6);
  static const Color grocery = Color(0xFF15803D);
  static const Color grocerySoft = Color(0xFFD7EAD0);
  static const Color ride = Color(0xFF1D4ED8);
  static const Color rideSoft = Color(0xFFCFE2F1);
  static const Color custom = Color(0xFF6D28D9);
  static const Color customSoft = Color(0xFFE7DDFB);
  // Kept for legacy shop order records; new custom orders share the violet.
  static const Color shops = custom;
  static const Color shopsSoft = customSoft;
  static const Color parcel = Color(0xFFB45309);
  static const Color parcelSoft = Color(0xFFFBE7C6);
  static const Color skyBlue = Color(0xFF0369A1);
  static const Color skyBlueSoft = Color(0xFFD6EAF8);

  // Supporting brand colours.
  static const Color red = Color(0xFFD62839);
  static const Color redSoft = Color(0xFFFFE4E6);
  static const Color amber = Color(0xFFF4A300);
  static const Color amberSoft = Color(0xFFFFF2D6);
  static const Color green = Color(0xFF083D2E);
  static const Color success = Color(0xFF15803D);
  static const Color successSoft = Color(0xFFD7EAD0);
  static const Color danger = Color(0xFFD62839);
  static const Color dangerSoft = Color(0xFFFFE4E6);
  static const Color info = Color(0xFF1D4ED8);
  static const Color infoSoft = Color(0xFFCFE2F1);

  // Light neutrals.
  static const Color cream = Color(0xFFFEF6E5);
  static const Color creamDeep = Color(0xFFF8ECDC);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color ink = Color(0xFF1D2025);
  static const Color inkStrong = Color(0xFF171A1F);
  static const Color inkSoft = Color(0xFF4B5563);
  static const Color muted = Color(0xFF7A8494);
  static const Color mutedLight = Color(0xFF98A2B3);
  static const Color line = Color(0xFFECEEE9);
  static const Color lineStrong = Color(0xFFDDE1DA);
  static const Color white = Color(0xFFFFFFFF);

  // Dark neutrals.
  static const Color darkBg = Color(0xFF0E1626);
  static const Color darkSurface = Color(0xFF171A1F);
  static const Color darkSurface2 = Color(0xFF1D2025);
  static const Color darkSurface3 = Color(0xFF2A2F37);
  static const Color darkInk = Color(0xFFF5F7FA);
  static const Color darkInkSoft = Color(0xFFCBD2DC);
  static const Color darkMuted = Color(0xFF98A2B3);
  static const Color darkLine = Color(0xFF2A2F37);
  static const Color darkLineStrong = Color(0xFF3A404A);
}

/// Corner radii used across cards, sheets, inputs and tiles.
class MfRadii {
  MfRadii._();
  static const double xs = 8;
  static const double s = 12;
  static const double m = 16;
  static const double l = 20;
  static const double xl = 28;
  static const double pill = 999;
}

/// 4-pt spacing scale.
class MfSpace {
  MfSpace._();
  static const double xxs = 2;
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double xxl = 28;
  static const double xxxl = 36;
}

/// Motion durations. Kept short so the app feels snappy.
class MfDurations {
  MfDurations._();
  static const Duration fast = Duration(milliseconds: 160);
  static const Duration normal = Duration(milliseconds: 260);
  static const Duration slow = Duration(milliseconds: 420);
  static const Duration splash = Duration(milliseconds: 1500);
}

class MfShadows {
  MfShadows._();

  static List<BoxShadow> card(Brightness b) => b == Brightness.dark
      ? const [BoxShadow(color: Color(0x33000000), blurRadius: 18, offset: Offset(0, 6))]
      : const [
          BoxShadow(color: Color(0x0F1D2025), blurRadius: 18, offset: Offset(0, 6)),
          BoxShadow(color: Color(0x0A1D2025), blurRadius: 3, offset: Offset(0, 1)),
        ];

  static List<BoxShadow> floating(Brightness b) => b == Brightness.dark
      ? const [BoxShadow(color: Color(0x66000000), blurRadius: 28, offset: Offset(0, 12))]
      : const [BoxShadow(color: Color(0x1F1D2025), blurRadius: 28, offset: Offset(0, 12))];

  static List<BoxShadow> accent(Color c) => [
        BoxShadow(color: c.withValues(alpha: 0.28), blurRadius: 20, offset: const Offset(0, 8)),
      ];
}

/// Describes one service module's accent colour, tinted soft colour, labels and
/// own colour family. The ride module takes the slot the reference app used
/// for its pharmacy vertical.
class MfModuleStyle {
  final String key;
  final Color accent;
  final Color soft;
  final Color softDark;
  final IconData icon;
  final String labelBn;
  final String labelEn;
  final String subtitleBn;
  final String subtitleEn;

  const MfModuleStyle({
    required this.key,
    required this.accent,
    required this.soft,
    required this.softDark,
    required this.icon,
    required this.labelBn,
    required this.labelEn,
    required this.subtitleBn,
    required this.subtitleEn,
  });

  String label(bool bn) => bn ? labelBn : labelEn;
  String subtitle(bool bn) => bn ? subtitleBn : subtitleEn;
  Color softFor(Brightness b) => b == Brightness.dark ? softDark : soft;
}

class MfModules {
  MfModules._();

  static const food = MfModuleStyle(
    key: 'food',
    accent: MfColors.brand,
    soft: MfColors.brandSoft,
    softDark: Color(0xFF3B2114),
    icon: Icons.restaurant_rounded,
    labelBn: 'খাবার',
    labelEn: 'Food',
    subtitleBn: 'রেস্টুরেন্ট ও হোম-কিচেন',
    subtitleEn: 'Restaurants & home kitchens',
  );

  static const grocery = MfModuleStyle(
    key: 'grocery',
    accent: MfColors.grocery,
    soft: MfColors.grocerySoft,
    softDark: Color(0xFF15321F),
    icon: Icons.shopping_basket_rounded,
    labelBn: 'গ্রোসারি',
    labelEn: 'Grocery',
    subtitleBn: 'বাজার, ফল ও নিত্যপণ্য',
    subtitleEn: 'Bazar, fruits & daily needs',
  );

  static const ride = MfModuleStyle(
    key: 'ride',
    accent: MfColors.ride,
    soft: MfColors.rideSoft,
    softDark: Color(0xFF16264F),
    icon: Icons.two_wheeler_rounded,
    labelBn: 'রাইড',
    labelEn: 'Ride',
    subtitleBn: 'বাইক, সিএনজি ও কার',
    subtitleEn: 'Bike, CNG & car',
  );

  static const custom = MfModuleStyle(
    key: 'custom',
    accent: MfColors.custom,
    soft: MfColors.customSoft,
    softDark: Color(0xFF2A1C4D),
    icon: Icons.edit_note_rounded,
    labelBn: 'কাস্টম অর্ডার',
    labelEn: 'Custom Order',
    subtitleBn: 'যা দরকার, রাইডার কিনে আনবে',
    subtitleEn: 'Anything you need, fetched by a rider',
  );

  /// Legacy alias for old shop order records.
  static const shops = custom;

  static const parcel = MfModuleStyle(
    key: 'parcel',
    accent: MfColors.parcel,
    soft: MfColors.parcelSoft,
    softDark: Color(0xFF3A2913),
    icon: Icons.inventory_2_rounded,
    labelBn: 'পার্সেল',
    labelEn: 'Parcel',
    subtitleBn: 'এক জায়গা থেকে আরেক জায়গায়',
    subtitleEn: 'Send across the city',
  );

  static const pharmacy = MfModuleStyle(
    key: 'pharmacy',
    accent: MfColors.skyBlue,
    soft: MfColors.skyBlueSoft,
    softDark: Color(0xFF1D2025),
    icon: Icons.local_pharmacy_rounded,
    labelBn: 'ফার্মেসি',
    labelEn: 'Pharmacy',
    subtitleBn: 'ঔষধ, স্বাস্থ্য ও যত্ন',
    subtitleEn: 'Medicine, health & care',
  );

  static const offers = MfModuleStyle(
    key: 'offers',
    accent: MfColors.red,
    soft: MfColors.redSoft,
    softDark: Color(0xFF3D171B),
    icon: Icons.local_offer_rounded,
    labelBn: 'অফার',
    labelEn: 'Offers',
    subtitleBn: 'আজকের সেরা ডিল',
    subtitleEn: "Today's best deals",
  );

  static const wallet = MfModuleStyle(
    key: 'wallet',
    accent: MfColors.green,
    soft: MfColors.grocerySoft,
    softDark: Color(0xFF15321F),
    icon: Icons.account_balance_wallet_rounded,
    labelBn: 'ওয়ালেট',
    labelEn: 'Wallet',
    subtitleBn: 'ব্যালেন্স, টপ-আপ ও ক্যাশব্যাক',
    subtitleEn: 'Balance, top-up & cashback',
  );

  static const favourites = MfModuleStyle(
    key: 'favourites',
    accent: MfColors.red,
    soft: MfColors.redSoft,
    softDark: Color(0xFF3D171B),
    icon: Icons.favorite_rounded,
    labelBn: 'ফেভারিটস',
    labelEn: 'Favourites',
    subtitleBn: 'সেভ করা দোকান ও পণ্য',
    subtitleEn: 'Saved stores & items',
  );

  static const messages = MfModuleStyle(
    key: 'messages',
    accent: MfColors.ride,
    soft: MfColors.rideSoft,
    softDark: Color(0xFF16264F),
    icon: Icons.chat_bubble_rounded,
    labelBn: 'মেসেজ',
    labelEn: 'Messages',
    subtitleBn: 'সাপোর্ট ও নোটিফিকেশন',
    subtitleEn: 'Support & notifications',
  );

  static const support = MfModuleStyle(
    key: 'support',
    accent: MfColors.parcel,
    soft: MfColors.parcelSoft,
    softDark: Color(0xFF3A2913),
    icon: Icons.support_agent_rounded,
    labelBn: 'সাপোর্ট',
    labelEn: 'Support',
    subtitleBn: 'সাহায্য ও অভিযোগ',
    subtitleEn: 'Help & tickets',
  );

  static const Map<String, MfModuleStyle> _byKey = {
    'food': food,
    'grocery': grocery,
    'ride': ride,
    'custom': custom,
    'shops': custom,
    'pharmacy': pharmacy,
    'parcel': parcel,
    'offers': offers,
    'wallet': wallet,
    'favourites': favourites,
    'messages': messages,
    'support': support,
  };

  static MfModuleStyle of(String key) => _byKey[key] ?? food;
}
