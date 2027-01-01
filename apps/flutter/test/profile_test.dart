import 'package:flutter_test/flutter_test.dart';
import 'package:meera_customer/core/app_state.dart';
import 'package:meera_customer/core/profile.dart';

void main() {
  test('MfCustomerProfile parses approved fields and pending request', () {
    final p = MfCustomerProfile.fromJson({
      'ok': true,
      'profile': {'name': 'Nadia Islam', 'email': 'nadia@example.com', 'phone': '+8801712345678', 'updatedAt': 123},
      'request': {
        'id': 'CP-ABCDEF1234',
        'status': 'pending',
        'changes': {'name': 'Nadia Akter'},
        'requestedAt': 456,
        'decidedAt': 0,
        'note': '',
      },
    });
    expect(p.name, 'Nadia Islam');
    expect(p.email, 'nadia@example.com');
    expect(p.phone, '+8801712345678');
    expect(p.request, isNotNull);
    expect(p.request!.isPending, isTrue);
    expect(p.request!.changes['name'], 'Nadia Akter');
    expect(MfCustomerProfile.fromJson({'ok': true, 'profile': {}, 'request': null}).request, isNull);
  });

  test('MfSession keeps the verified login token across persistence', () {
    const s = MfSession(name: 'Nadia', contact: '01712345678', provider: 'phone', token: 'abc.def');
    final back = MfSession.fromJson(s.toJson());
    expect(back.token, 'abc.def');
    expect(back.copyWith(name: 'Nadia Islam').token, 'abc.def');
    const old = MfSession(name: '', contact: '01712345678', provider: 'phone');
    expect(old.token, '');
    expect(MfSession.fromJson(old.toJson()).token, '');
  });
}
