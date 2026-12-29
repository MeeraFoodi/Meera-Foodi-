import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme.dart';
import '../tokens.dart';

/// Labeled text field with hint, optional prefix/suffix and an error line.
class MfTextField extends StatelessWidget {
  const MfTextField({
    super.key,
    required this.controller,
    this.label,
    this.hint,
    this.prefixIcon,
    this.suffix,
    this.obscure = false,
    this.keyboardType,
    this.textInputAction,
    this.maxLines = 1,
    this.maxLength,
    this.inputFormatters,
    this.validator,
    this.onChanged,
    this.onSubmitted,
    this.enabled = true,
    this.autofocus = false,
    this.focusNode,
    this.textCapitalization = TextCapitalization.none,
    this.readOnly = false,
    this.onTap,
    this.helper,
  });

  final TextEditingController controller;
  final String? label;
  final String? hint;
  final IconData? prefixIcon;
  final Widget? suffix;
  final bool obscure;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final int maxLines;
  final int? maxLength;
  final List<TextInputFormatter>? inputFormatters;
  final String? Function(String?)? validator;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final bool enabled;
  final bool autofocus;
  final FocusNode? focusNode;
  final TextCapitalization textCapitalization;
  final bool readOnly;
  final VoidCallback? onTap;
  final String? helper;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (label != null)
          Padding(
            padding: const EdgeInsets.only(left: 2, bottom: 6),
            child: Text(
              label!,
              style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, color: context.mfInkSoft, fontWeight: FontWeight.w600),
            ),
          ),
        TextFormField(
          controller: controller,
          focusNode: focusNode,
          enabled: enabled,
          autofocus: autofocus,
          obscureText: obscure,
          keyboardType: keyboardType,
          textInputAction: textInputAction,
          maxLines: obscure ? 1 : maxLines,
          maxLength: maxLength,
          inputFormatters: inputFormatters,
          validator: validator,
          onChanged: onChanged,
          onFieldSubmitted: onSubmitted,
          textCapitalization: textCapitalization,
          readOnly: readOnly,
          onTap: onTap,
          style: context.mfText.bodyLarge?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w500),
          decoration: InputDecoration(
            hintText: hint,
            counterText: '',
            prefixIcon: prefixIcon == null ? null : Icon(prefixIcon, size: 20),
            suffixIcon: suffix,
            errorMaxLines: 3,
            helperText: helper,
            helperMaxLines: 3,
            helperStyle: context.mfText.bodySmall?.copyWith(color: context.mfMuted, fontSize: 12),
          ),
        ),
      ],
    );
  }
}

/// 6-digit OTP input rendered as six rounded boxes over a hidden text field.
class MfOtpInput extends StatefulWidget {
  const MfOtpInput({
    super.key,
    required this.controller,
    this.length = 6,
    this.onChanged,
    this.onCompleted,
    this.autofocus = true,
    this.hasError = false,
  });

  final TextEditingController controller;
  final int length;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onCompleted;
  final bool autofocus;
  final bool hasError;

  @override
  State<MfOtpInput> createState() => _MfOtpInputState();
}

class _MfOtpInputState extends State<MfOtpInput> {
  late final FocusNode _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _focus.addListener(_onFocus);
    widget.controller.addListener(_onText);
  }

  @override
  void dispose() {
    _focus.removeListener(_onFocus);
    widget.controller.removeListener(_onText);
    _focus.dispose();
    super.dispose();
  }

  void _onFocus() => setState(() {});
  void _onText() {
    setState(() {});
    final text = widget.controller.text;
    widget.onChanged?.call(text);
    if (text.length == widget.length) {
      widget.onCompleted?.call(text);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = widget.controller.text;
    final activeIndex = text.length >= widget.length ? widget.length - 1 : text.length;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => _focus.requestFocus(),
      child: Stack(
        children: [
          Positioned.fill(
            child: Opacity(
              opacity: 0.01,
              child: TextField(
                controller: widget.controller,
                focusNode: _focus,
                autofocus: widget.autofocus,
                keyboardType: TextInputType.number,
                maxLength: widget.length,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                showCursor: false,
                enableInteractiveSelection: false,
                decoration: const InputDecoration(counterText: '', border: InputBorder.none),
              ),
            ),
          ),
          Row(
            children: List.generate(widget.length, (i) {
              final filled = i < text.length;
              final isActive = _focus.hasFocus && i == activeIndex;
              final borderColor = widget.hasError
                  ? MfColors.danger
                  : isActive
                      ? context.mfPrimary
                      : filled
                          ? context.mfLineStrong
                          : context.mfLineStrong;
              return Expanded(
                child: Padding(
                  padding: EdgeInsets.only(right: i == widget.length - 1 ? 0 : 8),
                  child: AnimatedContainer(
                    duration: MfDurations.fast,
                    height: 54,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: filled ? (context.isDark ? MfColors.darkSurface3 : context.mfPrimarySoft.withValues(alpha: 0.55)) : context.mfSurface,
                      borderRadius: BorderRadius.circular(MfRadii.m),
                      border: Border.all(color: borderColor, width: isActive ? 1.8 : 1.2),
                      boxShadow: isActive ? [BoxShadow(color: context.mfPrimary.withValues(alpha: 0.16), blurRadius: 10, offset: const Offset(0, 3))] : null,
                    ),
                    child: Text(
                      filled ? text[i] : '',
                      style: context.mfText.headlineMedium?.copyWith(fontSize: 22, color: context.mfInk),
                    ),
                  ),
                ),
              );
            }),
          ),
        ],
      ),
    );
  }
}

/// Search field styled as a pill, used in headers and toolbars.
class MfSearchField extends StatelessWidget {
  const MfSearchField({
    super.key,
    required this.hint,
    this.controller,
    this.onTap,
    this.onChanged,
    this.onSubmitted,
    this.readOnly = false,
    this.autofocus = false,
    this.onClear,
    this.surfaceColor,
    this.trailing,
    this.textInputAction = TextInputAction.search,
  });

  final String hint;
  final TextEditingController? controller;
  final VoidCallback? onTap;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final bool readOnly;
  final bool autofocus;
  final VoidCallback? onClear;
  final Color? surfaceColor;
  final Widget? trailing;
  final TextInputAction textInputAction;

  @override
  Widget build(BuildContext context) {
    final hasText = controller?.text.isNotEmpty ?? false;
    return Container(
      height: 52,
      decoration: BoxDecoration(
        color: surfaceColor ?? context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.pill),
        border: Border.all(color: context.mfLine, width: 1.1),
        boxShadow: MfShadows.card(Theme.of(context).brightness),
      ),
      child: TextField(
        controller: controller,
        readOnly: readOnly,
        autofocus: autofocus,
        onTap: onTap,
        onChanged: onChanged,
        onSubmitted: onSubmitted,
        textInputAction: textInputAction,
        style: context.mfText.bodyLarge?.copyWith(fontSize: 15),
        decoration: InputDecoration(
          hintText: hint,
          filled: false,
          border: InputBorder.none,
          enabledBorder: InputBorder.none,
          focusedBorder: InputBorder.none,
          contentPadding: const EdgeInsets.symmetric(vertical: 14),
          prefixIcon: Padding(
            padding: const EdgeInsets.only(left: 16, right: 10),
            child: Icon(Icons.search_rounded, size: 22, color: context.mfMuted),
          ),
          prefixIconConstraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          suffixIcon: trailing ??
              (hasText && onClear != null
                  ? IconButton(
                      onPressed: onClear,
                      icon: Icon(Icons.close_rounded, size: 20, color: context.mfMuted),
                      tooltip: 'Clear',
                    )
                  : null),
        ),
      ),
    );
  }
}
