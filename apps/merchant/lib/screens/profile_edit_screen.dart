import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../core/ui.dart';

/// Merchant shop-profile editor. Changes are submitted as a request and stay
/// pending until an admin approves them in the private console.
class ProfileEditScreen extends StatefulWidget {
  const ProfileEditScreen({super.key});

  @override
  State<ProfileEditScreen> createState() => _ProfileEditScreenState();
}

class _ProfileEditScreenState extends State<ProfileEditScreen> {
  final _owner = TextEditingController();
  final _shop = TextEditingController();
  final _email = TextEditingController();
  final _address = TextEditingController();
  String _category = '';
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final app = AppScope.read(context).application;
    if (app != null) {
      _owner.text = app.ownerName;
      _shop.text = app.shopName;
      _email.text = app.email;
      _category = app.category;
      _address.text = app.addressLine;
    }
  }

  @override
  void dispose() {
    for (final c in [_owner, _shop, _email, _address]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final app = state.application;
    if (app == null) return;
    final owner = _owner.text.trim();
    final shop = _shop.text.trim();
    final email = _email.text.trim().toLowerCase();
    final address = _address.text.trim();
    if (owner.length < 2 || shop.length < 2) {
      setState(() => _error = state.t('profileEditNameRequired'));
      return;
    }
    if (email.isNotEmpty && !RegExp(r'^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$').hasMatch(email)) {
      setState(() => _error = state.t('profileEditEmailInvalid'));
      return;
    }
    if (address.length < 6) {
      setState(() => _error = state.t('profileEditAddressShort'));
      return;
    }
    final changes = <String, String>{};
    if (owner != app.ownerName) changes['ownerName'] = owner;
    if (shop != app.shopName) changes['shopName'] = shop;
    if (email != app.email.toLowerCase()) changes['email'] = email;
    if (_category.isNotEmpty && _category != app.category) changes['category'] = _category;
    if (address != app.addressLine) changes['addressLine'] = address;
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
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = switch (e.code) {
          'invalid_profile' || 'no_changes' => state.t('profileEditInvalid'),
          _ => merchantErrorText(state, e),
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

  String _fieldLabel(_Strings s, String key) {
    return switch (key) {
      'ownerName' => s.t('fieldOwnerName'),
      'shopName' => s.t('fieldShopName'),
      'email' => s.t('fieldEmail'),
      'category' => s.t('fieldCategory'),
      'addressLine' => s.t('fieldAddressLine'),
      _ => key,
    };
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final app = state.application;
    if (app == null) return const Scaffold(body: SizedBox.shrink());
    final fees = state.fees;
    final req = app.profileRequest;
    final strings = _Strings(state.t);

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
              valueFor: (k, v) => k == 'category' ? categoryName(state, v) : v,
            ),
            const SizedBox(height: 14),
          ],
          Text(state.t('profileEditApprovedDetails'), style: context.mfText.titleSmall?.copyWith(fontSize: 15, fontWeight: FontWeight.w800)),
          const SizedBox(height: 9),
          MfSectionCard(
            padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                MfTextField(
                  controller: _owner,
                  label: '${state.t('profileEditOwner')} *',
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
                  controller: _shop,
                  label: '${state.t('profileEditShop')} *',
                  prefixIcon: Icons.storefront_outlined,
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
                  state.t('profileEditCategory'),
                  style: context.mfText.labelLarge?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final c in fees.categories)
                      MfChip(
                        label: state.isBn ? c.nameBn : c.nameEn,
                        selected: _category == c.id,
                        accent: MerchantColors.primary,
                        onTap: () {
                    if (!_busy) setState(() => _category = c.id);
                  },
                      ),
                  ],
                ),
                const SizedBox(height: 14),
                MfTextField(
                  controller: _address,
                  label: '${state.t('profileEditAddress')} *',
                  prefixIcon: Icons.location_on_outlined,
                  maxLength: 180,
                  maxLines: 2,
                  enabled: !_busy,
                  textCapitalization: TextCapitalization.sentences,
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

class _Strings {
  const _Strings(this._t);
  final String Function(String key) _t;
  String t(String key) => _t(key);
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
    final color = pending ? MerchantColors.warning : approved ? MfColors.success : MfColors.danger;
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
