import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'tokens.dart';

/// Builds the light and dark [ThemeData] for Meera Foodi.
///
/// Headings use Poppins with a Hind Siliguri fallback so Bangla glyphs always
/// render; body copy uses Hind Siliguri (bundled, no network font fetch).
class MfTheme {
  MfTheme._();

  static const String fontBody = 'HindSiliguri';
  static const String fontDisplay = 'Poppins';
  static const List<String> _fallback = ['HindSiliguri'];

  static ThemeData light() => _build(Brightness.light);
  static ThemeData dark() => _build(Brightness.dark);

  static TextTheme _textTheme(Color ink, Color inkSoft, Color muted) {
    TextStyle display(double size, FontWeight w) => TextStyle(
          fontFamily: fontDisplay,
          fontFamilyFallback: _fallback,
          fontSize: size,
          fontWeight: w,
          height: 1.18,
          letterSpacing: -0.3,
          color: ink,
        );
    TextStyle body(double size, FontWeight w, {Color? color, double h = 1.45}) => TextStyle(
          fontFamily: fontBody,
          fontFamilyFallback: const [fontDisplay],
          fontSize: size,
          fontWeight: w,
          height: h,
          color: color ?? ink,
        );
    return TextTheme(
      displayLarge: display(34, FontWeight.w800),
      displayMedium: display(28, FontWeight.w800),
      displaySmall: display(24, FontWeight.w700),
      headlineLarge: display(22, FontWeight.w700),
      headlineMedium: display(20, FontWeight.w700),
      headlineSmall: display(18, FontWeight.w700),
      titleLarge: display(17, FontWeight.w700),
      titleMedium: display(15, FontWeight.w600),
      titleSmall: body(14, FontWeight.w600),
      bodyLarge: body(15.5, FontWeight.w500),
      bodyMedium: body(14, FontWeight.w400),
      bodySmall: body(12.5, FontWeight.w400, color: inkSoft),
      labelLarge: display(14.5, FontWeight.w600),
      labelMedium: body(12.5, FontWeight.w600),
      labelSmall: body(11, FontWeight.w500, color: muted),
    );
  }

  static ThemeData _build(Brightness brightness) {
    final dark = brightness == Brightness.dark;
    final surface = dark ? MfColors.darkSurface : MfColors.surface;
    final ink = dark ? MfColors.darkInk : MfColors.ink;
    final inkSoft = dark ? MfColors.darkInkSoft : MfColors.inkSoft;
    final muted = dark ? MfColors.darkMuted : MfColors.muted;
    final line = dark ? MfColors.darkLine : MfColors.line;
    final lineStrong = dark ? MfColors.darkLineStrong : MfColors.lineStrong;
    final bg = dark ? MfColors.darkBg : MfColors.cream;

    final scheme = ColorScheme(
      brightness: brightness,
      primary: MfColors.brand,
      onPrimary: Colors.white,
      secondary: MfColors.amber,
      onSecondary: MfColors.inkStrong,
      tertiary: MfColors.grocery,
      onTertiary: Colors.white,
      error: MfColors.danger,
      onError: Colors.white,
      surface: surface,
      onSurface: ink,
      surfaceContainerLowest: dark ? MfColors.darkBg : Colors.white,
      surfaceContainerLow: dark ? MfColors.darkSurface : const Color(0xFFFFFBF3),
      surfaceContainer: dark ? MfColors.darkSurface2 : const Color(0xFFFFF7EA),
      surfaceContainerHigh: dark ? MfColors.darkSurface3 : const Color(0xFFF8EFE0),
      surfaceContainerHighest: dark ? const Color(0xFF343A44) : const Color(0xFFF3E7D5),
      onSurfaceVariant: inkSoft,
      outline: line,
      outlineVariant: lineStrong,
    );

    final text = _textTheme(ink, inkSoft, muted);

    final inputBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(MfRadii.m),
      borderSide: BorderSide(color: lineStrong, width: 1.2),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      fontFamily: fontBody,
      scaffoldBackgroundColor: bg,
      canvasColor: surface,
      splashFactory: InkSparkle.splashFactory,
      visualDensity: VisualDensity.standard,
      textTheme: text,
      primaryTextTheme: text,
      dividerColor: line,
      dividerTheme: DividerThemeData(color: line, thickness: 1, space: 1),
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.transparent,
        surfaceTintColor: Colors.transparent,
        foregroundColor: ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        systemOverlayStyle: dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
        titleTextStyle: text.titleLarge,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: MfColors.brand,
          foregroundColor: Colors.white,
          minimumSize: const Size(64, 52),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          textStyle: text.labelLarge,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.m)),
          elevation: 0,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: MfColors.brand,
          minimumSize: const Size(48, 44),
          textStyle: TextStyle(
            fontFamily: fontDisplay,
            fontFamilyFallback: _fallback,
            fontSize: 13.5,
            fontWeight: FontWeight.w600,
          ),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.s)),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: ink,
          minimumSize: const Size(64, 52),
          side: BorderSide(color: lineStrong, width: 1.2),
          textStyle: text.labelLarge,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.m)),
        ),
      ),
      iconTheme: IconThemeData(color: ink, size: 22),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: dark ? MfColors.darkSurface2 : Colors.white,
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
        hintStyle: TextStyle(fontFamily: fontBody, fontSize: 15, color: muted, fontWeight: FontWeight.w400),
        labelStyle: TextStyle(fontFamily: fontBody, fontSize: 14.5, color: muted),
        floatingLabelStyle: const TextStyle(fontFamily: fontBody, color: MfColors.brand, fontWeight: FontWeight.w600),
        errorStyle: const TextStyle(fontFamily: fontBody, fontSize: 12.5, color: MfColors.danger, height: 1.3),
        prefixIconColor: muted,
        suffixIconColor: muted,
        border: inputBorder,
        enabledBorder: inputBorder,
        focusedBorder: inputBorder.copyWith(borderSide: const BorderSide(color: MfColors.brand, width: 1.7)),
        errorBorder: inputBorder.copyWith(borderSide: const BorderSide(color: MfColors.danger, width: 1.3)),
        focusedErrorBorder: inputBorder.copyWith(borderSide: const BorderSide(color: MfColors.danger, width: 1.7)),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: dark ? MfColors.darkSurface3 : MfColors.inkStrong,
        contentTextStyle: TextStyle(fontFamily: fontBody, fontSize: 14, color: Colors.white, fontWeight: FontWeight.w500),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.m)),
        insetPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: Colors.transparent,
        surfaceTintColor: Colors.transparent,
        modalBackgroundColor: Colors.transparent,
        elevation: 0,
        modalElevation: 0,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: MfColors.brandSoft,
        height: 68,
        elevation: 0,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(color: MfColors.brand),
      tooltipTheme: TooltipThemeData(
        decoration: BoxDecoration(color: MfColors.inkStrong, borderRadius: BorderRadius.circular(MfRadii.xs)),
        textStyle: const TextStyle(fontFamily: fontBody, color: Colors.white, fontSize: 12.5),
      ),
    );
  }
}

/// Convenience accessors used by every Meera widget.
extension MfContext on BuildContext {
  bool get isDark => Theme.of(this).brightness == Brightness.dark;
  Color get mfBg => isDark ? MfColors.darkBg : MfColors.cream;
  Color get mfSurface => isDark ? MfColors.darkSurface : MfColors.surface;
  Color get mfSurface2 => isDark ? MfColors.darkSurface2 : const Color(0xFFFFFBF4);
  Color get mfSurface3 => isDark ? MfColors.darkSurface3 : const Color(0xFFF8EFE0);
  Color get mfInk => isDark ? MfColors.darkInk : MfColors.ink;
  Color get mfInkSoft => isDark ? MfColors.darkInkSoft : MfColors.inkSoft;
  Color get mfMuted => isDark ? MfColors.darkMuted : MfColors.muted;
  Color get mfLine => isDark ? MfColors.darkLine : MfColors.line;
  Color get mfLineStrong => isDark ? MfColors.darkLineStrong : MfColors.lineStrong;
  Color get mfSkeleton => isDark ? MfColors.darkSurface3 : const Color(0xFFE7E1D4);
  Color get mfSkeletonHi => isDark ? const Color(0xFF3F4650) : const Color(0xFFF8F4EA);
  TextTheme get mfText => Theme.of(this).textTheme;
}
