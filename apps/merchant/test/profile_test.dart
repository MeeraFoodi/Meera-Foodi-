import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:meera_merchant/core/models.dart';

void main() {
  test('MfApplication keeps a pending profile request through JSON roundtrip', () {
    final app = MfApplication.tryParse({
      'id': 'M-ABC123',
      'type': 'merchant',
      'status': 'approved',
      'data': {'shopName': 'Rahima Store', 'ownerName': 'Rahima Begum'},
      'profileRequest': {
        'id': 'PR-1234567890',
        'status': 'pending',
        'changes': {'shopName': 'Rahima Mini Mart', 'addressLine': 'Shop 9, Mirpur 2'},
        'requestedAt': 100,
        'decidedAt': 0,
        'note': '',
      },
    })!;
    expect(app.profileRequest?.isPending, isTrue);
    expect(app.profileRequest?.changes['shopName'], 'Rahima Mini Mart');
    expect(app.shopName, 'Rahima Store');
    final back = MfApplication.tryParse(jsonDecode(jsonEncode(app.toJson())))!;
    expect(back.profileRequest?.id, 'PR-1234567890');
    expect(back.profileRequest?.changes['addressLine'], 'Shop 9, Mirpur 2');
  });
}
