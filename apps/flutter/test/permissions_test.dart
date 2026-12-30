import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:meera_customer/core/api.dart';
import 'package:meera_customer/core/app_state.dart';
import 'package:meera_customer/core/catalog.dart';
import 'package:meera_customer/core/images.dart';
import 'package:meera_customer/core/permissions.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('permission bridge reads native status and routes permission actions', () async {
    const channel = MethodChannel('xyz.meerafoodi.app/permissions');
    final calls = <String>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      calls.add(call.method);
      switch (call.method) {
        case 'status':
          return {
            'notifications': false,
            'fineLocation': true,
            'coarseLocation': false,
            'canInstall': false,
          };
        case 'requestNotifications':
          return true;
        case 'openAppSettings':
        case 'openNotificationSettings':
        case 'openLocationSettings':
        case 'openInstallSettings':
          return true;
      }
      return null;
    });
    addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null));

    final st = await MfPermissions.status();
    expect(st.notifications, isFalse);
    expect(st.foregroundLocation, isTrue);
    expect(st.canInstall, isFalse);
    expect(await MfPermissions.requestNotifications(), isTrue);
    expect(await MfPermissions.openAppSettings(), isTrue);
    expect(await MfPermissions.openNotificationSettings(), isTrue);
    expect(await MfPermissions.openLocationSettings(), isTrue);
    expect(await MfPermissions.openInstallSettings(), isTrue);
    expect(calls, [
      'status',
      'requestNotifications',
      'openAppSettings',
      'openNotificationSettings',
      'openLocationSettings',
      'openInstallSettings',
    ]);

    // Missing fields fall back to granted so tests/desktop never fake a prompt.
    final fallback = MfPermissionStatus.fromMap(const <Object?, Object?>{});
    expect(fallback, MfPermissionStatus.allGranted);
    final parsed = MfPermissionStatus.fromMap(const {'notifications': false});
    expect(parsed.foregroundLocation, isTrue);
    expect(parsed.notifications, isFalse);
  });

  test('first-launch notification prompt runs once and never blocks the app', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final catalog = MfCatalog.fromJson(jsonDecode(File('assets/data/catalog.json').readAsStringSync()) as Map<String, dynamic>);
    final images = MfImages.fromJson(jsonDecode(File('assets/data/images.json').readAsStringSync()) as Map<String, dynamic>);
    final state = AppState(prefs: prefs, catalog: catalog, api: MeeraApi(), images: images);

    const channel = MethodChannel('xyz.meerafoodi.app/permissions');
    var notifications = false;
    var requests = 0;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      if (call.method == 'status') {
        return {
          'notifications': notifications,
          'fineLocation': false,
          'coarseLocation': false,
          'canInstall': true,
        };
      }
      if (call.method == 'requestNotifications') {
        requests++;
        notifications = true;
        return true;
      }
      return false;
    });
    addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null));

    await state.ensureNotificationPermissionOnLaunch();
    expect(requests, 1);
    expect(state.permissionStatus.notifications, isTrue);
    expect(state.notificationPromptAsked, isTrue);

    // Second launch/resume never prompts again automatically.
    await state.ensureNotificationPermissionOnLaunch();
    expect(requests, 1);

    // Returning from settings picks up a revoked permission without prompting.
    notifications = false;
    await state.handleAppResume();
    expect(state.permissionStatus.notifications, isFalse);
    expect(requests, 1);
  });
}
