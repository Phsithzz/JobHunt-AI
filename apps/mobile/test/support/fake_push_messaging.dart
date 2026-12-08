import 'dart:async';

import 'package:jobhunt_mobile/core/push/push_messaging.dart';

/// Stands in for Firebase: tests set what the phone would answer and drive the streams.
class FakePushMessaging implements PushMessaging {
  /// false: the app was built without google-services.json.
  bool available = true;
  bool granted = true;

  /// The id [register] hands out.
  String fid = 'fid-a';
  String? _current;
  bool unregistered = false;

  /// Thrown by [unregister], as FCM does when the phone is offline.
  Object? unregisterError;
  int permissionRequests = 0;
  int registrations = 0;

  final changes = StreamController<String>.broadcast();
  final notices = StreamController<PushNotice>.broadcast();
  final opened = StreamController<String>.broadcast();

  @override
  Future<bool> start() async => available;

  @override
  Future<bool> requestPermission() async {
    permissionRequests++;
    return granted;
  }

  @override
  Future<String?> register() async {
    if (!available) return null;
    registrations++;
    unregistered = false;
    return _current = fid;
  }

  @override
  String? get currentId => _current;

  @override
  Stream<String> get idChanges => changes.stream;

  @override
  Stream<PushNotice> get foregroundNotices => notices.stream;

  @override
  Stream<String> get openedJobs => opened.stream;

  @override
  Future<void> unregister() async {
    if (unregisterError case final error?) throw error;
    unregistered = true;
    _current = null;
  }
}
