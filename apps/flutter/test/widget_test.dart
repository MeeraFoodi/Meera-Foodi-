// Pure logic / asset regression tests for Meera Foodi v2.0.
//
// These run on the host without a device: they validate that the bundled
// data-driven screen definitions match what the renderer and the localisation
// table know, and that the shared fare maths stays deterministic.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:meera_customer/core/catalog.dart';
import 'package:meera_customer/core/fare.dart';
import 'package:meera_customer/core/images.dart';
import 'package:meera_customer/core/strings.dart';
import 'package:meera_screens/meera_screens.dart';

const Set<String> _handledSectionTypes = {
  'header_search',
  'module_tiles',
  'banner_rail',
  'category_grid',
  'promo_block',
  'product_rail',
  'product_grid',
  'store_list',
  'voucher_list',
};

List<File> _screenFiles() {
  final dir = Directory('assets/screens');
  return dir
      .listSync()
      .whereType<File>()
      .where((f) => f.path.endsWith('.json'))
      .toList()
    ..sort((a, b) => a.path.compareTo(b.path));
}

void main() {
  group('bundled screen definitions', () {
    test('at least the core screens exist', () {
      final names = _screenFiles().map((f) => f.uri.pathSegments.last).toSet();
      expect(
        names,
        containsAll(<String>{
          'home.json',
          'module.food.json',
          'module.grocery.json',
          'module.pharmacy.json',
          'page.offers.json',
        }),
      );
    });

    test('every screen parses and only uses supported section types', () {
      final files = _screenFiles();
      expect(files, isNotEmpty);
      for (final file in files) {
        final decoded = jsonDecode(file.readAsStringSync());
        expect(decoded, isA<Map<String, dynamic>>(), reason: file.path);
        final spec = MfScreenSpec.fromJson((decoded as Map).cast<String, dynamic>());
        expect(spec.sections, isNotEmpty, reason: file.path);
        for (final section in spec.sections) {
          expect(
            _handledSectionTypes,
            contains(section.type),
            reason: '${file.path} → section "${section.id}" has unsupported type "${section.type}"',
          );
        }
      }
    });

    test('every @@key in the screen JSON resolves in MfStrings', () {
      final keyPattern = RegExp(r'@@([A-Za-z0-9_]+)');
      final missing = <String>{};
      for (final file in _screenFiles()) {
        final raw = file.readAsStringSync();
        for (final match in keyPattern.allMatches(raw)) {
          final key = match.group(1)!;
          if (!MfStrings.hasKey(key)) missing.add('$key (${file.uri.pathSegments.last})');
        }
      }
      expect(missing, isEmpty, reason: 'Missing localisation keys: ${missing.join(', ')}');
    });

    test('both languages have a translation for every key', () {
      for (final key in MfStrings.keys) {
        expect(MfStrings(false).call(key), isNot(key), reason: 'en missing: $key');
        expect(MfStrings(true).call(key), isNot(key), reason: 'bn missing: $key');
      }
      // Unknown keys fall back to the key itself instead of crashing.
      expect(MfStrings(false).call('__nope__'), '__nope__');
    });

    test('home exposes the six modules including pharmacy', () {
      final raw = jsonDecode(File('assets/screens/home.json').readAsStringSync()) as Map<String, dynamic>;
      final spec = MfScreenSpec.fromJson(raw);
      final modules = spec.find('module_tiles');
      expect(modules, isNotNull);
      final encoded = jsonEncode(modules!.data);
      for (final service in <String>['food', 'grocery', 'ride', 'custom', 'parcel', 'pharmacy']) {
        expect(encoded, contains('"$service"'), reason: 'home module tiles should link $service');
      }
      expect(encoded, isNot(contains('"shops"')));
      expect(File('assets/screens/module.shops.json').existsSync(), isFalse);
      expect(File('assets/art/module_shops.png').existsSync(), isFalse);
      expect(File('assets/art/module_custom.png').existsSync(), isTrue);
      expect(encoded, isNot(contains('page.offers')));
      expect(encoded, isNot(contains('doctor')));
      // Offers stay reachable from the More services grid on the same home screen.
      expect(jsonEncode(raw), contains('page.offers'));
    });
  });

  group('catalogue + images', () {
    late Map<String, dynamic> catalogJson;
    late MfCatalog catalog;

    setUpAll(() {
      catalogJson = jsonDecode(File('assets/data/catalog.json').readAsStringSync()) as Map<String, dynamic>;
      catalog = MfCatalog.fromJson(catalogJson);
    });

    test('catalogue has areas, stores, products, offers and vehicles', () {
      expect(catalog.areas.length, 20);
      // 2 legacy Shops stores and their 16 products are filtered out because
      // the Shops module has been replaced by Custom Order.
      expect(catalog.stores.length, 8);
      expect(catalog.stores.any((s) => s.service == 'shop'), isFalse);
      expect(catalog.products.length, greaterThanOrEqualTo(59));
      expect(catalog.products.any((p) => p.storeId == 'gadget-hub' || p.storeId == 'deshi-fashion'), isFalse);
      expect(catalog.offers.length, 3);
      expect(catalog.vehicles.map((v) => v.id), containsAll(<String>['bike', 'cng', 'car']));
      expect(catalog.parcelTypes.length, 4);
      expect(catalog.area('dhanmondi'), isNotNull);
      expect(catalog.storeName(catalog.stores.first.id, true), isNotEmpty);
      expect(catalog.storeName('nonexistent', true), isEmpty);
    });

    test('catalog and image map asset paths exist on disk', () {
      final imagesJson = jsonDecode(File('assets/data/images.json').readAsStringSync()) as Map<String, dynamic>;
      final images = MfImages.fromJson(imagesJson);
      expect(images.products, isNotEmpty);
      expect(images.stores, isNotEmpty);

      final missing = <String>[];
      void check(String path) {
        if (!File(path).existsSync()) missing.add(path);
      }

      for (final path in images.products.values) {
        check(path);
      }
      for (final path in images.stores.values) {
        check(path);
      }
      for (final file in _screenFiles()) {
        final raw = file.readAsStringSync();
        for (final match in RegExp(r'"(assets/img/[^"]+)"').allMatches(raw)) {
          check(match.group(1)!);
        }
      }
      expect(missing, isEmpty, reason: 'Missing image assets: ${missing.toSet().join(', ')}');
    });
  });

  group('fare rules', () {
    test('round5 rounds to nearest 5', () {
      expect(mfRound5(98.8), 100);
      expect(mfRound5(112), 110);
      expect(mfRound5(113), 115);
      expect(mfRound5(0), 0);
    });

    test('ride fares match base + perKm * km rounded to 5', () {
      // Bike: base 40, perKm 14, 4.2 km → 40 + 58.8 = 98.8 → 100
      expect(mfRideFare(base: 40, perKm: 14, km: 4.2), 100);
      // CNG: base 70, perKm 22, 4.2 km → 70 + 92.4 = 162.4 → 160
      expect(mfRideFare(base: 70, perKm: 22, km: 4.2), 160);
      // Car: base 120, perKm 32, 4.2 km → 120 + 134.4 = 254.4 → 255
      expect(mfRideFare(base: 120, perKm: 32, km: 4.2), 255);
    });

    test('parcel fares use the shared 14 tk/km rate', () {
      expect(mfParcelPerKm, 14);
      // Document: base 70, 3 km → 70 + 42 = 112 → 110
      expect(mfParcelFare(base: 70, km: 3), 110);
      // Food: base 90, 3 km → 90 + 42 = 132 → 130
      expect(mfParcelFare(base: 90, km: 3), 130);
    });

    test('fallback minutes are sane', () {
      expect(mfFallbackRideMinutes(40, 5), greaterThanOrEqualTo(5));
      expect(mfFallbackRideMinutes(0, 5), 5);
      expect(mfFallbackParcelMinutes(1), greaterThanOrEqualTo(12));
      expect(mfFallbackParcelMinutes(18), 68);
    });

    test('distance is rounded to one decimal for display and fares', () {
      expect(mfRoundKm(3.14159), 3.1);
      expect(mfRoundKm(2.05), 2.1);
    });
  });
}
