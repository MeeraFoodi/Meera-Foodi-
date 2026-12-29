import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'core/api.dart';
import 'core/app_state.dart';
import 'core/catalog.dart';
import 'core/images.dart';
import 'core/push.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(statusBarColor: Colors.transparent),
  );
  final prefs = await SharedPreferences.getInstance();
  final catalog = await MfCatalog.load();
  final images = await MfImages.load();
  final state = AppState(prefs: prefs, catalog: catalog, api: MeeraApi(), images: images);
  runApp(MeeraApp(state: state));
  // Firebase push is optional and must never delay or block startup.
  unawaited(MfPush.init().then((ok) async {
    if (!ok) return;
    await state.registerPush();
    MfPush.onTokenRefresh((_) => state.registerPush());
  }));
}
