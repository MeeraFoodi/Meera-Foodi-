import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

/// Rider-only palette: blue primary, violet secondary, warm cream paper and
/// deep navy dark mode. Semantic success green and danger red stay unchanged.
class RiderColors {
  RiderColors._();

  static const Color primary = Color(0xFF1D4ED8);
  static const Color primaryDark = Color(0xFF1E40AF);
  static const Color primarySoft = Color(0xFFCFE2F1);
  static const Color primarySoftDark = Color(0xFF16264F);
  static const Color onPrimarySoftDark = Color(0xFF93B4FF);

  static const Color secondary = Color(0xFF6D28D9);
  static const Color secondarySoft = Color(0xFFE7DDFB);
  static const Color secondarySoftDark = Color(0xFF2A1C4D);

  static const Color cream = Color(0xFFFEF6E5);
  static const Color darkBg = Color(0xFF0E1626);
}

const MfThemeColors _riderThemeColors = MfThemeColors(
  primary: RiderColors.primary,
  onPrimary: Colors.white,
  secondary: RiderColors.secondary,
  onSecondary: Colors.white,
  primarySoft: RiderColors.primarySoft,
  primarySoftDark: RiderColors.primarySoftDark,
  onPrimarySoft: RiderColors.primary,
  onPrimarySoftDark: RiderColors.onPrimarySoftDark,
  secondarySoft: RiderColors.secondarySoft,
  secondarySoftDark: RiderColors.secondarySoftDark,
  navIndicatorDark: RiderColors.primarySoftDark,
);

/// Light / dark M3 themes for the Rider app (customer app keeps its own theme).
class RiderTheme {
  RiderTheme._();

  static ThemeData light() => MfTheme.light(colors: _riderThemeColors);
  static ThemeData dark() => MfTheme.dark(colors: _riderThemeColors);
}
