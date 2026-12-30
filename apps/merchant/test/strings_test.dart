import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:meera_merchant/core/strings.dart';

void main() {
  group('MfStrings', () {
    test('every key has non-empty Bangla and English copy', () {
      for (final entry in MfStrings.table.entries) {
        expect(entry.value.length, 2, reason: '${entry.key} must have bn + en');
        expect(entry.value[0].trim(), isNotEmpty, reason: '${entry.key} bn is empty');
        expect(entry.value[1].trim(), isNotEmpty, reason: '${entry.key} en is empty');
      }
    });

    test('bn and en lookups + args replacement', () {
      final bn = MfStrings(true);
      final en = MfStrings(false);
      expect(bn('appName'), 'মীরা ফুডি মার্চেন্ট');
      expect(en('appName'), 'Meera Foodi Merchant');
      expect(bn('homeGreeting', args: {'name': 'রহিম'}), contains('রহিম'));
      expect(en('homeGreeting', args: {'name': 'Rahim'}), 'Welcome, Rahim');
      expect(en('missing_key_xyz'), 'missing_key_xyz');
    });

    test('no stray mixed wording remains', () {
      final bn = MfStrings(true);
      for (final key in ['homeNoOrdersMsg', 'orderEmptyMsg', 'productsSub']) {
        expect(bn(key), isNot(contains('customer অ্যাপ')), reason: key);
        expect(bn(key), contains('কাস্টমার'), reason: key);
      }
      expect(bn('storeNoteBnHint'), isNot(contains('e.g.')));
      expect(MfStrings(false)('storeNoteBnHint'), contains('e.g.'));
      expect(MfStrings(false)('storeNoteEnHint'), contains('e.g.'));
    });

    test('every literal key used in lib/ exists in the table', () {
      final keys = <String>{};
      final files = Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'));
      final callRe = RegExp(r"(?:\.t|\bt)\(([^)]*)\)");
      final litRe = RegExp(r"'([a-z][a-zA-Z0-9_]*)'");
      for (final f in files) {
        final src = f.readAsStringSync();
        for (final m in callRe.allMatches(src)) {
          final arg = m.group(1)!;
          for (final lit in litRe.allMatches(arg)) {
            final v = lit.group(1)!;
            // Only treat identifiers that look like copy keys (contain a
            // lowercase->uppercase boundary or match our key naming); skip
            // argument values such as map keys/values after `args:`.
            if (arg.contains('args:') && arg.indexOf('args:') < lit.start) continue;
            if (v.contains(RegExp(r'[A-Z]')) || MfStrings.table.containsKey(v)) keys.add(v);
          }
        }
      }
      final missing = keys.where((k) => !MfStrings.table.containsKey(k)).toList()..sort();
      expect(missing, isEmpty, reason: 'Missing string keys: $missing');
    });
  });
}
