import 'package:jobhunt_mobile/core/network/session_store.dart';

/// A [SessionStore] in memory, so tests can see what the app would have saved.
class MemorySessionStore implements SessionStore {
  MemorySessionStore([Map<String, String> saved = const {}])
    : saved = {...saved};

  Map<String, String> saved;

  @override
  Future<Map<String, String>> read() async => {...saved};

  @override
  Future<void> write(Map<String, String> cookies) async => saved = {...cookies};

  @override
  Future<void> clear() async => saved = {};
}
