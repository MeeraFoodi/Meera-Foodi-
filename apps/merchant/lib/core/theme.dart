import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

/// Merchant accents on top of the shared Meera Foodi design system. The
/// primary stays the same burnt orange as the customer app so every screen
/// feels like one product family; violet is used for shop-related accents.
class MerchantColors {
  MerchantColors._();

  static const Color primary = MfColors.brand;
  static const Color primaryDark = Color(0xFF9E3507);
  static const Color primarySoft = MfColors.brandSoft;
  static const Color secondary = MfColors.custom;
  static const Color secondarySoft = MfColors.customSoft;
  static const Color success = MfColors.grocery;
  static const Color warning = MfColors.parcel;
  static const Color info = MfColors.ride;
  static const Color cream = MfColors.cream;
  static const Color darkBg = MfColors.darkBg;
}

/// Light / dark M3 themes for the Merchant app — the customer app's default
/// `MfTheme` palette, unchanged.
class MerchantTheme {
  MerchantTheme._();

  static ThemeData light() => MfTheme.light();
  static ThemeData dark() => MfTheme.dark();
}
