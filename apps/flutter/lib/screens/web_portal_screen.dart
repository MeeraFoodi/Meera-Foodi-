import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../app.dart';

/// Opens a Meera Foodi website page inside the app (Merchant portal, Rider
/// portal, privacy policy, terms). Falls back to the external browser.
class WebPortalScreen extends StatefulWidget {
  const WebPortalScreen({super.key, required this.title, required this.url});

  final String title;
  final String url;

  @override
  State<WebPortalScreen> createState() => _WebPortalScreenState();
}

class _WebPortalScreenState extends State<WebPortalScreen> {
  WebViewController? _controller;
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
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
  }

  void _reload() {
    setState(() {
      _failed = false;
      _loading = true;
    });
    _controller?.loadRequest(Uri.parse(widget.url));
  }

  Future<void> _openExternal() async {
    final ok = await launchUrl(Uri.parse(widget.url), mode: LaunchMode.externalApplication);
    if (!ok && mounted) {
      showMfToast(context, AppScope.read(context).t('openFailed'), tone: MfToastTone.error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final controller = _controller;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title, style: context.mfText.titleLarge?.copyWith(fontSize: 17)),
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
              child: LinearProgressIndicator(minHeight: 3, color: MfColors.brand, backgroundColor: MfColors.brandSoft),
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
    );
  }
}
