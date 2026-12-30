import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_release.dart';
import '../core/state.dart';
import '../core/updater.dart';
import '../core/theme.dart';

/// In-app update flow. With [manual] true it first checks the Worker for the
/// latest release (Profile → App update); otherwise it shows [initialRelease]
/// immediately (auto-prompt on app launch, or tapping the update banner).
Future<void> showAppUpdateSheet(
  BuildContext context, {
  MfAppRelease? initialRelease,
  bool manual = false,
}) {
  return showMfSheet<void>(
    context: context,
    builder: (_) => _UpdateSheet(initialRelease: initialRelease, manual: manual),
  );
}

enum _Stage { checking, upToDate, checkFailed, available, downloading, ready, downloadFailed, installFailed }

class _UpdateSheet extends StatefulWidget {
  const _UpdateSheet({this.initialRelease, required this.manual});

  final MfAppRelease? initialRelease;
  final bool manual;

  @override
  State<_UpdateSheet> createState() => _UpdateSheetState();
}

class _UpdateSheetState extends State<_UpdateSheet> with WidgetsBindingObserver {
  late _Stage _stage;
  MfAppRelease? _release;
  MfDownloadTask? _task;
  String? _filePath;
  String? _notice;
  String? _error;
  double _progress = 0;
  int _pct = 0;
  bool _installing = false;
  bool _awaitingInstallPermission = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _release = widget.initialRelease;
    if (widget.manual) {
      _stage = _Stage.checking;
      WidgetsBinding.instance.addPostFrameCallback((_) => _check());
    } else {
      _stage = _Stage.available;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _task?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _awaitingInstallPermission) {
      unawaited(_resumeAfterInstallPermission());
    }
  }

  /// Returning from Android's "Install unknown apps" settings: if access was
  /// granted, open the system installer again automatically.
  Future<void> _resumeAfterInstallPermission() async {
    if (!mounted || !_awaitingInstallPermission) return;
    final ok = await MfUpdater.canInstall();
    if (!ok || !mounted) return;
    _awaitingInstallPermission = false;
    await _install();
  }

  Future<void> _check() async {
    if (!mounted) return;
    final state = AppScope.read(context);
    if (_stage != _Stage.checking) {
      setState(() {
        _stage = _Stage.checking;
        _error = null;
      });
    }
    try {
      await state.refreshUpdate();
      if (!mounted) return;
      final available = state.availableUpdate;
      if (available != null) {
        setState(() {
          _release = available;
          _stage = _Stage.available;
        });
      } else {
        setState(() => _stage = _Stage.upToDate);
      }
    } on MerchantApiException {
      if (!mounted) return;
      setState(() {
        _stage = _Stage.checkFailed;
        _error = state.t('updateCheckFailed');
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _stage = _Stage.checkFailed;
        _error = state.t('updateCheckFailed');
      });
    }
  }

  Future<void> _download() async {
    final release = _release;
    if (release == null || _task != null) return;
    setState(() {
      _stage = _Stage.downloading;
      _progress = 0;
      _pct = 0;
      _notice = null;
      _error = null;
    });
    final task = MfDownloadTask(
      url: release.apkUrl,
      fileName: release.apkFileName,
      sha256: release.sha256,
      expectedSize: release.size,
      onProgress: (received, total) {
        if (!mounted) return;
        final frac = total > 0 ? (received / total).clamp(0.0, 1.0) : 0.0;
        final pct = (frac * 100).floor();
        if (pct != _pct) {
          setState(() {
            _pct = pct;
            _progress = frac;
          });
        }
      },
    );
    _task = task;
    try {
      final file = await task.run();
      if (!mounted) return;
      _task = null;
      setState(() {
        _filePath = file.path;
        _progress = 1;
        _pct = 100;
        _stage = _Stage.ready;
        _notice = null;
      });
    } on MfDownloadException catch (e) {
      _task = null;
      if (!mounted || e.code == 'cancelled') return;
      setState(() {
        _stage = _Stage.downloadFailed;
        _error = AppScope.read(context).t('updateDownloadFailed');
      });
    } catch (_) {
      _task = null;
      if (!mounted) return;
      setState(() {
        _stage = _Stage.downloadFailed;
        _error = AppScope.read(context).t('updateDownloadFailed');
      });
    }
  }

  Future<void> _install() async {
    if (_installing) return;
    final state = AppScope.read(context);
    final path = _filePath;
    if (path == null || !await File(path).exists()) {
      if (!mounted) return;
      setState(() {
        _filePath = null;
        _stage = _Stage.downloadFailed;
        _error = state.t('updateApkMissing');
      });
      return;
    }
    setState(() {
      _installing = true;
      _notice = null;
    });
    final result = await MfUpdater.installApk(path);
    if (!mounted) return;
    setState(() {
      _installing = false;
      _awaitingInstallPermission = result == 'permission_required';
      if (result == 'started') {
        _notice = state.t('updateInstallHint');
      } else if (result == 'permission_required') {
        _notice = state.t('updateInstallPermission');
      } else if (result == 'missing_file') {
        _filePath = null;
        _stage = _Stage.downloadFailed;
        _error = state.t('updateApkMissing');
      } else {
        _stage = _Stage.installFailed;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final release = _release;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 2, 16, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MfSheetHeader(
            title: state.t('appUpdate'),
            onClose: () {
              _task?.cancel();
              Navigator.of(context).pop();
            },
          ),
          const SizedBox(height: 2),
          switch (_stage) {
            _Stage.checking => _checkingView(context, state),
            _Stage.upToDate => _upToDateView(context, state),
            _Stage.checkFailed => _messageView(
                context,
                state,
                icon: Icons.wifi_off_rounded,
                color: MfColors.danger,
                title: state.t('updateCheckFailed'),
                message: _error ?? state.t('updateCheckFailed'),
                primaryLabel: state.t('retry'),
                onPrimary: _check,
              ),
            _Stage.available => _availableView(context, state, release!),
            _Stage.downloading => _downloadingView(context, state, release),
            _Stage.ready => _readyView(context, state, release),
            _Stage.downloadFailed => _messageView(
                context,
                state,
                icon: Icons.error_outline_rounded,
                color: MfColors.danger,
                title: state.t('updateDownloadFailed'),
                message: _error ?? state.t('updateDownloadFailed'),
                primaryLabel: state.t('updateNow'),
                onPrimary: _download,
              ),
            _Stage.installFailed => _messageView(
                context,
                state,
                icon: Icons.error_outline_rounded,
                color: MfColors.danger,
                title: state.t('updateInstallTitle'),
                message: state.t('updateInstallFailed'),
                primaryLabel: state.t('updateInstall'),
                onPrimary: _install,
              ),
          },
        ],
      ),
    );
  }

  Widget _checkingView(BuildContext context, MerchantState state) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 26),
      child: Column(
        children: [
          const SizedBox(
            width: 28,
            height: 28,
            child: CircularProgressIndicator(strokeWidth: 2.6, color: MerchantColors.primary),
          ),
          const SizedBox(height: 14),
          Text(
            state.t('updateChecking'),
            style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft),
          ),
        ],
      ),
    );
  }

  Widget _upToDateView(BuildContext context, MerchantState state) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 8),
        MfEmptyState(
          icon: Icons.verified_rounded,
          iconColor: MfColors.success,
          title: state.t('updateUpToDateTitle'),
          message: '${state.t('updateUpToDate')}\n${state.t('currentVersion')}: ${state.currentVersion}',
          compact: true,
        ),
        const SizedBox(height: 12),
        MfButton(
          label: state.t('close'),
          variant: MfButtonVariant.outline,
          onPressed: () => Navigator.of(context).pop(),
        ),
      ],
    );
  }

  Widget _availableView(BuildContext context, MerchantState state, MfAppRelease release) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 4),
        _HeroIcon(icon: Icons.system_update_rounded),
        const SizedBox(height: 12),
        Text(
          state.t('updateAvailableTitle'),
          textAlign: TextAlign.center,
          style: context.mfText.titleLarge?.copyWith(fontSize: 19, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        Text(
          (state.t('updateAvailableMsg')).replaceAll('{v}', release.version),
          textAlign: TextAlign.center,
          style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.45),
        ),
        const SizedBox(height: 14),
        _InfoCard(
          rows: [
            (state.t('currentVersion'), state.currentVersion),
            (state.t('newVersion'), release.version),
            if (release.sizeLabel.isNotEmpty) (state.t('updateSize'), release.sizeLabel),
          ],
        ),
        const SizedBox(height: 16),
        MfButton(
          label: state.t('updateNow'),
          icon: Icons.download_rounded,
          onPressed: _download,
        ),
        const SizedBox(height: 6),
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(state.t('updateLater')),
        ),
      ],
    );
  }

  Widget _downloadingView(BuildContext context, MerchantState state, MfAppRelease? release) {
    final mbDone = release != null && release.size > 0 ? (release.size * _progress / (1024 * 1024)).toStringAsFixed(1) : '';
    final mbTotal = release?.sizeLabel ?? '';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _HeroIcon(icon: Icons.downloading_rounded),
          const SizedBox(height: 14),
          Text(
            (state.t('updateDownloading')).replaceAll('{p}', '$_pct'),
            textAlign: TextAlign.center,
            style: context.mfText.titleMedium?.copyWith(fontSize: 16, fontWeight: FontWeight.w700),
          ),
          if (release != null && release.version.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              'v${release.version}',
              textAlign: TextAlign.center,
              style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
            ),
          ],
          const SizedBox(height: 16),
          ClipRRect(
            borderRadius: BorderRadius.circular(MfRadii.pill),
            child: LinearProgressIndicator(
              value: _progress <= 0 ? null : _progress,
              minHeight: 10,
              color: MerchantColors.primary,
              backgroundColor: context.mfLine,
            ),
          ),
          if (mbDone.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              '$mbDone / $mbTotal',
              textAlign: TextAlign.center,
              style: context.mfText.bodySmall?.copyWith(color: context.mfMuted, fontSize: 12),
            ),
          ],
          const SizedBox(height: 14),
          Text(
            state.t('updateInstallHint'),
            textAlign: TextAlign.center,
            style: context.mfText.bodySmall?.copyWith(color: context.mfMuted, height: 1.4),
          ),
        ],
      ),
    );
  }

  Widget _readyView(BuildContext context, MerchantState state, MfAppRelease? release) {
    final notice = _notice;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 4),
        _HeroIcon(icon: Icons.install_mobile_rounded, color: MfColors.success),
        const SizedBox(height: 12),
        Text(
          state.t('updateInstallTitle'),
          textAlign: TextAlign.center,
          style: context.mfText.titleLarge?.copyWith(fontSize: 19, fontWeight: FontWeight.w700),
        ),
        if (release != null) ...[
          const SizedBox(height: 4),
          Text(
            'v${release.version}${release.sizeLabel.isEmpty ? '' : ' · ${release.sizeLabel}'}',
            textAlign: TextAlign.center,
            style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
          ),
        ],
        const SizedBox(height: 12),
        if (notice != null)
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: MerchantColors.primary.withValues(alpha: context.isDark ? 0.20 : 0.08),
              borderRadius: BorderRadius.circular(MfRadii.m),
            ),
            child: Text(
              notice,
              style: context.mfText.bodySmall?.copyWith(color: context.mfInkSoft, height: 1.45),
            ),
          )
        else
          Text(
            state.t('updateInstallHint'),
            textAlign: TextAlign.center,
            style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.45),
          ),
        const SizedBox(height: 16),
        MfButton(
          label: state.t('updateInstall'),
          icon: Icons.install_mobile_rounded,
          color: MfColors.success,
          loading: _installing,
          onPressed: _installing ? null : _install,
        ),
        const SizedBox(height: 6),
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(state.t('close')),
        ),
      ],
    );
  }

  Widget _messageView(
    BuildContext context,
    MerchantState state, {
    required IconData icon,
    required Color color,
    required String title,
    required String message,
    required String primaryLabel,
    required VoidCallback onPrimary,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: 4),
        _HeroIcon(icon: icon, color: color),
        const SizedBox(height: 12),
        Text(
          title,
          textAlign: TextAlign.center,
          style: context.mfText.titleMedium?.copyWith(fontSize: 17, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        Text(
          message,
          textAlign: TextAlign.center,
          style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.45),
        ),
        const SizedBox(height: 16),
        MfButton(label: primaryLabel, icon: Icons.refresh_rounded, onPressed: onPrimary),
        const SizedBox(height: 6),
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(state.t('close')),
        ),
      ],
    );
  }
}

class _HeroIcon extends StatelessWidget {
  const _HeroIcon({required this.icon, this.color = MerchantColors.primary});

  final IconData icon;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Container(
        width: 66,
        height: 66,
        decoration: BoxDecoration(
          color: color.withValues(alpha: context.isDark ? 0.24 : 0.11),
          shape: BoxShape.circle,
        ),
        child: Icon(icon, color: color, size: 34),
      ),
    );
  }
}

class _InfoCard extends StatelessWidget {
  const _InfoCard({required this.rows});

  final List<(String, String)> rows;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: context.mfSurface2,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine),
      ),
      child: Column(
        children: [
          for (var i = 0; i < rows.length; i++) ...[
            if (i > 0) Divider(height: 14, color: context.mfLine),
            Row(
              children: [
                Expanded(
                  child: Text(
                    rows[i].$1,
                    style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
                  ),
                ),
                Text(
                  rows[i].$2,
                  style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
