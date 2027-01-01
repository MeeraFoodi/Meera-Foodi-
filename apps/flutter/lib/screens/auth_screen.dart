import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/google_auth.dart';
import '../core/ui.dart';
import 'google_signin_screen.dart';

enum _AuthMethod { phone, email }

enum _AuthStep { entry, otp }

/// Login / sign-up screen: phone OTP, email OTP, Google or guest browse.
/// Every call goes to the real Worker API; when a channel is not configured on
/// the server the user is told so instead of seeing a fake success state.
class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, required this.onDone});

  final VoidCallback onDone;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  _AuthMethod _method = _AuthMethod.phone;
  _AuthStep _step = _AuthStep.entry;
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _email = TextEditingController();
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
    _email.dispose();
    _otp.dispose();
    super.dispose();
  }

  /// Normalises Bangladeshi numbers to `01XXXXXXXXX`; returns null if invalid.
  static String? normalisePhone(String raw) {
    var value = raw.replaceAll(RegExp(r'[\s\-()]'), '');
    if (value.startsWith('+88')) value = value.substring(3);
    if (value.startsWith('88') && value.length == 13) value = value.substring(2);
    if (!RegExp(r'^01[3-9]\d{8}$').hasMatch(value)) return null;
    return value;
  }

  static bool validEmail(String raw) => RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(raw.trim());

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
    String target;
    if (_method == _AuthMethod.phone) {
      final phone = normalisePhone(_phone.text);
      if (phone == null) {
        setState(() => _error = state.t('invalidPhone'));
        return;
      }
      target = phone;
    } else {
      final email = _email.text.trim();
      if (!validEmail(email)) {
        setState(() => _error = state.t('invalidEmail'));
        return;
      }
      target = email;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (_method == _AuthMethod.phone) {
        await state.api.sendOtp(target);
      } else {
        await state.api.sendEmailCode(target);
      }
      if (!mounted) return;
      setState(() {
        _busy = false;
        _sentTo = target;
        _step = _AuthStep.otp;
        _otp.clear();
        _otpError = false;
        _error = null;
      });
      _startResendTimer();
      if (resend) showMfToast(context, state.t('codeSentAgain'), tone: MfToastTone.success);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = apiErrorText(state, e);
      });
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
      final res = _method == _AuthMethod.phone
          ? await state.api.verifyOtp(_sentTo, code)
          : await state.api.verifyEmailCode(_sentTo, code);
      final contact = (res[_method == _AuthMethod.phone ? 'phone' : 'email'] ?? _sentTo).toString();
      await state.setSession(
        MfSession(
          name: '',
          contact: contact,
          provider: _method == _AuthMethod.phone ? 'phone' : 'email',
          token: (res['token'] ?? '').toString(),
        ),
      );
      if (!mounted) return;
      widget.onDone();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _otpError = true;
        _error = apiErrorText(state, e);
      });
    }
  }

  Future<void> _google() async {
    if (_googleBusy) return;
    final state = AppScope.read(context);
    setState(() => _googleBusy = true);
    GoogleAuthResult result;
    try {
      result = await GoogleAuthFlow(state.api).signIn();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _googleBusy = false);
      showMfToast(context, apiErrorText(state, e), tone: MfToastTone.error);
      return;
    }
    if (!mounted) return;
    setState(() => _googleBusy = false);
    if (result.outcome != GoogleAuthOutcome.success && result.outcome != GoogleAuthOutcome.cancelled) {
      debugPrint('[google] outcome=${result.outcome.name} method=${result.method} detail=${result.detail}');
    }
    switch (result.outcome) {
      case GoogleAuthOutcome.success:
        final email = result.email;
        final name = result.name;
        await state.setSession(MfSession(
          name: name.isNotEmpty ? name : (email.isNotEmpty ? email.split('@').first : 'Google user'),
          contact: email,
          provider: 'google',
          token: result.token,
        ));
        if (!mounted) return;
        widget.onDone();
      case GoogleAuthOutcome.cancelled:
        return;
      case GoogleAuthOutcome.notConfigured:
        showMfToast(context, state.t('googleUnavailable'), tone: MfToastTone.warning);
      case GoogleAuthOutcome.failed:
        showMfToast(context, state.t('googleFailed'), tone: MfToastTone.error);
      case GoogleAuthOutcome.browserUnavailable:
        // No browser that supports auth tabs: last resort is the in-app WebView flow.
        final ok = await Navigator.of(context).push<bool>(
          MaterialPageRoute<bool>(builder: (_) => const GoogleSignInScreen()),
        );
        if (ok == true && mounted) widget.onDone();
    }
  }

  Future<void> _guest() async {
    final state = AppScope.read(context);
    await state.setSession(MfSession.guestSession);
    if (!mounted) return;
    widget.onDone();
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
                  child: MfAnimatedLogo(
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
                onPressed: _google,
              ),
              const SizedBox(height: 10),
              MfButton(
                label: state.t('guestButton'),
                variant: MfButtonVariant.ghost,
                icon: Icons.explore_outlined,
                onPressed: _guest,
              ),
              const SizedBox(height: 10),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Text(
                  state.t('guestNote'),
                  textAlign: TextAlign.center,
                  style: context.mfText.bodySmall?.copyWith(fontSize: 12, height: 1.5, color: context.mfMuted),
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
    final isPhone = _method == _AuthMethod.phone;
    return Column(
      key: const ValueKey('auth-entry'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: context.mfSurface3,
            borderRadius: BorderRadius.circular(MfRadii.m),
          ),
          child: Row(
            children: [
              Expanded(
                child: _SegmentTab(
                  label: state.t('phoneTab'),
                  icon: Icons.phone_iphone_rounded,
                  selected: isPhone,
                  onTap: () => setState(() {
                    _method = _AuthMethod.phone;
                    _error = null;
                  }),
                ),
              ),
              Expanded(
                child: _SegmentTab(
                  label: state.t('emailTab'),
                  icon: Icons.mail_outline_rounded,
                  selected: !isPhone,
                  onTap: () => setState(() {
                    _method = _AuthMethod.email;
                    _error = null;
                  }),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        AnimatedSize(
          duration: MfDurations.normal,
          curve: Curves.easeOutCubic,
          alignment: Alignment.topCenter,
          child: isPhone
              ? MfTextField(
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
                )
              : MfTextField(
                  key: const ValueKey('email-field'),
                  controller: _email,
                  label: state.t('emailLabel'),
                  hint: state.t('emailHint'),
                  prefixIcon: Icons.mail_outline_rounded,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.done,
                  onChanged: (_) {
                    if (_error != null) setState(() => _error = null);
                  },
                  onSubmitted: (_) => _sendCode(),
                ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 10),
          _ErrorLine(message: _error!),
        ],
        const SizedBox(height: 14),
        MfButton(
          label: state.t(isPhone ? 'sendOtp' : 'sendEmailCode'),
          icon: isPhone ? Icons.sms_outlined : Icons.mark_email_read_outlined,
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
          _ErrorLine(message: _error!),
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

class _SegmentTab extends StatelessWidget {
  const _SegmentTab({required this.label, required this.icon, required this.selected, required this.onTap});

  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? context.mfSurface : Colors.transparent,
      borderRadius: BorderRadius.circular(MfRadii.s),
      elevation: selected ? 1 : 0,
      shadowColor: const Color(0x221D2025),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: SizedBox(
          height: 46,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 18, color: selected ? MfColors.brand : context.mfMuted),
              const SizedBox(width: 6),
              Text(
                label,
                style: context.mfText.labelLarge?.copyWith(
                  fontSize: 14,
                  color: selected ? MfColors.brand : context.mfInkSoft,
                ),
              ),
            ],
          ),
        ),
      ),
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

class _ErrorLine extends StatelessWidget {
  const _ErrorLine({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: context.isDark ? const Color(0xFF3A1A1D) : MfColors.redSoft,
        borderRadius: BorderRadius.circular(MfRadii.s),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.error_outline_rounded, size: 18, color: MfColors.red),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: context.mfText.bodySmall?.copyWith(color: context.isDark ? const Color(0xFFFFB4BA) : const Color(0xFF9B1C27), height: 1.4),
            ),
          ),
        ],
      ),
    );
  }
}
