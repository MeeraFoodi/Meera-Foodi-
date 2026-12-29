import 'package:flutter_test/flutter_test.dart';
import 'package:meera_customer/core/app_release.dart';

void main() {
  group('mfIsNewerVersion', () {
    test('compares dotted numeric versions', () {
      expect(mfIsNewerVersion('2.2.0', '2.1.3'), isTrue);
      expect(mfIsNewerVersion('2.1.10', '2.1.9'), isTrue);
      expect(mfIsNewerVersion('3.0', '2.9.9'), isTrue);
      expect(mfIsNewerVersion('2.1.3', '2.1.3'), isFalse);
      expect(mfIsNewerVersion('2.1.2', '2.1.3'), isFalse);
      expect(mfIsNewerVersion('2.1', '2.1.0'), isFalse);
    });

    test('accepts v-prefix, build suffix and pre-release suffix', () {
      expect(mfIsNewerVersion('v2.2.0+220', '2.1.3+213'), isTrue);
      expect(mfIsNewerVersion('2.2.0-beta.1', '2.1.3'), isTrue);
      expect(mfIsNewerVersion('v2.1.3+213', '2.1.3'), isFalse);
    });

    test('empty or garbage latest never counts as newer', () {
      expect(mfIsNewerVersion('', '2.1.3'), isFalse);
      expect(mfIsNewerVersion('v', '2.1.3'), isFalse);
      expect(mfIsNewerVersion('abc', '2.0.0'), isFalse);
    });
  });

  group('MfAppRelease', () {
    final sha = 'a' * 64;
    final release = MfAppRelease.fromJson({
      'version': '2.2.0',
      'tag': 'v2.2.0',
      'apkUrl': 'https://github.com/MeeraFoodi/Meera-Foodi-/releases/download/v2.2.0/MeeraFoodi-v2.2.0.apk',
      'size': 60837591,
      'sha256': sha.toUpperCase(),
      'notes': 'Notes',
      'publishedAt': '2026-01-02T03:04:05Z',
      'releaseUrl': 'https://github.com/MeeraFoodi/Meera-Foodi-/releases/tag/v2.2.0',
    });

    test('parses Worker payload and normalises sha256', () {
      expect(release.hasApk, isTrue);
      expect(release.version, '2.2.0');
      expect(release.tag, 'v2.2.0');
      expect(release.size, 60837591);
      expect(release.sha256, sha);
      expect(release.notes, 'Notes');
      expect(release.releaseUrl, contains('/releases/tag/v2.2.0'));
    });

    test('rejects bad sha256 and missing apk', () {
      final bad = MfAppRelease.fromJson({
        'version': '2.2.0',
        'apkUrl': 'https://example.com/a.apk',
        'sha256': 'not-a-hash',
        'size': 'oops',
      });
      expect(bad.sha256, isNull);
      expect(bad.size, 0);
      expect(MfAppRelease.fromJson({'version': '2.2.0'}).hasApk, isFalse);
      expect(MfAppRelease.fromJson({}).hasApk, isFalse);
    });

    test('size label and safe apk file name', () {
      expect(release.sizeLabel, '58.0 MB');
      expect(MfAppRelease.fromJson({'version': '2.2.0', 'size': 0}).sizeLabel, '');
      expect(release.apkFileName, 'MeeraFoodi-v2.2.0.apk');
      expect(MfAppRelease.fromJson({'version': '2.2/../x'}).apkFileName, 'MeeraFoodi-v2.2_.._x.apk');
    });
  });
}
