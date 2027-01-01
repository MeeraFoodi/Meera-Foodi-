import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

import '../app.dart';

/// Opens a Meera Foodi website page inside the app (Merchant portal, Rider
/// portal, privacy policy, terms). Falls back to the external browser.
///
/// On Android the WebView's `<input type="file">` chooser is wired to
/// [ImagePicker]: tapping a document/photo field in the Rider or Merchant
/// portal opens a sheet to take a photo with the camera or pick one from
/// files / gallery, and the picked file is handed back to the web page.
class WebPortalScreen extends StatefulWidget {
  const WebPortalScreen({super.key, required this.title, required this.url});

  final String title;
  final String url;

  @override
  State<WebPortalScreen> createState() => _WebPortalScreenState();
}

class _WebPortalScreenState extends State<WebPortalScreen> {
  final ImagePicker _picker = ImagePicker();
  WebViewController? _controller;
  bool _loading = true;
  bool _failed = false;
  bool _backBusy = false;

  /// System/AppBar back first walks the WebView's own page history (including
  /// Next.js client-side navigations); only when there is no earlier web page
  /// does it leave the in-app browser screen.
  Future<void> _handleBack() async {
    if (_backBusy) return;
    _backBusy = true;
    try {
      final controller = _controller;
      if (controller != null && await controller.canGoBack()) {
        await controller.goBack();
        return;
      }
      if (mounted) Navigator.of(context).pop();
    } catch (_) {
      if (mounted) Navigator.of(context).pop();
    } finally {
      _backBusy = false;
    }
  }

  @override
  void initState() {
    super.initState();
    final controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFFFFFFFF))
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (_) {
            if (!mounted) return;
            setState(() {
              _loading = true;
              _failed = false;
            });
          },
          onPageFinished: (_) {
            if (!mounted) return;
            setState(() => _loading = false);
          },
          onNavigationRequest: (request) {
            final uri = Uri.tryParse(request.url);
            if (uri == null) return NavigationDecision.navigate;
            final path = uri.path.toLowerCase();
            // APK downloads (e.g. the Rider app inside the Rider portal) must
            // leave the WebView so Android's DownloadManager / browser can
            // save and install the file instead of rendering a blank page.
            if (path.endsWith('.apk')) {
              _openUrlExternal(request.url, openFailedKey: 'openFailed');
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
          onWebResourceError: (error) {
            if (!mounted) return;
            if (error.isForMainFrame ?? true) {
              setState(() {
                _loading = false;
                _failed = true;
              });
            }
          },
        ),
      )
      ..loadRequest(Uri.parse(widget.url));
    final platform = controller.platform;
    if (platform is AndroidWebViewController) {
      platform.setOnShowFileSelector(_onShowFileSelector);
    }
    _controller = controller;
  }

  /// Android WebView file chooser callback for `<input type="file" accept="image/*">`.
  Future<List<String>> _onShowFileSelector(FileSelectorParams params) async {
    if (!mounted || params.mode == FileSelectorMode.save) {
      return const <String>[];
    }
    final state = AppScope.read(context);
    ImageSource? source;
    if (params.isCaptureEnabled) {
      source = ImageSource.camera;
    } else {
      source = await showMfSheet<ImageSource>(
        context: context,
        builder: (sheetCtx) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MfSheetHeader(
                title: state.t('uploadPhotoTitle'),
                onClose: () => Navigator.of(sheetCtx).pop(),
              ),
              const SizedBox(height: 8),
              _SourceTile(
                icon: Icons.photo_camera_rounded,
                label: state.t('uploadFromCamera'),
                onTap: () => Navigator.of(sheetCtx).pop(ImageSource.camera),
              ),
              const SizedBox(height: 8),
              _SourceTile(
                icon: Icons.photo_library_rounded,
                label: state.t('uploadFromFiles'),
                onTap: () => Navigator.of(sheetCtx).pop(ImageSource.gallery),
              ),
            ],
          ),
        ),
      );
    }
    if (source == null || !mounted) return const <String>[];
    try {
      // The portal compresses images to <= 450 KB before upload; asking
      // ImagePicker for a moderate size + quality keeps uploads fast and also
      // reduces memory use on low-end phones.
      // The Android WebView plugin passes these strings straight to
      // `Uri.parse` in the Java callback, so they must be `file://` URIs
      // (a bare path has no scheme and the page receives nothing).
      String webUri(String path) => Uri.file(path).toString();
      if (params.mode == FileSelectorMode.openMultiple) {
        final files = await _picker.pickMultiImage(
          maxWidth: 1600,
          maxHeight: 1600,
          imageQuality: 82,
        );
        return files
            .map((f) => f.path)
            .where((p) => p.isNotEmpty)
            .map(webUri)
            .toList(growable: false);
      }
      final file = await _picker.pickImage(
        source: source,
        maxWidth: 1600,
        maxHeight: 1600,
        imageQuality: 82,
      );
      if (file == null || file.path.isEmpty) return const <String>[];
      return <String>[webUri(file.path)];
    } on PlatformException {
      if (mounted) {
        showMfToast(
          context,
          state.t('uploadFailed'),
          tone: MfToastTone.error,
        );
      }
      return const <String>[];
    } catch (_) {
      if (mounted) {
        showMfToast(
          context,
          state.t('uploadFailed'),
          tone: MfToastTone.error,
        );
      }
      return const <String>[];
    }
  }

  void _reload() {
    setState(() {
      _failed = false;
      _loading = true;
    });
    _controller?.loadRequest(Uri.parse(widget.url));
  }

  Future<void> _openUrlExternal(
    String url, {
    required String openFailedKey,
  }) async {
    var ok = false;
    try {
      ok = await launchUrl(
        Uri.parse(url),
        mode: LaunchMode.externalApplication,
      );
    } catch (_) {
      ok = false;
    }
    if (!ok && mounted) {
      showMfToast(
        context,
        AppScope.read(context).t(openFailedKey),
        tone: MfToastTone.error,
      );
    }
  }

  Future<void> _openExternal() =>
      _openUrlExternal(widget.url, openFailedKey: 'openFailed');

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final controller = _controller;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        _handleBack();
      },
      child: Scaffold(
        appBar: AppBar(
          leading: IconButton(
            tooltip: state.t('back'),
            onPressed: _handleBack,
            icon: const Icon(Icons.arrow_back_rounded),
          ),
          title: Text(
            widget.title,
            style: context.mfText.titleLarge?.copyWith(fontSize: 17),
          ),
          actions: [
            IconButton(
              tooltip: state.t('retry'),
              onPressed: _reload,
              icon: const Icon(Icons.refresh_rounded),
            ),
            IconButton(
              tooltip: state.t('openInBrowser'),
              onPressed: _openExternal,
              icon: const Icon(Icons.open_in_browser_rounded),
            ),
          ],
        ),
        body: Stack(
          children: [
            if (controller != null)
              WebViewWidget(controller: controller)
            else
              const SizedBox.shrink(),
            if (_loading && !_failed)
              const Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: LinearProgressIndicator(
                  minHeight: 3,
                  color: MfColors.brand,
                  backgroundColor: MfColors.brandSoft,
                ),
              ),
            if (_failed)
              Positioned.fill(
                child: ColoredBox(
                  color: context.mfBg,
                  child: Column(
                    children: [
                      Expanded(
                        child: MfEmptyState(
                          icon: Icons.wifi_off_rounded,
                          title: state.t('loadFailedTitle'),
                          message: state.t('partnerLoadError'),
                          actionLabel: state.t('retry'),
                          onAction: _reload,
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                        child: MfButton(
                          label: state.t('openInBrowser'),
                          icon: Icons.open_in_browser_rounded,
                          variant: MfButtonVariant.outline,
                          onPressed: _openExternal,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _SourceTile extends StatelessWidget {
  const _SourceTile({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: context.mfSurface2,
      borderRadius: BorderRadius.circular(MfRadii.m),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          child: Row(
            children: [
              Icon(icon, color: MfColors.brand, size: 22),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  label,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.titleSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Icon(
                Icons.chevron_right_rounded,
                color: context.mfMuted,
                size: 22,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
