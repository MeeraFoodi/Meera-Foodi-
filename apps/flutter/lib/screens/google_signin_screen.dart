import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';

/// In-app Google OAuth flow. The Worker redirects to `meerafoodi://oauth` with
/// a one-time ticket which is exchanged for the profile on the Worker.
class GoogleSignInScreen extends StatefulWidget {
  const GoogleSignInScreen({super.key});

  @override
  State<GoogleSignInScreen> createState() => _GoogleSignInScreenState();
}

class _GoogleSignInScreenState extends State<GoogleSignInScreen> {
  WebViewController? _controller;
  bool _loading = true;
  String? _error;
  bool _handled = false;
  bool _exchanging = false;

  @override
  void initState() {
    super.initState();
    final api = AppScope.read(context).api;
    final controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFFFFFFFF))
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (url) {
            if (!mounted) return;
            setState(() => _loading = true);
          },
          onPageFinished: (url) {
            if (!mounted) return;
            setState(() => _loading = false);
          },
          onWebResourceError: (error) {
            if (!mounted) return;
            if (error.isForMainFrame == true) {
              setState(() {
                _loading = false;
                _error = AppScope.read(context).t('networkError');
              });
            }
          },
          onNavigationRequest: (request) {
            final uri = Uri.tryParse(request.url);
            if (uri != null && uri.scheme == 'meerafoodi') {
              _handleRedirect(uri);
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
        ),
      )
      ..loadRequest(api.googleStartUri());
    _controller = controller;
  }

  Future<void> _handleRedirect(Uri uri) async {
    if (_handled) return;
    _handled = true;
    final state = AppScope.read(context);
    if (uri.queryParameters['error'] != null) {
      _handled = false;
      if (mounted) setState(() => _error = state.t('googleFailed'));
      return;
    }
    final ticket = uri.queryParameters['ticket'];
    if (ticket == null || ticket.isEmpty) {
      _handled = false;
      if (mounted) setState(() => _error = state.t('googleFailed'));
      return;
    }
    if (mounted) {
      setState(() {
        _exchanging = true;
        _error = null;
      });
    }
    try {
      final res = await state.api.exchangeGoogleTicket(ticket);
      final profileRaw = res['profile'];
      final profile = profileRaw is Map ? profileRaw.cast<String, dynamic>() : const <String, dynamic>{};
      final email = (profile['email'] ?? '').toString();
      final name = (profile['name'] ?? '').toString().trim();
      final session = MfSession(
        name: name.isNotEmpty ? name : (email.isNotEmpty ? email.split('@').first : 'Google user'),
        contact: email,
        provider: 'google',
        token: (res['token'] ?? '').toString(),
      );
      await state.setSession(session);
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on ApiException {
      _handled = false;
      if (!mounted) return;
      setState(() {
        _exchanging = false;
        _error = state.t('googleFailed');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final controller = _controller;
    return Scaffold(
      appBar: AppBar(
        title: Text(state.t('authTitle'), style: context.mfText.titleLarge?.copyWith(fontSize: 16)),
        actions: [
          IconButton(
            tooltip: state.t('close'),
            onPressed: () => Navigator.of(context).pop(false),
            icon: const Icon(Icons.close_rounded),
          ),
        ],
      ),
      body: Stack(
        children: [
          if (controller != null)
            WebViewWidget(controller: controller)
          else
            const SizedBox.shrink(),
          if (_loading || _exchanging)
            const Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: LinearProgressIndicator(minHeight: 3, color: MfColors.brand, backgroundColor: MfColors.brandSoft),
            ),
          if (_error != null)
            Positioned.fill(
              child: ColoredBox(
                color: context.mfBg.withValues(alpha: 0.96),
                child: MfEmptyState(
                  icon: Icons.g_mobiledata_rounded,
                  iconColor: MfColors.brand,
                  title: state.t('googleFailed'),
                  message: _error!,
                  actionLabel: state.t('retry'),
                  onAction: () {
                    setState(() {
                      _error = null;
                      _handled = false;
                      _loading = true;
                    });
                    controller?.loadRequest(state.api.googleStartUri());
                  },
                ),
              ),
            ),
        ],
      ),
    );
  }
}
