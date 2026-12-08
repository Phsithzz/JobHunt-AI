import 'dart:io' show HttpDate, HttpException;

/// The api's session cookies (`access_token`, `refresh_token`), kept by name.
///
/// A browser does this for the web app. Here [apply] reads the `Set-Cookie` lines of a response
/// with the same rules as `applySetCookies` in `apps/web/src/lib/session.ts`: only the name and
/// value are kept, and `Max-Age<=0` or an `Expires` in the past deletes the cookie.
class CookieJar {
  CookieJar([Map<String, String> cookies = const {}]) : _cookies = {...cookies};

  final Map<String, String> _cookies;

  Map<String, String> get cookies => Map.unmodifiable(_cookies);

  /// The `Cookie` request header, or `null` when there is nothing to send.
  String? get header => _cookies.isEmpty
      ? null
      : _cookies.entries.map((e) => '${e.key}=${e.value}').join('; ');

  /// Applies `Set-Cookie` lines; returns whether any cookie changed.
  bool apply(List<String> setCookieLines, {required DateTime now}) {
    var changed = false;
    for (final line in setCookieLines) {
      final [nameValue, ...attributes] = line.split(';');
      final separator = nameValue.indexOf('=');
      if (separator <= 0) continue;
      final name = nameValue.substring(0, separator).trim();
      if (_isDeletion(attributes, now)) {
        changed = _cookies.remove(name) != null || changed;
      } else {
        final value = nameValue.substring(separator + 1).trim();
        if (_cookies[name] != value) {
          _cookies[name] = value;
          changed = true;
        }
      }
    }
    return changed;
  }

  void clear() => _cookies.clear();

  static bool _isDeletion(List<String> attributes, DateTime now) {
    for (final attribute in attributes) {
      final separator = attribute.indexOf('=');
      if (separator < 0) continue;
      final key = attribute.substring(0, separator).trim().toLowerCase();
      final value = attribute.substring(separator + 1).trim();
      if (key == 'max-age' && (int.tryParse(value) ?? 1) <= 0) return true;
      if (key == 'expires') {
        final expires = _parseDate(value);
        if (expires != null && !expires.isAfter(now)) return true;
      }
    }
    return false;
  }

  static DateTime? _parseDate(String value) {
    try {
      return HttpDate.parse(value);
    } on FormatException {
      return null;
    } on HttpException {
      return null;
    }
  }
}
