import 'dart:async';
import 'dart:io';

import 'package:crypto/crypto.dart' as crypto;
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:package_info_plus/package_info_plus.dart';
import 'package:path_provider/path_provider.dart';

/// Fallback/display version; keep in sync with pubspec `version:` and the
/// GitHub workflow `VERSION_NAME`.
const String kAppVersion = '2.0.1';

class _DigestSink implements Sink<crypto.Digest> {
  crypto.Digest? value;

  @override
  void add(crypto.Digest data) => value = data;

  @override
  void close() {}
}

class MfDownloadException implements Exception {
  MfDownloadException(this.code);

  final String code;

  @override
  String toString() => 'MfDownloadException($code)';
}

/// Android helpers for the in-app updater and the version string.
class MfUpdater {
  const MfUpdater._();

  static const MethodChannel _channel = MethodChannel('xyz.meerafoodi.merchant/installer');

  /// Installed app version (without build number); falls back to [kAppVersion]
  /// when platform channels are unavailable (widget tests).
  static Future<String> currentVersion() async {
    try {
      final info = await PackageInfo.fromPlatform();
      final v = info.version.trim();
      if (v.isNotEmpty) return v;
    } catch (_) {
      // Platform channel unavailable (tests) — use the compiled constant.
    }
    return kAppVersion;
  }

  /// Whether Android already allows this app to open the package installer
  /// (Android 8+ "Install unknown apps" access). Used to re-check after the
  /// merchant returns from system settings.
  static Future<bool> canInstall() async {
    try {
      final result = await _channel.invokeMethod<bool>('canInstall');
      return result ?? false;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  /// Opens the Android package installer for a downloaded APK. Returns
  /// `started`, `permission_required`, `missing_file`, `unsupported` or
  /// `error`.
  static Future<String> installApk(String path) async {
    try {
      final result = await _channel.invokeMethod<String>('installApk', {'path': path});
      return result ?? 'error';
    } on MissingPluginException {
      return 'unsupported';
    } on PlatformException {
      return 'error';
    } catch (_) {
      return 'error';
    }
  }

  /// Streaming SHA-256 of a file (lower-case hex).
  static Future<String> sha256OfFile(File file) async {
    final out = _DigestSink();
    final input = crypto.sha256.startChunkedConversion(out);
    await for (final chunk in file.openRead()) {
      input.add(chunk);
    }
    input.close();
    return out.value?.toString() ?? '';
  }
}

/// Cancellable APK download that streams to the app cache with progress and
/// optional SHA-256 verification.
class MfDownloadTask {
  MfDownloadTask({
    required this.url,
    required this.fileName,
    this.sha256,
    this.expectedSize = 0,
    this.onProgress,
  });

  final String url;
  final String fileName;
  final String? sha256;
  final int expectedSize;
  final void Function(int received, int total)? onProgress;

  http.Client? _client;
  bool _cancelled = false;
  bool _started = false;

  void cancel() {
    _cancelled = true;
    try {
      _client?.close();
    } catch (_) {
      // Already closed.
    }
  }

  bool get isCancelled => _cancelled;

  Future<File> run() async {
    if (_started) throw StateError('MfDownloadTask can only run once');
    _started = true;
    final dir = await getTemporaryDirectory();
    final target = File('${dir.path}/$fileName');
    final expectedHash = (sha256 ?? '').trim().toLowerCase();

    // A previous attempt may already have downloaded the exact APK (e.g. the
    // user came back after granting install permission) — reuse it.
    if (await target.exists()) {
      final len = await target.length();
      final sizeOk = expectedSize <= 0 || len == expectedSize;
      if (sizeOk) {
        if (expectedHash.isEmpty) return target;
        final existing = await MfUpdater.sha256OfFile(target);
        if (existing.toLowerCase() == expectedHash) return target;
      }
      await target.delete();
    }

    final client = http.Client();
    _client = client;
    final part = File('${target.path}.part');
    IOSink? sink;
    try {
      if (_cancelled) throw MfDownloadException('cancelled');
      final req = http.Request('GET', Uri.parse(url));
      req.headers['User-Agent'] = 'MeeraFoodiMerchant/$kAppVersion (Android)';
      final resp = await client.send(req).timeout(const Duration(seconds: 30));
      if (resp.statusCode < 200 || resp.statusCode >= 300) {
        throw MfDownloadException('http_${resp.statusCode}');
      }
      final total = resp.contentLength != null && resp.contentLength! > 0 ? resp.contentLength! : expectedSize;
      sink = part.openWrite();
      final out = _DigestSink();
      final hasher = crypto.sha256.startChunkedConversion(out);
      var received = 0;
      await for (final chunk in resp.stream) {
        if (_cancelled) throw MfDownloadException('cancelled');
        sink.add(chunk);
        hasher.add(chunk);
        received += chunk.length;
        if (total > 0) onProgress?.call(received, total);
      }
      await sink.flush();
      await sink.close();
      sink = null;
      hasher.close();
      if (_cancelled) throw MfDownloadException('cancelled');
      final actual = out.value?.toString().toLowerCase() ?? '';
      if (expectedHash.isNotEmpty && actual != expectedHash) {
        throw MfDownloadException('sha_mismatch');
      }
      if (await target.exists()) await target.delete();
      await part.rename(target.path);
      return target;
    } on MfDownloadException {
      await _cleanup(sink, part);
      rethrow;
    } catch (e) {
      await _cleanup(sink, part);
      if (_cancelled) throw MfDownloadException('cancelled');
      if (e is TimeoutException) throw MfDownloadException('timeout');
      throw MfDownloadException('network');
    } finally {
      try {
        client.close();
      } catch (_) {
        // Already closed.
      }
    }
  }

  Future<void> _cleanup(IOSink? sink, File part) async {
    try {
      await sink?.close();
    } catch (_) {
      // Ignore.
    }
    try {
      if (await part.exists()) await part.delete();
    } catch (_) {
      // Ignore.
    }
  }
}
