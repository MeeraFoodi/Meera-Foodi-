import 'package:flutter/material.dart';

import '../tokens.dart';

enum MfToastTone { info, success, warning, error }

/// Floating toast built on the messenger so it survives route rebuilds.
void showMfToast(
  BuildContext context,
  String message, {
  MfToastTone tone = MfToastTone.info,
  IconData? icon,
}) {
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (messenger == null) return;
  final (Color bg, IconData defIcon) = switch (tone) {
    MfToastTone.info => (MfColors.inkStrong, Icons.info_rounded),
    MfToastTone.success => (MfColors.success, Icons.check_circle_rounded),
    MfToastTone.warning => (const Color(0xFFB45309), Icons.warning_amber_rounded),
    MfToastTone.error => (MfColors.danger, Icons.error_rounded),
  };
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        backgroundColor: bg,
        duration: const Duration(milliseconds: 2400),
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 18),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(MfRadii.m)),
        content: Row(
          children: [
            Icon(icon ?? defIcon, color: Colors.white, size: 20),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: const TextStyle(
                  fontFamily: 'HindSiliguri',
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: Colors.white,
                  height: 1.35,
                ),
              ),
            ),
          ],
        ),
      ),
    );
}
