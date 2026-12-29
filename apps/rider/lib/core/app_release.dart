/// Latest Meera Foodi Rider release advertised by the Worker
/// (`/v1/app/latest/rider`) for the
/// in-app updater. Pure data + version comparison so it stays unit-testable.
class MfAppRelease {
  const MfAppRelease({
    required this.version,
    required this.tag,
    required this.apkUrl,
    required this.size,
    this.sha256,
    this.notes = '',
    this.publishedAt,
    this.releaseUrl,
  });

  final String version;
  final String tag;
  final String apkUrl;

  /// APK size in bytes from the GitHub release asset (0 when unknown).
  final int size;

  /// Lower-case SHA-256 of the APK when GitHub exposes the asset digest.
  final String? sha256;
  final String notes;
  final String? publishedAt;
  final String? releaseUrl;

  bool get hasApk => version.isNotEmpty && apkUrl.isNotEmpty;

  /// Human readable size such as `58.0 MB` (empty when unknown).
  String get sizeLabel {
    if (size <= 0) return '';
    final mb = size / (1024 * 1024);
    return '${mb.toStringAsFixed(1)} MB';
  }

  /// Safe file name for the downloaded APK.
  String get apkFileName {
    final safe = version.replaceAll(RegExp(r'[^0-9A-Za-z._-]'), '_');
    return 'MeeraFoodiRider-v$safe.apk';
  }

  factory MfAppRelease.fromJson(Map<String, dynamic> j) {
    final sizeNum = j['size'];
    final digest = (j['sha256'] ?? '').toString().trim().toLowerCase();
    return MfAppRelease(
      version: (j['version'] ?? '').toString().trim(),
      tag: (j['tag'] ?? '').toString().trim(),
      apkUrl: (j['apkUrl'] ?? '').toString().trim(),
      size: sizeNum is num ? sizeNum.round() : 0,
      sha256: RegExp(r'^[0-9a-f]{64}$').hasMatch(digest) ? digest : null,
      notes: (j['notes'] ?? '').toString(),
      publishedAt: j['publishedAt']?.toString(),
      releaseUrl: j['releaseUrl']?.toString(),
    );
  }
}

List<int> _versionParts(String raw) {
  var v = raw.trim();
  if (v.toLowerCase().startsWith('v')) v = v.substring(1);
  final plus = v.indexOf('+');
  if (plus >= 0) v = v.substring(0, plus);
  final dash = v.indexOf('-');
  if (dash >= 0) v = v.substring(0, dash);
  return v.split('.').map((p) {
    final m = RegExp(r'^\d+').stringMatch(p.trim());
    return m == null ? 0 : int.tryParse(m) ?? 0;
  }).toList(growable: false);
}

/// True when [latest] is a strictly newer dotted version than [current]
/// (`2.2.0` > `2.1.3`, `2.1.10` > `2.1.9`). Build suffixes (`+213`) are ignored.
bool mfIsNewerVersion(String latest, String current) {
  final a = _versionParts(latest);
  final b = _versionParts(current);
  if (a.isEmpty) return false;
  final n = a.length > b.length ? a.length : b.length;
  for (var i = 0; i < n; i++) {
    final x = i < a.length ? a[i] : 0;
    final y = i < b.length ? b[i] : 0;
    if (x != y) return x > y;
  }
  return false;
}
