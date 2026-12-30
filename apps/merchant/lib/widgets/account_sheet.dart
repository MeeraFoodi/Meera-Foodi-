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

/// Opens the payout-account editor (`PUT /v1/partner/account`). Used from
/// Earnings and Profile. The same validation as the Worker runs locally so
/// mistakes are caught before hitting the server.
Future<bool?> showPayoutAccountSheet(BuildContext context) {
  return showMfSheet<bool>(
    context: context,
    builder: (_) => const _AccountSheet(),
  );
}

class _AccountSheet extends StatefulWidget {
  const _AccountSheet();

  @override
  State<_AccountSheet> createState() => _AccountSheetState();
}

class _AccountSheetState extends State<_AccountSheet> {
  final _name = TextEditingController();
  final _number = TextEditingController();
  final _bank = TextEditingController();
  String _method = 'bkash';
  bool _filled = false;
  bool _busy = false;
  String? _error;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_filled) return;
    _filled = true;
    final acc = WorkspaceScope.of(context).payouts?.account ?? AppScope.read(context).application?.payoutAccount;
    if (acc != null) {
      _method = ['bkash', 'nagad', 'bank'].contains(acc.method) ? acc.method : 'bkash';
      _name.text = acc.name;
      _number.text = acc.number;
      _bank.text = acc.bankName;
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _number.dispose();
    _bank.dispose();
    super.dispose();
  }

  void _clearError() {
    if (_error != null) setState(() => _error = null);
  }

  String? _validate(MerchantState state) {
    final t = state.t;
    if (_name.text.trim().length < 2) return t('errAccName');
    final number = _number.text.trim().replaceAll(RegExp(r'[\s\-]'), '');
    if (_method == 'bank') {
      if (!RegExp(r'^\d{8,20}$').hasMatch(number)) return t('errBankNumber');
      if (_bank.text.trim().length < 2) return t('errBankName');
    } else {
      if (!isValidBdMobile(number)) return t('errAccNumber');
    }
    return null;
  }

  Future<void> _save() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    FocusScope.of(context).unfocus();
    final err = _validate(state);
    if (err != null) {
      setState(() => _error = err);
      return;
    }
    final number = _number.text.trim().replaceAll(RegExp(r'[\s\-]'), '');
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ws.savePayoutAccount({
        'method': _method,
        'name': _name.text.trim(),
        'number': number,
        'bankName': _method == 'bank' ? _bank.text.trim() : '',
      });
      if (!mounted) return;
      showMfToast(context, state.t('earningsAccountSaved'), tone: MfToastTone.success);
      Navigator.of(context).pop(true);
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      if (e.isAuthError) {
        Navigator.of(context).maybePop(false);
        return;
      }
      final rawIssues = e.data['issues'];
      String? msg;
      if (rawIssues is List) {
        for (final it in rawIssues) {
          if (it is Map) {
            msg = issueText(state, MfPartnerIssue.fromJson(mfMap(it)));
            break;
          }
        }
      }
      setState(() {
        _busy = false;
        _error = msg ?? merchantErrorText(state, e);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = state.t('unknownError');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 2, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MfSheetHeader(
            title: state.t('earningsAccountTitle'),
            onClose: _busy ? null : () => Navigator.of(context).pop(),
          ),
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.only(top: 6, bottom: 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final m in const ['bkash', 'nagad', 'bank'])
                        MfChip(
                          label: payoutMethodText(state, m),
                          icon: m == 'bank' ? Icons.account_balance_rounded : Icons.account_balance_wallet_rounded,
                          selected: _method == m,
                          accent: MerchantColors.primary,
                          onTap: _busy
                              ? null
                              : () => setState(() {
                                    _method = m;
                                    _error = null;
                                  }),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  MfTextField(
                    controller: _name,
                    label: state.t('regAccName'),
                    hint: state.t('regAccNameHint'),
                    prefixIcon: Icons.person_outline_rounded,
                    maxLength: 60,
                    textCapitalization: TextCapitalization.words,
                    onChanged: (_) => _clearError(),
                  ),
                  const SizedBox(height: 10),
                  MfTextField(
                    controller: _number,
                    label: _method == 'bank' ? state.t('regBankNumber') : state.t('regAccNumber'),
                    hint: _method == 'bank' ? '0123456789012' : '01XXXXXXXXX',
                    prefixIcon: _method == 'bank' ? Icons.numbers_rounded : Icons.phone_android_rounded,
                    keyboardType: _method == 'bank' ? TextInputType.number : TextInputType.phone,
                    maxLength: 20,
                    inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+\-\s]'))],
                    onChanged: (_) => _clearError(),
                  ),
                  if (_method == 'bank') ...[
                    const SizedBox(height: 10),
                    MfTextField(
                      controller: _bank,
                      label: state.t('regBankName'),
                      hint: state.t('regBankNameHint'),
                      prefixIcon: Icons.account_balance_outlined,
                      maxLength: 60,
                      textCapitalization: TextCapitalization.words,
                      onChanged: (_) => _clearError(),
                    ),
                  ],
                  if (_error != null) ...[
                    const SizedBox(height: 10),
                    MfErrorLine(message: _error!),
                  ],
                  const SizedBox(height: 12),
                  MfButton(
                    label: state.t(_busy ? 'saving' : 'save'),
                    icon: Icons.save_outlined,
                    loading: _busy,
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
}
