import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Where the session cookies live between app launches.
abstract interface class SessionStore {
  Future<Map<String, String>> read();
  Future<void> write(Map<String, String> cookies);
  Future<void> clear();
}

/// Keeps the cookies in the Android Keystore-backed secure storage, as one JSON map.
class SecureSessionStore implements SessionStore {
  SecureSessionStore([
    FlutterSecureStorage storage = const FlutterSecureStorage(),
  ]) : _storage = storage;

  static const _key = 'jobhunt.session';
  final FlutterSecureStorage _storage;

  @override
  Future<Map<String, String>> read() async {
    final saved = await _storage.read(key: _key);
    if (saved == null) return {};
    try {
      return Map<String, String>.from(jsonDecode(saved) as Map);
    } on Object {
      // Unreadable: start signed out rather than crash on launch.
      return {};
    }
  }

  @override
  Future<void> write(Map<String, String> cookies) =>
      _storage.write(key: _key, value: jsonEncode(cookies));

  @override
  Future<void> clear() => _storage.delete(key: _key);
}
