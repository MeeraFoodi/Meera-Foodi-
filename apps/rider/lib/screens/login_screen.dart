import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/google_auth.dart';
import '../core/state.dart';
import '../core/strings.dart';
import '../core/ui.dart';
import '../widgets/header.dart';
import '../core/theme.dart';

enum _LoginMethod { phone, email }

enum _LoginStep { entry, otp }

/// Rider login: mobile OTP, email OTP or Google. Every step goes to the real
/// Worker API; only approved rider accounts get a session — everyone else is
/// shown their application status.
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

  static bool validEmail(String raw) => RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(raw.trim());

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  _LoginMethod _method = _LoginMethod.phone;
  _LoginStep _step = _LoginStep.entry;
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
    if (_method == _LoginMethod.phone) {
      final phone = LoginScreen.normalisePhone(_phone.text);
      if (phone == null) {
        setState(() => _error = state.t('invalidPhone'));
        return;
      }
      target = phone;
    } else {
      final email = _email.text.trim();
      if (!LoginScreen.validEmail(email)) {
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
      if (_method == _LoginMethod.phone) {
        await state.api.sendOtp(target);
      } else {
        await state.api.sendEmailCode(target);
      }
      if (!mounted) return;
      setState(() {
        _busy = false;
        _sentTo = target;
        _step = _LoginStep.otp;
        _otp.clear();
        _otpError = false;
        _error = null;
      });
      _startResendTimer();
      if (resend) showMfToast(context, state.t('codeSentAgain'), tone: MfToastTone.success);
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = riderErrorText(state, e);
      });
    }
  }

  /// Sends the verified Worker login token to `/v1/rider/login`. Returns true
  /// when the session was created (root switches to the shell); approved or
  /// blocked states are handled by [RiderState] notifications.
  Future<bool> _finishLogin(String loginToken) async {
    final state = AppScope.read(context);
    try {
      final block = await state.riderLogin(loginToken);
      if (block.isEmpty) return true;
      // Not an approved rider yet — the root shows the status screen with the
      // stored application summary; clear the OTP field for a clean return.
      _otp.clear();
      _step = _LoginStep.entry;
      return false;
    } on RiderApiException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = riderErrorText(state, e);
        });
      }
      return false;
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
      final res = _method == _LoginMethod.phone
          ? await state.api.verifyOtp(_sentTo, code)
          : await state.api.verifyEmailCode(_sentTo, code);
      final loginToken = (res['token'] ?? '').toString();
      if (loginToken.isEmpty) throw RiderApiException('invalid_login_token');
      await _finishLogin(loginToken);
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _otpError = true;
        _error = riderErrorText(state, e);
      });
    }
  }

  Future<void> _google() async {
    if (_googleBusy || _busy) return;
    final state = AppScope.read(context);
    setState(() => _googleBusy = true);
    GoogleAuthResult result;
    try {
      result = await RiderGoogleAuth(state.api).signIn();
    } on RiderApiException catch (e) {
      if (!mounted) return;
      setState(() => _googleBusy = false);
      showMfToast(context, riderErrorText(state, e), tone: MfToastTone.error);
      return;
    }
    if (!mounted) return;
    switch (result.outcome) {
      case GoogleAuthOutcome.success:
        setState(() {
          _busy = true;
          _error = null;
        });
        await _finishLogin(result.loginToken);
        if (mounted) setState(() => _googleBusy = false);
        break;
      case GoogleAuthOutcome.cancelled:
        setState(() => _googleBusy = false);
        showMfToast(context, state.t('googleCancelled'), tone: MfToastTone.info);
        break;
      case GoogleAuthOutcome.notConfigured:
        setState(() => _googleBusy = false);
        showMfToast(context, state.t('googleNotConfigured'), tone: MfToastTone.warning);
        break;
      case GoogleAuthOutcome.failed:
        setState(() => _googleBusy = false);
        showMfToast(context, state.t('googleFailed'), tone: MfToastTone.error);
        break;
    }
  }

  void _changeNumber() {
    _timer?.cancel();
    setState(() {
      _step = _LoginStep.entry;
      _otp.clear();
      _error = null;
      _otpError = false;
      _resendIn = 0;
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t('appName'),
            subtitle: state.t('tagline'),
            accent: RiderColors.primary,
            showBack: false,
            bottomPadding: 16,
            trailing: TextButton(
              onPressed: () => state.setLang(state.isBn ? MfStrings.enCode : MfStrings.bnCode),
              style: TextButton.styleFrom(
                foregroundColor: Colors.white,
                backgroundColor: Colors.white.withValues(alpha: 0.16),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                minimumSize: const Size(44, 40),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.pill)),
              ),
              child: Text(
                state.isBn ? 'EN' : 'বাং',
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
              ),
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(18, 18, 18, 28),
              children: [
                Row(
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(18),
                      child: Image.asset('assets/brand/icon-original.png', width: 56, height: 56, fit: BoxFit.cover),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            state.t(_step == _LoginStep.entry ? 'loginTitle' : 'otpTitle'),
                            style: context.mfText.titleLarge?.copyWith(fontSize: 20, fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            state.t(_step == _LoginStep.entry ? 'loginSub' : (_method == _LoginMethod.phone ? 'otpSentPhone' : 'otpSentEmail')),
                            style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, height: 1.4),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                if (_step == _LoginStep.entry) ..._entrySection(context, state) else ..._otpSection(context, state),
              ],
            ),
          ),
        ],
      ),
    );
  }

  List<Widget> _entrySection(BuildContext context, RiderState state) {
    final isPhone = _method == _LoginMethod.phone;
    return [
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: context.mfSurface,
          borderRadius: BorderRadius.circular(MfRadii.xl),
          border: Border.all(color: context.mfLine, width: 1.1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: MfChip(
                    label: state.t('phoneTab'),
                    icon: Icons.phone_iphone_rounded,
                    selected: isPhone,
                    accent: RiderColors.primary,
                    onTap: () => setState(() {
                      _method = _LoginMethod.phone;
                      _error = null;
                    }),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: MfChip(
                    label: state.t('emailTab'),
                    icon: Icons.alternate_email_rounded,
                    selected: !isPhone,
                    accent: RiderColors.primary,
                    onTap: () => setState(() {
                      _method = _LoginMethod.email;
                      _error = null;
                    }),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (isPhone)
              MfTextField(
                controller: _phone,
                label: state.t('phoneLabel'),
                hint: state.t('phoneHint'),
                prefixIcon: Icons.phone_iphone_rounded,
                keyboardType: TextInputType.phone,
                maxLength: 16,
                inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+\s\-]'))],
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _sendCode(),
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
              )
            else
              MfTextField(
                controller: _email,
                label: state.t('emailLabel'),
                hint: state.t('emailHint'),
                prefixIcon: Icons.alternate_email_rounded,
                keyboardType: TextInputType.emailAddress,
                maxLength: 120,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _sendCode(),
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
              ),
            if (_error != null) ...[
              const SizedBox(height: 6),
              _ErrorNote(text: _error!),
            ],
            const SizedBox(height: 12),
            MfButton(
              label: state.t(isPhone ? 'sendOtp' : 'sendCode'),
              icon: Icons.sms_rounded,
              color: RiderColors.primary,
              loading: _busy,
              onPressed: _busy ? null : () => _sendCode(),
            ),
          ],
        ),
      ),
      const SizedBox(height: 16),
      Row(
        children: [
          const Expanded(child: Divider()),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Text(state.t('orLabel'), style: context.mfText.labelSmall?.copyWith(color: context.mfMuted)),
          ),
          const Expanded(child: Divider()),
        ],
      ),
      const SizedBox(height: 14),
      MfButton(
        label: state.t('googleButton'),
        icon: Icons.g_mobiledata_rounded,
        variant: MfButtonVariant.outline,
        loading: _googleBusy,
        onPressed: _googleBusy || _busy ? null : _google,
      ),
      const SizedBox(height: 18),
      Container(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
        decoration: BoxDecoration(
          color: RiderColors.primary.withValues(alpha: context.isDark ? 0.16 : 0.07),
          borderRadius: BorderRadius.circular(MfRadii.m),
          border: Border.all(color: RiderColors.primary.withValues(alpha: 0.3)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Padding(
              padding: EdgeInsets.only(top: 1),
              child: Icon(Icons.verified_user_rounded, size: 18, color: RiderColors.primary),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                state.t('loginNote'),
                style: context.mfText.bodySmall?.copyWith(fontSize: 12, height: 1.45, color: context.mfInkSoft),
              ),
            ),
          ],
        ),
      ),
    ];
  }

  List<Widget> _otpSection(BuildContext context, RiderState state) {
    return [
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: context.mfSurface,
          borderRadius: BorderRadius.circular(MfRadii.xl),
          border: Border.all(color: context.mfLine, width: 1.1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: context.mfSurface2,
                borderRadius: BorderRadius.circular(MfRadii.m),
              ),
              child: Row(
                children: [
                  Icon(_method == _LoginMethod.phone ? Icons.phone_iphone_rounded : Icons.alternate_email_rounded,
                      size: 18, color: RiderColors.primary),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      digitsFor(state.isBn, _sentTo),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                  ),
                  TextButton(
                    onPressed: _busy ? null : _changeNumber,
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      minimumSize: const Size(40, 34),
                    ),
                    child: Text(state.t('changeNumber'), style: const TextStyle(fontSize: 12)),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            MfTextField(
              controller: _otp,
              label: state.t('codeLabel'),
              hint: state.t('codeHint'),
              prefixIcon: Icons.password_rounded,
              keyboardType: TextInputType.number,
              maxLength: 6,
              autofocus: true,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _verify(),
              onChanged: (_) {
                if (_error != null || _otpError) {
                  setState(() {
                    _error = null;
                    _otpError = false;
                  });
                }
              },
            ),
            if (_error != null) ...[
              const SizedBox(height: 6),
              _ErrorNote(text: _error!),
            ],
            const SizedBox(height: 12),
            MfButton(
              label: state.t('verify'),
              icon: Icons.check_circle_rounded,
              color: RiderColors.primary,
              loading: _busy,
              onPressed: _busy ? null : _verify,
            ),
            const SizedBox(height: 8),
            Center(
              child: TextButton(
                onPressed: _busy || _resendIn > 0 ? null : () => _sendCode(resend: true),
                child: Text(
                  _resendIn > 0
                      ? state.t('resendIn', args: {'s': digitsFor(state.isBn, _resendIn)})
                      : state.t('resend'),
                ),
              ),
            ),
          ],
        ),
      ),
    ];
  }
}

class _ErrorNote extends StatelessWidget {
  const _ErrorNote({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: MfColors.danger.withValues(alpha: context.isDark ? 0.18 : 0.09),
        borderRadius: BorderRadius.circular(MfRadii.m),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Padding(
            padding: EdgeInsets.only(top: 1),
            child: Icon(Icons.error_outline_rounded, size: 17, color: MfColors.danger),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: MfColors.danger, fontWeight: FontWeight.w600, height: 1.35),
            ),
          ),
        ],
      ),
    );
  }
}
