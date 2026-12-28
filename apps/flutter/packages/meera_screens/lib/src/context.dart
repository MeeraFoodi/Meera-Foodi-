import 'package:flutter/material.dart';

import 'models.dart';

/// Builds an original illustration for a module/art key. The host app decides
/// whether to use a bundled asset, a custom painter or an icon placeholder.
typedef MfArtBuilder = Widget Function(BuildContext context, String key, double size);

/// Everything a section renderer needs from the host app.
class MfSectionContext {
  const MfSectionContext({
    required this.text,
    required this.onAction,
    this.art,
    this.isBn = true,
    this.pagePadding = 16,
    this.addressLine,
    this.onAddressTap,
    this.greetingName,
    this.logo,
    this.cartCount = 0,
    this.onCartTap,
    this.notifications = 0,
    this.onNotificationsTap,
    this.qtyOf,
    this.favouriteOf,
    this.onToggleFavourite,
    this.badgeOf,
  });

  /// Resolves a localisation key (without the "@@" prefix) to display text.
  final String Function(String key) text;

  /// Called when a tile, card or banner is tapped.
  final void Function(MfActionSpec action) onAction;

  /// Maps a module key ("food", "grocery", "ride", …) to an illustration.
  final MfArtBuilder? art;

  final bool isBn;
  final double pagePadding;
  final String? addressLine;
  final VoidCallback? onAddressTap;
  final String? greetingName;
  final Widget Function(double size)? logo;
  final int cartCount;
  final VoidCallback? onCartTap;
  final int notifications;
  final VoidCallback? onNotificationsTap;
  final int Function(String productId)? qtyOf;
  final bool Function(String productId)? favouriteOf;
  final void Function(String productId)? onToggleFavourite;

  /// Optional dynamic label override per module key (e.g. "শীঘ্রই আসছে").
  final String? Function(String moduleKey)? badgeOf;

  /// Resolves localised values:
  ///  * `"@@key"` → [text] lookup
  ///  * `{"bn": "...", "en": "..."}` → picks the active language
  ///  * anything else → plain string
  String resolve(Object? raw) {
    if (raw == null) return '';
    if (raw is Map) {
      final pick = isBn ? (raw['bn'] ?? raw['en']) : (raw['en'] ?? raw['bn']);
      return resolve(pick);
    }
    final value = raw.toString();
    if (value.startsWith('@@')) return text(value.substring(2));
    return value;
  }

  /// Converts Western digits to Bengali digits when the app is in Bangla.
  String digits(Object input) {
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

  /// Formats a number as taka, e.g. `৳320` / `৳৩২০`.
  String money(num value) {
    final isWhole = value == value.roundToDouble();
    final raw = isWhole ? value.toInt().toString() : value.toStringAsFixed(1);
    return '৳${digits(raw)}';
  }

  /// Formats a delivery estimate, e.g. `25–35 min` / `২৫–৩৫ মিনিট`.
  String eta(int min, int max) => isBn ? '${digits(min)}–${digits(max)} মিনিট' : '$min–$max min';

  MfSectionContext copyWith({String? addressLine, void Function(MfActionSpec action)? onAction}) => MfSectionContext(
        text: text,
        onAction: onAction ?? this.onAction,
        art: art,
        isBn: isBn,
        pagePadding: pagePadding,
        addressLine: addressLine ?? this.addressLine,
        onAddressTap: onAddressTap,
        greetingName: greetingName,
        logo: logo,
        cartCount: cartCount,
        onCartTap: onCartTap,
        notifications: notifications,
        onNotificationsTap: onNotificationsTap,
        qtyOf: qtyOf,
        favouriteOf: favouriteOf,
        onToggleFavourite: onToggleFavourite,
        badgeOf: badgeOf,
      );
}
