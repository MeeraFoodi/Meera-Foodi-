import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/strings.dart';
import '../core/theme.dart';
import '../core/ui.dart';

/// Rider profile editor. Changes are submitted as a request and stay pending
/// until an admin approves them in the private console.
class ProfileEditScreen extends StatefulWidget {
  const ProfileEditScreen({super.key});

  @override
  State<ProfileEditScreen> createState() => _ProfileEditScreenState();
}

class _ProfileEditScreenState extends State<ProfileEditScreen> {
  static const _vehicleTypes = ['bike', 'cng', 'car', 'bicycle'];

  final _name = TextEditingController();
  final _email = TextEditingController();
  final _model = TextEditingController();
  final _reg = TextEditingController();
  final _licence = TextEditingController();
  String _vehicleType = '';
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final p = AppScope.read(context).profile;
    if (p != null) {
      _name.text = p.fullName;
      _email.text = p.email;
      _vehicleType = p.vehicleType;
      _model.text = p.vehicleModel;
      _reg.text = p.vehicleReg;
      _licence.text = p.licenceNumber;
    }
  }

  @override
  void dispose() {
    for (final c in [_name, _email, _model, _reg, _licence]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final p = state.profile;
    if (p == null) return;
    final name = _name.text.trim();
    final email = _email.text.trim().toLowerCase();
    final model = _model.text.trim();
    final reg = _reg.text.trim().toUpperCase();
    final licence = _licence.text.trim().toUpperCase();
    if (name.length < 2) {
      setState(() => _error = state.t('profileEditNameRequired'));
      return;
    }
    if (email.isNotEmpty && !RegExp(r'^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$').hasMatch(email)) {
      setState(() => _error = state.t('profileEditEmailInvalid'));
      return;
    }
    if (!_vehicleTypes.contains(_vehicleType)) {
      setState(() => _error = state.t('profileEditInvalid'));
      return;
    }
    if (model.length < 2) {
      setState(() => _error = state.t('profileEditNameRequired'));
      return;
    }
    if (reg.length < 4) {
      setState(() => _error = state.t('profileEditRegShort'));
      return;
    }
    if (licence.length < 5) {
      setState(() => _error = state.t('profileEditLicenceShort'));
      return;
    }
    final changes = <String, String>{};
    if (name != p.fullName) changes['fullName'] = name;
    if (email != p.email.toLowerCase()) changes['email'] = email;
    if (_vehicleType != p.vehicleType) changes['vehicleType'] = _vehicleType;
    if (model != p.vehicleModel) changes['vehicleModel'] = model;
    if (reg != p.vehicleReg.toUpperCase()) changes['vehicleReg'] = reg;
    if (licence != p.licenceNumber.toUpperCase()) changes['licenceNumber'] = licence;
    if (changes.isEmpty) {
      setState(() => _error = state.t('profileEditNoChanges'));
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await state.submitProfileChanges(changes);
      if (!mounted) return;
      showMfToast(context, state.t('profileEditSent'));
      Navigator.of(context).pop();
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = switch (e.code) {
          'invalid_profile' || 'no_changes' => state.t('profileEditInvalid'),
          _ => riderErrorText(state, e),
        };
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = state.t('serverError');
      });
    }
  }

  String _fieldLabel(MfStrings strings, String key) {
    return switch (key) {
      'fullName' => strings('fieldFullName'),
      'email' => strings('fieldEmail'),
      'vehicleType' => strings('fieldVehicleType'),
      'vehicleModel' => strings('fieldVehicleModel'),
      'vehicleReg' => strings('fieldVehicleReg'),
      'licenceNumber' => strings('fieldLicenceNumber'),
      _ => key,
    };
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final p = state.profile;
    if (p == null) return const Scaffold(body: SizedBox.shrink());
    final req = p.profileRequest;
    final strings = state.strings;

    return Scaffold(
      appBar: AppBar(
        title: Text(state.t('profileEditTitle'), style: context.mfText.titleLarge?.copyWith(fontSize: 17)),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
        children: [
          if (req != null) ...[
            _RequestCard(
              request: req,
              labelFor: (k) => _fieldLabel(strings, k),
              valueFor: (k, v) => k == 'vehicleType' ? serviceLabel(state, v) : v,
            ),
            const SizedBox(height: 14),
          ],
          Text(state.t('profileEditApprovedDetails'), style: context.mfText.titleSmall?.copyWith(fontSize: 15, fontWeight: FontWeight.w800)),
          const SizedBox(height: 9),
          Container(
            padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
            decoration: BoxDecoration(
              color: context.mfSurface,
              borderRadius: BorderRadius.circular(MfRadii.l),
              border: Border.all(color: context.mfLine, width: 1.1),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                MfTextField(
                  controller: _name,
                  label: '${state.t('profileEditName')} *',
                  prefixIcon: Icons.person_outline_rounded,
                  maxLength: 60,
                  enabled: !_busy,
                  textCapitalization: TextCapitalization.words,
                  onChanged: (_) {
                    if (_error != null) setState(() => _error = null);
                  },
                ),
                const SizedBox(height: 10),
                MfTextField(
                  controller: _email,
                  label: state.t('profileEditEmail'),
                  prefixIcon: Icons.mail_outline_rounded,
                  keyboardType: TextInputType.emailAddress,
                  maxLength: 254,
                  enabled: !_busy,
                  onChanged: (_) {
                    if (_error != null) setState(() => _error = null);
                  },
                ),
                const SizedBox(height: 12),
                Text(
                  state.t('profileEditVehicleType'),
                  style: context.mfText.labelLarge?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final v in _vehicleTypes)
                      MfChip(
                        label: serviceLabel(state, v),
                        selected: _vehicleType == v,
                        accent: RiderColors.primary,
                        onTap: () {
                          if (!_busy) setState(() => _vehicleType = v);
                        },
                      ),
                  ],
                ),
                const SizedBox(height: 14),
                MfTextField(
                  controller: _model,
                  label: '${state.t('profileEditVehicleModel')} *',
                  prefixIcon: Icons.build_circle_outlined,
                  maxLength: 40,
                  enabled: !_busy,
                  textCapitalization: TextCapitalization.words,
                  onChanged: (_) {
                    if (_error != null) setState(() => _error = null);
                  },
                ),
                const SizedBox(height: 10),
                MfTextField(
                  controller: _reg,
                  label: '${state.t('profileEditReg')} *',
                  prefixIcon: Icons.pin_outlined,
                  maxLength: 24,
                  enabled: !_busy,
                  textCapitalization: TextCapitalization.characters,
                  onChanged: (_) {
                    if (_error != null) setState(() => _error = null);
                  },
                ),
                const SizedBox(height: 10),
                MfTextField(
                  controller: _licence,
                  label: '${state.t('profileEditLicence')} *',
                  prefixIcon: Icons.badge_outlined,
                  maxLength: 30,
                  enabled: !_busy,
                  textCapitalization: TextCapitalization.characters,
                  onChanged: (_) {
                    if (_error != null) setState(() => _error = null);
                  },
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: context.mfSurface2,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: context.mfLine),
            ),
            child: Row(
              children: [
                Icon(Icons.lock_outline_rounded, size: 18, color: context.mfMuted),
                const SizedBox(width: 8),
                Expanded(child: Text(state.t('profileEditLockedNote'), style: context.mfText.labelSmall?.copyWith(height: 1.4))),
              ],
            ),
          ),
          const SizedBox(height: 10),
          Text(state.t('profileEditSub'), style: context.mfText.labelSmall?.copyWith(height: 1.4)),
          if (_error != null) ...[
            const SizedBox(height: 10),
            Text(_error!, style: context.mfText.bodySmall?.copyWith(color: MfColors.danger, fontWeight: FontWeight.w600)),
          ],
          const SizedBox(height: 14),
          MfButton(
            label: state.t('profileEditSubmit'),
            icon: Icons.send_rounded,
            loading: _busy,
            onPressed: _busy ? null : _submit,
          ),
        ],
      ),
    );
  }
}

class _RequestCard extends StatelessWidget {
  const _RequestCard({required this.request, required this.labelFor, required this.valueFor});

  final MfProfileRequest request;
  final String Function(String) labelFor;
  final String Function(String key, String value) valueFor;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final pending = request.isPending;
    final approved = request.isApproved;
    final color = pending ? RiderColors.primary : approved ? MfColors.success : MfColors.danger;
    final bg = color.withValues(alpha: 0.12);
    final title = pending
        ? state.t('profileEditPending')
        : approved
            ? state.t('profileEditApproved')
            : state.t('profileEditRejected');
    final lines = <String>[
      for (final e in request.changes.entries) '${labelFor(e.key)}: ${e.value.isEmpty ? '—' : valueFor(e.key, e.value)}',
    ];
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(14)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                pending ? Icons.hourglass_top_rounded : approved ? Icons.verified_rounded : Icons.info_outline_rounded,
                size: 18,
                color: color,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(title, style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w800, color: color)),
              ),
            ],
          ),
          if (pending) ...[
            const SizedBox(height: 4),
            Text(state.t('profileEditPendingMsg'), style: context.mfText.labelSmall?.copyWith(height: 1.4)),
          ],
          if (lines.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              '${pending ? state.t('profileEditPendingChanges') : state.t('profileEditApprovedDetails')}: ${lines.join(' · ')}',
              style: context.mfText.labelSmall?.copyWith(fontWeight: FontWeight.w600, height: 1.4),
            ),
          ],
          if (request.isRejected && request.note.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text('${state.t('profileEditRejectedNote')}: ${request.note}', style: context.mfText.labelSmall?.copyWith(height: 1.4)),
          ],
        ],
      ),
    );
  }
}
