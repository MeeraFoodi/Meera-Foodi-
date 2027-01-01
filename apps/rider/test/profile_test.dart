import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:meera_rider/core/models.dart';

void main() {
  test('MfRiderProfile keeps a pending profile request through JSON roundtrip', () {
    final p = MfRiderProfile.tryParse({
      'id': 'R-ABC123',
      'status': 'approved',
      'fullName': 'Karim Mia',
      'phone': '01712345678',
      'email': 'karim@example.com',
      'vehicleType': 'bike',
      'vehicleModel': 'Bajaj Pulsar',
      'vehicleReg': 'DHAKA-HA-12-3456',
      'licenceNumber': 'DK-123456',
      'payoutAccount': {'method': 'bkash', 'name': 'Karim Mia', 'numberLast4': '5678'},
      'profileRequest': {
        'id': 'PR-1234567890',
        'status': 'pending',
        'changes': {'vehicleType': 'cng', 'fullName': 'Karim Ahmed'},
        'requestedAt': 100,
        'decidedAt': 0,
        'note': '',
      },
    })!;
    expect(p.profileRequest?.isPending, isTrue);
    expect(p.profileRequest?.changes['vehicleType'], 'cng');
    expect(p.vehicleType, 'bike');
    final back = MfRiderProfile.tryParse(jsonDecode(jsonEncode(p.toJson())))!;
    expect(back.profileRequest?.id, 'PR-1234567890');
    expect(back.profileRequest?.changes['fullName'], 'Karim Ahmed');
  });
}
