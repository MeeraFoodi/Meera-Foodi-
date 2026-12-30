import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/state.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'common.dart';

/// Opens the store availability + details sheet (open / pause / busy / close,
/// prep time, opening hours and customer notices). Used from the dashboard,
/// the store status card and Profile.
Future<void> showStoreSheet(BuildContext context) {
  return showMfSheet<void>(
    context: context,
    builder: (_) => const _StoreSheet(),
  );
}

class _StoreSheet extends StatefulWidget {
  const _StoreSheet();

  @override
  State<_StoreSheet> createState() => _StoreSheetState();
}

class _StoreSheetState extends State<_StoreSheet> {
  final TextEditingController _prep = TextEditingController();
  final TextEditingController _hours = TextEditingController();
  final TextEditingController _noteBn = TextEditingController();
  final TextEditingController _noteEn = TextEditingController();
  bool _filled = false;
  bool _busy = false;
  String? _acting;
  String? _error;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_filled) return;
    final store = WorkspaceScope.of(context).store;
    if (store == null) return;
    _filled = true;
    _prep.text = store.prepMinutes.toString();
    _hours.text = store.openHours;
    _noteBn.text = store.noteBn;
    _noteEn.text = store.note;
  }

  @override
  void dispose() {
    _prep.dispose();
    _hours.dispose();
    _noteBn.dispose();
    _noteEn.dispose();
    super.dispose();
  }

  Future<void> _act(String action, {int? minutes}) async {
    if (_busy) return;
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    setState(() {
      _busy = true;
      _acting = action;
      _error = null;
    });
    try {
      await ws.updateStore({
        'action': action,
        if (minutes != null) 'minutes': minutes,
      });
      if (!mounted) return;
      setState(() {
        _busy = false;
        _acting = null;
      });
      showMfToast(context, state.t('storeActionDone'), tone: MfToastTone.success);
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _acting = null;
      });
      if (e.isAuthError) {
        Navigator.of(context).maybePop();
        return;
      }
      showMfToast(context, merchantErrorText(state, e), tone: MfToastTone.error);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _acting = null;
      });
      showMfToast(context, state.t('unknownError'), tone: MfToastTone.error);
    }
  }

  Future<void> _save() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    FocusScope.of(context).unfocus();
    final prep = int.tryParse(_prep.text.trim());
    if (prep == null || prep < 5 || prep > 180) {
      setState(() => _error = state.t('storePrepInvalid'));
      return;
    }
    setState(() {
      _busy = true;
      _acting = 'update';
      _error = null;
    });
    try {
      await ws.updateStore({
        'action': 'update',
        'prepMinutes': prep,
        'openHours': _hours.text.trim(),
        'note': _noteEn.text.trim(),
        'noteBn': _noteBn.text.trim(),
      });
      if (!mounted) return;
      setState(() {
        _busy = false;
        _acting = null;
      });
      showMfToast(context, state.t('storeSettingsDone'), tone: MfToastTone.success);
      Navigator.of(context).maybePop();
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _acting = null;
      });
      if (e.isAuthError) {
        Navigator.of(context).maybePop();
        return;
      }
      setState(() => _error = merchantErrorText(state, e));
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _acting = null;
        _error = state.t('unknownError');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final ws = WorkspaceScope.of(context);
    final store = ws.store;
    final isBn = state.isBn;
    final dark = context.isDark;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 2, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MfSheetHeader(
            title: state.t('storeSheetTitle'),
            subtitle: state.t('storeSheetSub'),
            onClose: _busy ? null : () => Navigator.of(context).pop(),
          ),
          if (store == null)
            const MfLoadingBox(height: 160)
          else
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.only(top: 4, bottom: 4),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _statusCard(context, state, store),
                    const SizedBox(height: 12),
                    _actionsCard(context, state, store, isBn, dark),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        const Icon(Icons.tune_rounded, size: 17, color: MerchantColors.primary),
                        const SizedBox(width: 7),
                        Expanded(
                          child: Text(
                            state.t('storeSettings'),
                            style: context.mfText.titleSmall?.copyWith(fontSize: 14.5, fontWeight: FontWeight.w700),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    MfTextField(
                      controller: _prep,
                      label: state.t('storePrepLabel'),
                      hint: '20',
                      prefixIcon: Icons.timer_outlined,
                      keyboardType: TextInputType.number,
                      maxLength: 3,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      onChanged: (_) {
                        if (_error != null) setState(() => _error = null);
                      },
                    ),
                    const SizedBox(height: 10),
                    MfTextField(
                      controller: _hours,
                      label: state.t('storeOpenHoursLabel'),
                      hint: state.t('storeOpenHoursHint'),
                      prefixIcon: Icons.schedule_rounded,
                      maxLength: 80,
                      onChanged: (_) {
                        if (_error != null) setState(() => _error = null);
                      },
                    ),
                    const SizedBox(height: 10),
                    MfTextField(
                      controller: _noteBn,
                      label: state.t('storeNoteBnLabel'),
                      hint: state.t('storeNoteBnHint'),
                      prefixIcon: Icons.campaign_outlined,
                      maxLength: 120,
                      onChanged: (_) {
                        if (_error != null) setState(() => _error = null);
                      },
                    ),
                    const SizedBox(height: 10),
                    MfTextField(
                      controller: _noteEn,
                      label: state.t('storeNoteEnLabel'),
                      hint: state.t('storeNoteEnHint'),
                      prefixIcon: Icons.campaign_outlined,
                      maxLength: 120,
                      onChanged: (_) {
                        if (_error != null) setState(() => _error = null);
                      },
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 10),
                      MfErrorLine(message: _error!),
                    ],
                    const SizedBox(height: 14),
                    MfButton(
                      label: state.t('storeSettingsSave'),
                      icon: Icons.save_outlined,
                      loading: _acting == 'update',
                      onPressed: _busy ? null : _save,
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _statusCard(BuildContext context, MerchantState state, MfStoreState store) {
    final tone = storeStatusTone(store);
    final c = mfTone(Theme.of(context).brightness, tone);
    final isBn = state.isBn;
    final note = store.displayNote(isBn);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: c.bg,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: c.fg.withValues(alpha: 0.25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 10,
                height: 10,
                decoration: BoxDecoration(color: c.fg, shape: BoxShape.circle),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  storeStatusText(state, store),
                  style: context.mfText.titleMedium?.copyWith(fontSize: 16, fontWeight: FontWeight.w800, color: c.fg),
                ),
              ),
              Text(
                state.t('homeStorePrepValue', args: {'m': digitsFor(isBn, store.prepMinutes)}),
                style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft, fontWeight: FontWeight.w600),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            storeStatusHint(state, store),
            style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, height: 1.4),
          ),
          if (store.openHours.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              '${state.t('storeOpenHoursLabel')}: ${store.openHours}',
              style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft),
            ),
          ],
          if (note.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              '${state.t('storeCurrentNote')}: $note',
              style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft, height: 1.4),
            ),
          ],
        ],
      ),
    );
  }

  Widget _actionsCard(BuildContext context, MerchantState state, MfStoreState store, bool isBn, bool dark) {
    final open = store.status == 'open';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!open) ...[
          MfButton(
            label: state.t('storeOpenNow'),
            icon: Icons.power_settings_new_rounded,
            color: MfColors.success,
            loading: _acting == 'open',
            onPressed: _busy ? null : () => _act('open'),
          ),
          const SizedBox(height: 10),
        ],
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _SheetAction(
              icon: Icons.pause_circle_outline_rounded,
              label: state.t('storePause30'),
              busy: _acting == 'pause' && _busy,
              onTap: _busy || store.status == 'paused' ? null : () => _act('pause', minutes: 30),
            ),
            _SheetAction(
              icon: Icons.pause_circle_outline_rounded,
              label: state.t('storePause60'),
              onTap: _busy || store.status == 'paused' ? null : () => _act('pause', minutes: 60),
            ),
            _SheetAction(
              icon: Icons.nights_stay_outlined,
              label: state.t('storeUntilTomorrow'),
              onTap: _busy ? null : () => _act('tomorrow'),
            ),
            _SheetAction(
              icon: Icons.local_fire_department_outlined,
              label: state.t('storeBusy15'),
              color: MerchantColors.secondary,
              onTap: _busy || store.status == 'busy' ? null : () => _act('busy', minutes: 15),
            ),
            _SheetAction(
              icon: Icons.local_fire_department_outlined,
              label: state.t('storeBusy30'),
              color: MerchantColors.secondary,
              onTap: _busy || store.status == 'busy' ? null : () => _act('busy', minutes: 30),
            ),
            _SheetAction(
              icon: Icons.cancel_outlined,
              label: state.t('storeCloseNow'),
              color: MfColors.red,
              onTap: _busy || store.status == 'closed' ? null : () => _act('closed'),
            ),
          ],
        ),
      ],
    );
  }
}

class _SheetAction extends StatelessWidget {
  const _SheetAction({
    required this.icon,
    required this.label,
    this.onTap,
    this.color = MerchantColors.primary,
    this.busy = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final Color color;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final enabled = onTap != null && !busy;
    final fg = enabled ? color : context.mfMuted;
    return Material(
      color: enabled ? color.withValues(alpha: dark ? 0.18 : 0.08) : context.mfSurface2,
      shape: StadiumBorder(side: BorderSide(color: enabled ? color.withValues(alpha: 0.30) : context.mfLine, width: 1.1)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: enabled ? onTap : null,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 42),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (busy)
                  SizedBox(
                    width: 15,
                    height: 15,
                    child: CircularProgressIndicator(strokeWidth: 2, valueColor: AlwaysStoppedAnimation(fg)),
                  )
                else
                  Icon(icon, size: 16, color: fg),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: TextStyle(
                    fontFamily: MfTheme.fontBody,
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: fg,
                    height: 1.2,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
