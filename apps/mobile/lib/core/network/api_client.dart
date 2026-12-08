import 'dart:async';
import 'dart:convert';
import 'dart:io' show SocketException;

import 'package:http/http.dart' as http;

import '../constants/api_constants.dart';
import 'api_exception.dart';
import 'cookie_jar.dart';
import 'session_store.dart';

/// Every call to the api goes through here.
///
/// It does for the app what the browser and `apps/web/src/lib/api/browser.ts` do for the web app:
/// - keeps the session cookies from `Set-Cookie` and sends them back as a `Cookie` header;
/// - on a 401, refreshes the session once (shared by every request that failed at the same
///   time) and retries;
/// - turns every failure into an [ApiException].
class ApiClient {
  ApiClient({
    required this._baseUrl,
    required this._session,
    http.Client? client,
    this._timeout = const Duration(seconds: 10),
    this._now = DateTime.now,
  }) : _client = client ?? http.Client();

  final String _baseUrl;
  final SessionStore _session;
  final http.Client _client;
  final Duration _timeout;
  final DateTime Function() _now;

  /// A 401 from these is an answer (wrong password, no session), not an expired access token.
  static const _noRefresh = {ApiPaths.login, ApiPaths.refresh, ApiPaths.logout};

  final _expired = StreamController<void>.broadcast();
  Future<CookieJar>? _jar;
  Future<ApiException?>? _refreshing;

  /// Fires when the refresh token is rejected: the user has to sign in again.
  Stream<void> get sessionExpired => _expired.stream;

  /// Sends a request and hands the decoded JSON (`null` for an empty answer) to [parse].
  Future<T> request<T>(
    String method,
    String path, {
    Object? body,
    required T Function(Object? json) parse,
  }) async {
    final jar = await _loadJar();
    var response = await _send(method, path, body);

    if (response.statusCode == 401 &&
        !_noRefresh.contains(path) &&
        jar.cookies.containsKey('refresh_token')) {
      final refreshError = await (_refreshing ??= _refresh().whenComplete(
        () => _refreshing = null,
      ));
      if (refreshError != null) {
        // Only a 401 means the session is gone; a 429 or an outage must not sign the user out.
        if (refreshError.status != 401) throw refreshError;
        throw _errorFrom(response);
      }
      response = await _send(method, path, body);
    }

    if (response.statusCode >= 400) throw _errorFrom(response);
    try {
      return parse(_decode(response));
    } on FormatException {
      throw ApiException(
        ApiErrorKind.invalidResponse,
        'The server sent an unexpected response.',
        status: response.statusCode,
      );
    }
  }

  /// Forgets the session (sign out).
  Future<void> clearSession() async {
    (await _loadJar()).clear();
    await _session.clear();
  }

  Future<CookieJar> _loadJar() =>
      _jar ??= _session.read().then((saved) => CookieJar(saved));

  /// Returns `null` when the session was refreshed, else the refresh's error.
  Future<ApiException?> _refresh() async {
    try {
      final response = await _send('POST', ApiPaths.refresh, null);
      if (response.statusCode < 400) return null;
      final error = _errorFrom(response);
      if (error.status == 401) {
        await clearSession();
        _expired.add(null);
      }
      return error;
    } on ApiException catch (error) {
      return error;
    }
  }

  Future<http.Response> _send(String method, String path, Object? body) async {
    final jar = await _loadJar();
    final request = http.Request(method, Uri.parse('$_baseUrl$path'));
    request.headers['accept'] = 'application/json';
    final cookie = jar.header;
    if (cookie != null) request.headers['cookie'] = cookie;
    if (body != null) {
      request.headers['content-type'] = 'application/json';
      request.body = jsonEncode(body);
    }

    final http.Response response;
    try {
      response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(_timeout);
    } on TimeoutException {
      throw const ApiException(
        ApiErrorKind.timeout,
        'The server took too long to answer.',
      );
    } on http.ClientException {
      throw _unreachable();
    } on SocketException {
      throw _unreachable();
    }

    final setCookies = response.headersSplitValues['set-cookie'] ?? const [];
    if (jar.apply(setCookies, now: _now())) await _session.write(jar.cookies);
    return response;
  }

  ApiException _unreachable() => ApiException(
    ApiErrorKind.network,
    'Could not reach JobHunt at $_baseUrl.',
  );

  ApiException _errorFrom(http.Response response) {
    Object? body;
    try {
      body = _decode(response);
    } on FormatException {
      body = null; // a proxy's HTML or plain-text error page
    }
    return ApiException(
      ApiErrorKind.http,
      messageFrom(body, response.statusCode),
      status: response.statusCode,
    );
  }

  /// Decodes the bytes as UTF-8: `response.body` would fall back to Latin-1 when the
  /// content type has no charset, and Thai text would come out garbled.
  static Object? _decode(http.Response response) {
    if (response.bodyBytes.isEmpty) return null;
    return jsonDecode(utf8.decode(response.bodyBytes));
  }
}
