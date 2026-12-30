import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:image_picker/image_picker.dart';

import 'api.dart';

/// Photo handling for merchant documents and product images.
///
/// The Worker stores uploaded photos in KV through `POST /v1/partner/media`
/// as a base64 data URL (JPEG/PNG/WebP) with a hard 450 KB decoded limit and
/// 900 KB JSON body limit. Photos are therefore resized/compressed on the
/// phone before upload, mirroring the website partner portal.
class MerchantPhotoException implements Exception {
  MerchantPhotoException(this.code);

  final String code;

  @override
  String toString() => 'MerchantPhotoException($code)';
}

const int kMaxUploadBytes = 450 * 1024;
const int _targetBytes = 430 * 1024;
const int _maxPickedBytes = 15 * 1024 * 1024;

/// Compresses picked image bytes into a JPEG under the 450 KB upload limit.
/// Tries progressively lower quality, then smaller dimensions.
Future<Uint8List> compressPhotoBytes(Uint8List raw) async {
  if (raw.isEmpty) throw MerchantPhotoException('invalid_image');
  if (raw.length > _maxPickedBytes) throw MerchantPhotoException('image_too_large');

  Future<Uint8List?> attempt({int? minWidth, int? minHeight, required int quality}) async {
    try {
      final out = await FlutterImageCompress.compressWithList(
        raw,
        minWidth: minWidth ?? 1280,
        minHeight: minHeight ?? 1280,
        quality: quality,
        format: CompressFormat.jpeg,
        keepExif: false,
      );
      return out.isEmpty ? null : Uint8List.fromList(out);
    } catch (_) {
      return null;
    }
  }

  // An already small JPEG/PNG (e.g. from the gallery) passes straight through
  // the first compression step at high quality.
  Uint8List? best;
  final passes = <({int minWidth, int minHeight, int quality})>[
    (minWidth: 1280, minHeight: 1280, quality: 82),
    (minWidth: 1280, minHeight: 1280, quality: 72),
    (minWidth: 1280, minHeight: 1280, quality: 62),
    (minWidth: 1280, minHeight: 1280, quality: 52),
    (minWidth: 1024, minHeight: 1024, quality: 58),
    (minWidth: 1024, minHeight: 1024, quality: 48),
    (minWidth: 800, minHeight: 800, quality: 52),
    (minWidth: 800, minHeight: 800, quality: 42),
    (minWidth: 640, minHeight: 640, quality: 42),
    (minWidth: 480, minHeight: 480, quality: 40),
  ];
  for (var i = 0; i < passes.length; i++) {
    final p = passes[i];
    // Each pass compresses the previous result so quality/size keep dropping.
    final source = best ?? raw;
    Uint8List? out;
    if (i == 0) {
      out = await attempt(minWidth: p.minWidth, minHeight: p.minHeight, quality: p.quality);
    } else {
      try {
        out = await FlutterImageCompress.compressWithList(
          source,
          minWidth: p.minWidth,
          minHeight: p.minHeight,
          quality: p.quality,
          format: CompressFormat.jpeg,
          keepExif: false,
        );
        out = out.isEmpty ? null : Uint8List.fromList(out);
      } catch (_) {
        out = null;
      }
    }
    if (out == null) continue;
    best = out;
    if (out.length <= _targetBytes) return out;
  }
  if (best != null && best.length <= kMaxUploadBytes) return best;
  // Last resort: if the plugin could not decode/compress the file, accept an
  // already-small original (e.g. a tiny PNG on a test host), otherwise fail.
  if (best == null && raw.length <= kMaxUploadBytes) return raw;
  throw MerchantPhotoException(best == null ? 'invalid_image' : 'image_too_large');
}

/// Data URL for an upload payload (`data:image/jpeg;base64,…`).
String photoDataUrl(Uint8List bytes) => 'data:image/jpeg;base64,${base64Encode(bytes)}';

/// Picks an image with the given [source] and uploads it to the Worker media
/// store, returning the media id used by application/product records plus the
/// compressed bytes for an instant local preview.
Future<({String id, Uint8List bytes})> pickAndUploadPhoto({
  required ImageSource source,
  required MerchantApi api,
}) async {
  final XFile? picked;
  try {
    picked = await ImagePicker().pickImage(
      source: source,
      maxWidth: 1600,
      maxHeight: 1600,
      imageQuality: 88,
    );
  } catch (_) {
    throw MerchantPhotoException('invalid_image');
  }
  if (picked == null) throw MerchantPhotoException('cancelled');
  final raw = await picked.readAsBytes();
  final compressed = await compressPhotoBytes(raw);
  if (compressed.length > kMaxUploadBytes) throw MerchantPhotoException('image_too_large');
  try {
    final id = await api.uploadMedia(photoDataUrl(compressed));
    return (id: id, bytes: compressed);
  } on MerchantApiException catch (e) {
    throw MerchantPhotoException(e.code);
  }
}
