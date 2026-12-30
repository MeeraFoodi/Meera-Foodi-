import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/google_auth.dart';
import '../core/ui.dart';
import '../widgets/common.dart';
import 'registration_screen.dart';

enum _AuthStep { entry, otp }

/// Merchant login, laid out exactly like the customer app's login screen:
/// brand row, glowing logo, title/subtitle, phone OTP and Google. There is no
/// email tab and no guest browse — the only addition is the functional entry
/// to the merchant registration form.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  /// Normalises Bangladeshi numbers to `01XXXXXXXXX`; returns null if invalid.
  static String? normalisePhone(String raw) {
    var value = raw.replaceAll(RegExp(r'[\s\-()]'), '');
    if (value.startsWith('+88')) value = value.substring(3);
    if (value.startsWith('88') && value.length == 13) value = value.substring(2);
    if (!RegExp(r'^01[3-9]\d{8}$').hasMatch(value)) return null;
    return value;
  }

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  _AuthStep _step = _AuthStep.entry;
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _otp = TextEditingController();

  bool _busy = false;
  bool _googleBusy = false;
  bool _otpError = false;
  String? _error;
  String _sentTo = '';
  int _resendIn = 0;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    _phone.dispose();
    _otp.dispose();
    super.dispose();
  }

  void _startResendTimer() {
    _timer?.cancel();
    _resendIn = 30;
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_resendIn <= 1) {
        timer.cancel();
        setState(() => _resendIn = 0);
      } else {
        setState(() => _resendIn -= 1);
      }
    });
  }

  Future<void> _sendCode({bool resend = false}) async {
    if (_busy) return;
    final state = AppScope.read(context);
    FocusScope.of(context).unfocus();
    final phone = LoginScreen.normalisePhone(_phone.text);
    if (phone == null) {
      setState(() => _error = state.t('invalidPhone'));
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await state.requestOtp(phone);
      if (!mounted) return;
      setState(() {
        _busy = false;
        _sentTo = phone;
        _step = _AuthStep.otp;
        _otp.clear();
        _otpError = false;
        _error = null;
      });
      _startResendTimer();
      if (resend) showMfToast(context, state.t('codeSentAgain'), tone: MfToastTone.success);
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      if (e.code == 'not_found' || e.code == 'no_application') {
        // No merchant application exists for this number yet — take the
        // merchant straight to registration with the phone prefilled.
        showMfToast(context, state.t('notRegistered'), tone: MfToastTone.warning);
        await _openRegistration(initialPhone: phone);
        return;
      }
      setState(() => _error = merchantErrorText(state, e));
    }
  }

  Future<void> _verify() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final code = _otp.text.trim();
    if (code.length != 6) {
      setState(() {
        _otpError = true;
        _error = state.t('invalidCode');
      });
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
      _otpError = false;
    });
    try {
      await state.verifyOtp(_sentTo, code);
      // Root switches to status or dashboard once the state notifies.
      if (mounted) setState(() => _busy = false);
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      if (e.code == 'not_found' || e.code == 'no_application') {
        setState(() => _busy = false);
        showMfToast(context, state.t('notRegistered'), tone: MfToastTone.warning);
        await _openRegistration(initialPhone: _sentTo);
        return;
      }
      setState(() {
        _busy = false;
        _otpError = true;
        _error = merchantErrorText(state, e);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _otpError = true;
        _error = state.t('serverError');
      });
    }
  }

  Future<void> _google() async {
    if (_googleBusy || _busy) return;
    final state = AppScope.read(context);
    setState(() {
      _googleBusy = true;
      _error = null;
    });
    GoogleAuthResult result;
    try {
      result = await MerchantGoogleAuth(state.api).signIn();
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      setState(() => _googleBusy = false);
      showMfToast(context, merchantErrorText(state, e), tone: MfToastTone.error);
      return;
    }
    if (!mounted) return;
    switch (result.outcome) {
      case GoogleAuthOutcome.success:
        try {
          await state.adoptLoginPayload(result.payload);
        } on MerchantApiException catch (e) {
          if (!mounted) return;
          setState(() {
            _googleBusy = false;
            _error = merchantErrorText(state, e);
          });
          return;
        }
        if (mounted) setState(() => _googleBusy = false);
        break;
      case GoogleAuthOutcome.cancelled:
        setState(() => _googleBusy = false);
        break;
      case GoogleAuthOutcome.notConfigured:
        setState(() => _googleBusy = false);
        showMfToast(context, state.t('googleNotConfigured'), tone: MfToastTone.warning);
        break;
      case GoogleAuthOutcome.noAccount:
        setState(() => _googleBusy = false);
        showMfToast(context, state.t('googleNoAccount'), tone: MfToastTone.warning);
        await _openRegistration();
        break;
      case GoogleAuthOutcome.failed:
        setState(() => _googleBusy = false);
        showMfToast(context, state.t('googleFailed'), tone: MfToastTone.error);
        break;
    }
  }

  Future<void> _openRegistration({String? initialPhone}) async {
    final state = AppScope.read(context);
    final phone = initialPhone ?? _phone.text.trim();
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => RegistrationScreen(initialPhone: phone.isEmpty ? null : phone),
      ),
    );
    if (!mounted) return;
    // Returning without submitting: clear stale errors; returning after a
    // successful submit switches the root stage automatically.
    if (!state.hasSession && _error != null) setState(() => _error = null);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final dark = context.isDark;
    final isBn = state.isBn;

    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Row(
                      children: [
                        MfLogoMark(assetPath: 'assets/brand/icon-original.png', size: 30),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            'Meera Foodi',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleLarge?.copyWith(fontSize: 17),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  TextButton.icon(
                    onPressed: state.toggleLang,
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      minimumSize: const Size(0, 40),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    icon: const Icon(Icons.translate_rounded, size: 17),
                    label: Text(isBn ? 'English' : 'বাংলা', maxLines: 1, overflow: TextOverflow.ellipsis),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              Center(
                child: Container(
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(
                        color: MfColors.brand.withValues(alpha: dark ? 0.30 : 0.18),
                        blurRadius: 34,
                        offset: const Offset(0, 12),
                      ),
                    ],
                  ),
                  child: const MfAnimatedLogo(
                    assetPath: 'assets/brand/icon-original.png',
                    size: 96,
                    clipRadius: 26,
                    glow: false,
                    entrance: false,
                  ),
                ),
              ),
              const SizedBox(height: 18),
              Text(
                state.t('authTitle'),
                textAlign: TextAlign.center,
                style: context.mfText.displaySmall?.copyWith(fontSize: 25, height: 1.25),
              ),
              const SizedBox(height: 6),
              Text(
                state.t('authSub'),
                textAlign: TextAlign.center,
                style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, height: 1.5),
              ),
              const SizedBox(height: 22),
              AnimatedSwitcher(
                duration: MfDurations.normal,
                switchInCurve: Curves.easeOutCubic,
                switchOutCurve: Curves.easeInCubic,
                child: _step == _AuthStep.entry ? _buildEntry(context) : _buildOtp(context),
              ),
              const SizedBox(height: 20),
              _OrDivider(label: state.t('orLabel')),
              const SizedBox(height: 16),
              MfButton(
                label: state.t('googleButton'),
                variant: MfButtonVariant.outline,
                icon: Icons.g_mobiledata_rounded,
                loading: _googleBusy,
                onPressed: _googleBusy || _busy ? null : _google,
              ),
              const SizedBox(height: 8),
              Center(
                child: TextButton(
                  onPressed: _busy ? null : () => _openRegistration(),
                  style: TextButton.styleFrom(minimumSize: const Size(48, 44)),
                  child: Text(state.t('registerLink')),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildEntry(BuildContext context) {
    final state = AppScope.of(context);
    return Column(
      key: const ValueKey('auth-entry'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        MfTextField(
          key: const ValueKey('phone-field'),
          controller: _phone,
          label: state.t('phoneLabel'),
          hint: state.t('phoneHint'),
          prefixIcon: Icons.phone_iphone_rounded,
          keyboardType: TextInputType.phone,
          maxLength: 16,
          inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+\s\-]'))],
          textInputAction: TextInputAction.done,
          onChanged: (_) {
            if (_error != null) setState(() => _error = null);
          },
          onSubmitted: (_) => _sendCode(),
        ),
        if (_error != null) ...[
          const SizedBox(height: 10),
          MfErrorLine(message: _error!),
        ],
        const SizedBox(height: 14),
        MfButton(
          label: state.t('sendOtp'),
          icon: Icons.sms_outlined,
          loading: _busy,
          onPressed: _busy ? null : _sendCode,
        ),
      ],
    );
  }

  Widget _buildOtp(BuildContext context) {
    final state = AppScope.of(context);
    final canResend = _resendIn == 0 && !_busy;
    return Column(
      key: const ValueKey('auth-otp'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            MfIconButton(
              icon: Icons.arrow_back_rounded,
              tooltip: state.t('back'),
              border: true,
              size: 44,
              onPressed: _busy
                  ? null
                  : () => setState(() {
                        _step = _AuthStep.entry;
                        _otp.clear();
                        _error = null;
                        _otpError = false;
                        _timer?.cancel();
                        _resendIn = 0;
                      }),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(state.t('otpTitle'), style: context.mfText.titleLarge),
                  const SizedBox(height: 2),
                  Text.rich(
                    TextSpan(
                      children: [
                        TextSpan(text: '${state.t('otpSentPhone')} '),
                        TextSpan(
                          text: digitsFor(state.isBn, _sentTo),
                          style: TextStyle(fontWeight: FontWeight.w700, color: context.mfInk),
                        ),
                      ],
                    ),
                    style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.4),
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 18),
        MfOtpInput(
          controller: _otp,
          hasError: _otpError,
          onChanged: (_) => setState(() {
            _otpError = false;
            if (_error != null) _error = null;
          }),
          onCompleted: (_) => _verify(),
        ),
        if (_error != null) ...[
          const SizedBox(height: 10),
          MfErrorLine(message: _error!),
        ],
        const SizedBox(height: 16),
        MfButton(
          label: state.t('verify'),
          icon: Icons.verified_user_outlined,
          loading: _busy,
          onPressed: _busy || _otp.text.trim().length != 6 ? null : _verify,
        ),
        const SizedBox(height: 4),
        Center(
          child: TextButton(
            onPressed: canResend ? () => _sendCode(resend: true) : null,
            child: Text(
              _resendIn > 0
                  ? '${state.t('resend')} (${digitsFor(state.isBn, _resendIn)}s)'
                  : state.t('resend'),
            ),
          ),
        ),
      ],
    );
  }
}

class _OrDivider extends StatelessWidget {
  const _OrDivider({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(child: Divider(color: context.mfLine, thickness: 1)),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Text(label, style: context.mfText.labelMedium?.copyWith(color: context.mfMuted)),
        ),
        Expanded(child: Divider(color: context.mfLine, thickness: 1)),
      ],
    );
  }
}
