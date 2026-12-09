import 'dart:async';

import 'package:firebase_app_installations/firebase_app_installations.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'push_messaging.dart';

/// [PushMessaging] through Firebase. Thin on purpose: the logic around it is tested with a fake.
class FirebasePushMessaging implements PushMessaging {
  bool _started = false;
  String? _currentId;
  final _opened = StreamController<String>.broadcast();

  FirebaseMessaging get _messaging => FirebaseMessaging.instance;

  @override
  Future<bool> start() async {
    if (_started) return true;
    try {
      await Firebase.initializeApp();
    } on Object catch (error) {
      // No google-services.json in this build (see README): run without push.
      debugPrint('Push is off: $error');
      return false;
    }
    _started = true;
    FirebaseMessaging.onMessageOpenedApp.listen(_openJob);
    final launchedBy = await _messaging.getInitialMessage();
    if (launchedBy != null) {
      // After start() returns, so a listener added by then sees it.
      scheduleMicrotask(() => _openJob(launchedBy));
    }
    return true;
  }

  void _openJob(RemoteMessage message) {
    final jobId = message.data['jobId'];
    if (jobId is String && jobId.isNotEmpty) _opened.add(jobId);
  }

  @override
  Future<bool> requestPermission() async {
    if (!_started) return false;
    final settings = await _messaging.requestPermission();
    return settings.authorizationStatus == AuthorizationStatus.authorized ||
        settings.authorizationStatus == AuthorizationStatus.provisional;
  }

  @override
  Future<String?> register() async {
    if (!_started) return null;
    await _messaging.register();
    // The FID FCM sends to; onRegistered also carries it, but reading it here does not depend
    // on when that event fires.
    return _currentId = await FirebaseInstallations.instance.getId();
  }

  @override
  String? get currentId => _currentId;

  @override
  Stream<String> get idChanges => _started
      ? _messaging.onRegistered.where((id) => id != _currentId).map((id) {
          _currentId = id;
          return id;
        })
      : const Stream.empty();

  @override
  Stream<PushNotice> get foregroundNotices => _started
      ? FirebaseMessaging.onMessage.map(
          (message) => PushNotice(
            title: message.notification?.title ?? 'JobHunt AI',
            body: message.notification?.body ?? '',
            jobId: message.data['jobId'] as String?,
          ),
        )
      : const Stream.empty();

  @override
  Stream<String> get openedJobs => _opened.stream;

  @override
  Future<void> unregister() async {
    if (_started) await _messaging.unregister();
    _currentId = null;
  }
}
