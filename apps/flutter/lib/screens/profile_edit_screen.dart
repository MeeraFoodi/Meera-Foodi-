import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/profile.dart';
import '../core/ui.dart';

/// Customer profile editor. Edits are submitted as a change request and stay
/// pending until an admin approves them in the private console.
class ProfileEditScreen extends StatefulWidget {
  const ProfileEditScreen({super.key});

  @override
  State<ProfileEditScreen> createState() => _ProfileEditScreenState();
}

class _ProfileEditScreenState extends State<ProfileEditScreen> {
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  bool _seeded = false;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    super.dispose();
  }

  void _seed(MfCustomerProfile? profile) {
    if (_seeded || profile == null) return;
    _seeded = true;
    _nameCtrl.text = profile.name;
    _emailCtrl.text = profile.email;
  }

  Future<void> _submit() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final name = _nameCtrl.text.trim();
    final email = _emailCtrl.text.trim();
    if (name.length < 2) {
      setState(() => _error = state.t('profileEditNameRequired'));
      return;
    }
    if (email.isNotEmpty && !RegExp(r'^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$').hasMatch(email)) {
      setState(() => _error = state.t('profileEditEmailInvalid'));
      return;
    }
    final current = state.customerProfile;
    if (current != null && name == current.name.trim() && email.toLowerCase() == current.email.trim().toLowerCase()) {
      setState(() => _error = state.t('profileEditNoChanges'));
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await state.submitProfileChanges({'name': name, 'email': email});
      if (!mounted) return;
      showMfToast(context, state.t('profileEditSent'));
      Navigator.of(context).pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = switch (e.code) {
          'invalid_profile' || 'no_changes' => state.t('profileEditInvalid'),
          'invalid_token' => state.t('profileEditNoToken'),
          'network' => state.t('profileEditNetwork'),
          _ => state.t('profileEditInvalid'),
        };
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final session = state.session;
    final profile = state.customerProfile;
    _seed(profile);
    final canEdit = state.canEditProfile;
    final req = profile?.request;

    return Scaffold(
      appBar: AppBar(
        title: Text(state.t('profileEditTitle'), style: context.mfText.titleLarge?.copyWith(fontSize: 17)),
      ),
      body: !canEdit
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  state.t('profileEditNoToken'),
                  textAlign: TextAlign.center,
                  style: context.mfText.bodyMedium,
                ),
              ),
            )
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
              children: [
                if (req != null) _RequestCard(request: req, isBn: isBn),
                if (req != null && req.isPending) const SizedBox(height: 12),
                Text(state.t('profileEditCurrent'), style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                TextField(
                  controller: _nameCtrl,
                  enabled: !_busy,
                  textInputAction: TextInputAction.next,
                  maxLength: 60,
                  decoration: InputDecoration(
                    labelText: state.t('profileEditName'),
                    counterText: '',
                    prefixIcon: const Icon(Icons.person_outline_rounded),
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _emailCtrl,
                  enabled: !_busy,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.done,
                  maxLength: 254,
                  decoration: InputDecoration(
                    labelText: state.t('profileEditEmail'),
                    counterText: '',
                    prefixIcon: const Icon(Icons.mail_outline_rounded),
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
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${state.t('profileEditPhoneLocked')}: ${digitsFor(isBn, (profile?.phone.isNotEmpty ?? false) ? profile!.phone : (session?.contact ?? ''))}',
                              style: context.mfText.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
                            ),
                            const SizedBox(height: 2),
                            Text(state.t('profileEditPhoneNote'), style: context.mfText.labelSmall),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Text(state.t('profileEditSub'), style: context.mfText.labelSmall?.copyWith(height: 1.4)),
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Text(_error!, style: context.mfText.bodySmall?.copyWith(color: MfColors.danger)),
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
  const _RequestCard({required this.request, required this.isBn});

  final MfProfileRequest request;
  final bool isBn;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final pending = request.isPending;
    final approved = request.isApproved;
    final color = pending ? MfColors.amber : approved ? MfColors.green : MfColors.danger;
    final bg = pending
        ? MfColors.amber.withValues(alpha: 0.12)
        : approved
            ? MfColors.green.withValues(alpha: 0.12)
            : MfColors.danger.withValues(alpha: 0.10);
    final title = pending
        ? state.t('profileEditPending')
        : approved
            ? state.t('profileEditApproved')
            : state.t('profileEditRejected');
    final lines = <String>[];
    request.changes.forEach((key, value) {
      final label = switch (key) {
        'name' => state.t('profileEditName'),
        'email' => state.t('profileEditEmail'),
        _ => key,
      };
      lines.add('$label: ${value.isEmpty ? '—' : value}');
    });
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
                child: Text(title, style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w700, color: color)),
              ),
              if (pending)
                TextButton(
                  onPressed: state.profileLoading ? null : () => state.refreshProfile(),
                  child: Text(state.t('retry')),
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
              '${pending ? state.t('profileEditPendingChanges') : state.t('profileEditCurrent')}: ${lines.join(' · ')}',
              style: context.mfText.labelSmall?.copyWith(fontWeight: FontWeight.w600),
            ),
          ],
          if (request.isRejected && request.note.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              '${state.t('profileEditRejectedNote')}: ${request.note}',
              style: context.mfText.labelSmall?.copyWith(height: 1.4),
            ),
          ],
        ],
      ),
    );
  }
}
