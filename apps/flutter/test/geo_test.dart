import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:meera_customer/core/api.dart';
import 'package:meera_customer/core/catalog.dart';
import 'package:meera_customer/core/geo.dart';

void main() {
  final catalog = MfCatalog.fromJson(jsonDecode(File('assets/data/catalog.json').readAsStringSync()) as Map<String, dynamic>);

  test('haversine: Dhanmondi -> Gulshan is roughly 7 km as the crow flies', () {
    final d = mfHaversineKm(23.7461, 90.3742, 23.7925, 90.4078);
    expect(d, greaterThan(5.5));
    expect(d, lessThan(7.5));
  });

  test('nearest area snaps a GPS fix to the right catalogue area', () {
    expect(mfNearestArea(catalog.areas, 23.7465, 90.3750)!.id, 'dhanmondi');
    expect(mfNearestArea(catalog.areas, 23.7930, 90.4070)!.id, 'gulshan');
    expect(mfNearestAreaKm(catalog.areas, 23.7465, 90.3750), lessThan(0.2));
  });

  test('service-area guard rejects points outside Dhaka', () {
    expect(mfInsideServiceArea(23.78, 90.40), isTrue);
    expect(mfInsideServiceArea(22.3569, 91.7832), isFalse); // Chittagong
    expect(mfInsideServiceArea(24.8949, 91.8687), isFalse); // Sylhet
  });

  test('route geometry parser keeps valid [lat,lng] pairs only', () {
    final pts = MeeraApi.parseGeometry([
      [23.7461, 90.3742],
      [23.76, 90.39, 'extra'],
      ['x', 1],
      [999, 90],
      null,
    ]);
    expect(pts.length, 2);
    expect(pts.first, [23.7461, 90.3742]);
    expect(MeeraApi.parseGeometry(null), isEmpty);
  });
}
