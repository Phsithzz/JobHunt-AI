import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:jobhunt_mobile/core/network/api_client.dart';
import 'package:jobhunt_mobile/core/network/api_exception.dart';

import '../../support/memory_session_store.dart';

const access =
    'access_token=jwt.a.b; Max-Age=900; Path=/; Expires=Tue, 08 Dec 2026 12:49:56 GMT; HttpOnly; SameSite=Lax';
const refresh =
    'refresh_token=r2; Max-Age=604800; Path=/; Expires=Tue, 15 Dec 2026 12:34:56 GMT; HttpOnly; SameSite=Lax';
const clearAccess =
    'access_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax';
const clearRefresh =
    'refresh_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax';
const signedIn = {'access_token': 'a1', 'refresh_token': 'r1'};

http.Response json(
  Object? body,
  int status, {
  Map<String, String> headers = const {},
}) => http.Response.bytes(
  utf8.encode(jsonEncode(body)),
  status,
  headers: {'content-type': 'application/json; charset=utf-8', ...headers},
);

/// An [ApiClient] over a fake server, recording every request it sends.
class Harness {
  Harness(
    Future<http.Response> Function(http.Request request) server, {
    Map<String, String> saved = const {},
    Duration timeout = const Duration(seconds: 10),
  }) : store = MemorySessionStore(saved) {
    api = ApiClient(
      baseUrl: 'http://test.local',
      session: store,
      client: MockClient((request) {
        requests.add(request);
        return server(request);
      }),
      timeout: timeout,
      now: () => DateTime.utc(2026, 12, 8, 12, 34, 56),
    );
    api.sessionExpired.listen((_) => expiredCount++);
  }

  final MemorySessionStore store;
  late final ApiClient api;
  final requests = <http.Request>[];
  var expiredCount = 0;

  List<String> get paths => [for (final r in requests) r.url.path];

  Future<Object?> get(String path) =>
      api.request('GET', path, parse: (json) => json);
}

Matcher apiError(ApiErrorKind kind, String message, {int status = 0}) =>
    isA<ApiException>()
        .having((e) => e.kind, 'kind', kind)
        .having((e) => e.message, 'message', message)
        .having((e) => e.status, 'status', status);

void main() {
  test('sends the saved cookies and saves the new ones', () async {
    final h = Harness(
      (_) async => json([], 200, headers: {'set-cookie': '$access, $refresh'}),
      saved: signedIn,
    );
    await h.get('/api/jobs');
    expect(h.requests.single.url.toString(), 'http://test.local/api/jobs');
    expect(
      h.requests.single.headers['cookie'],
      'access_token=a1; refresh_token=r1',
    );
    expect(h.requests.single.headers['accept'], 'application/json');
    expect(h.store.saved, {'access_token': 'jwt.a.b', 'refresh_token': 'r2'});
  });

  test('a 401 refreshes once and retries', () async {
    var jobsCalls = 0;
    final h = Harness((request) async {
      if (request.url.path == '/api/auth/refresh') {
        return json(
          {'ok': true},
          200,
          headers: {'set-cookie': '$access, $refresh'},
        );
      }
      return jobsCalls++ == 0
          ? json({'message': 'Unauthorized'}, 401)
          : json(['ok'], 200);
    }, saved: signedIn);
    expect(await h.get('/api/jobs'), ['ok']);
    expect(h.paths, ['/api/jobs', '/api/auth/refresh', '/api/jobs']);
    expect(h.requests[1].method, 'POST');
    expect(
      h.requests[2].headers['cookie'],
      'access_token=jwt.a.b; refresh_token=r2',
    );
  });

  test('two 401s at once share one refresh', () async {
    final h = Harness((request) async {
      if (request.url.path == '/api/auth/refresh') {
        await Future<void>.delayed(const Duration(milliseconds: 5));
        return json({}, 200, headers: {'set-cookie': '$access, $refresh'});
      }
      return request.headers['cookie']!.contains('jwt.a.b')
          ? json(['ok'], 200)
          : json({'message': 'Unauthorized'}, 401);
    }, saved: signedIn);
    final results = await Future.wait([
      h.get('/api/jobs'),
      h.get('/api/facts'),
    ]);
    expect(results, [
      ['ok'],
      ['ok'],
    ]);
    expect(h.paths.where((p) => p == '/api/auth/refresh'), hasLength(1));
  });

  test('refreshes for /api/auth/me', () async {
    var meCalls = 0;
    final h = Harness((request) async {
      if (request.url.path == '/api/auth/refresh') {
        return json({}, 200, headers: {'set-cookie': '$access, $refresh'});
      }
      return meCalls++ == 0
          ? json({'message': 'Unauthorized'}, 401)
          : json({
              'user': {'id': 'u1', 'email': 'ann@example.com'},
            }, 200);
    }, saved: signedIn);
    expect(await h.get('/api/auth/me'), {
      'user': {'id': 'u1', 'email': 'ann@example.com'},
    });
    expect(h.paths, ['/api/auth/me', '/api/auth/refresh', '/api/auth/me']);
  });

  test('no refresh cookie, no refresh', () async {
    final h = Harness((_) async => json({'message': 'Unauthorized'}, 401));
    await expectLater(
      h.get('/api/auth/me'),
      throwsA(apiError(ApiErrorKind.http, 'Unauthorized', status: 401)),
    );
    expect(h.paths, ['/api/auth/me']);
    expect(h.expiredCount, 0);
  });

  test('a 401 from login is an answer, not an expired session', () async {
    final h = Harness(
      (_) async => json({'message': 'Invalid email or password'}, 401),
      saved: signedIn,
    );
    await expectLater(
      h.api.request(
        'POST',
        '/api/auth/login',
        body: {'email': 'ann@example.com', 'password': 'wrong'},
        parse: (json) => json,
      ),
      throwsA(
        apiError(ApiErrorKind.http, 'Invalid email or password', status: 401),
      ),
    );
    expect(h.paths, ['/api/auth/login']);
    expect(h.expiredCount, 0);
  });

  test('a refresh 401 ends the session', () async {
    final h = Harness((request) async {
      if (request.url.path == '/api/auth/refresh') {
        return json(
          {'message': 'Session expired'},
          401,
          headers: {'set-cookie': '$clearAccess, $clearRefresh'},
        );
      }
      return json({'message': 'Unauthorized'}, 401);
    }, saved: signedIn);
    await expectLater(
      h.get('/api/jobs'),
      throwsA(apiError(ApiErrorKind.http, 'Unauthorized', status: 401)),
    );
    await Future<void>.delayed(Duration.zero);
    expect(h.expiredCount, 1);
    expect(h.store.saved, isEmpty);
    expect(h.paths, ['/api/jobs', '/api/auth/refresh']);
  });

  test('a refresh 429 keeps the session', () async {
    final h = Harness((request) async {
      if (request.url.path == '/api/auth/refresh') {
        return json({'message': 'Too Many Requests'}, 429);
      }
      return json({'message': 'Unauthorized'}, 401);
    }, saved: signedIn);
    await expectLater(
      h.get('/api/jobs'),
      throwsA(apiError(ApiErrorKind.http, 'Too Many Requests', status: 429)),
    );
    await Future<void>.delayed(Duration.zero);
    expect(h.expiredCount, 0);
    expect(h.store.saved, signedIn);
  });

  test('no connection keeps the session', () async {
    final h = Harness(
      (_) async => throw http.ClientException('Connection refused'),
      saved: signedIn,
    );
    await expectLater(
      h.get('/api/auth/me'),
      throwsA(
        apiError(
          ApiErrorKind.network,
          'Could not reach JobHunt at http://test.local.',
        ),
      ),
    );
    expect(h.store.saved, signedIn);
    expect(h.expiredCount, 0);
  });

  test('a slow answer times out', () async {
    final h = Harness((_) async {
      await Future<void>.delayed(const Duration(milliseconds: 50));
      return json([], 200);
    }, timeout: const Duration(milliseconds: 10));
    await expectLater(
      h.get('/api/jobs'),
      throwsA(
        apiError(ApiErrorKind.timeout, 'The server took too long to answer.'),
      ),
    );
  });

  test('takes the first message of a validation error', () async {
    final h = Harness(
      (_) async => json({
        'message': ['title: Too long', 'x'],
      }, 400),
    );
    await expectLater(
      h.get('/api/jobs'),
      throwsA(apiError(ApiErrorKind.http, 'title: Too long', status: 400)),
    );
  });

  test('a 5xx without a message', () async {
    final h = Harness((_) async => http.Response('Bad Gateway', 502));
    await expectLater(
      h.get('/api/jobs'),
      throwsA(
        apiError(
          ApiErrorKind.http,
          'The server is not responding. Please try again.',
          status: 502,
        ),
      ),
    );
  });

  test('a 4xx without a message', () async {
    final h = Harness((_) async => http.Response('', 418));
    await expectLater(
      h.get('/api/jobs'),
      throwsA(apiError(ApiErrorKind.http, 'Request failed (418)', status: 418)),
    );
  });

  test('decodes UTF-8 whatever the content type says', () async {
    final h = Harness(
      (_) async => http.Response.bytes(
        utf8.encode('{"title":"นักพัฒนา Flutter"}'),
        200,
        headers: {'content-type': 'application/json'},
      ),
    );
    expect(await h.get('/api/jobs/1'), {'title': 'นักพัฒนา Flutter'});
  });

  test('a parse error is an invalid response', () async {
    final h = Harness((_) async => json([], 200));
    await expectLater(
      h.api.request<Object?>(
        'GET',
        '/api/jobs',
        parse: (_) => throw const FormatException('x'),
      ),
      throwsA(
        apiError(
          ApiErrorKind.invalidResponse,
          'The server sent an unexpected response.',
          status: 200,
        ),
      ),
    );
  });

  test('a 204 passes null to parse', () async {
    final h = Harness((_) async => http.Response('', 204));
    Object? seen = 'not called';
    await h.api.request(
      'POST',
      '/api/auth/logout',
      parse: (json) => seen = json,
    );
    expect(seen, isNull);
  });

  test('sends a JSON body', () async {
    final h = Harness((_) async => json({}, 200));
    await h.api.request(
      'PATCH',
      '/api/jobs/1',
      body: {'status': 'APPLIED'},
      parse: (json) => json,
    );
    final request = h.requests.single;
    expect(request.method, 'PATCH');
    expect(request.headers['content-type'], startsWith('application/json'));
    expect(request.body, '{"status":"APPLIED"}');
  });

  test('clearSession forgets the cookies', () async {
    final h = Harness((_) async => json({}, 200), saved: signedIn);
    await h.api.clearSession();
    await h.get('/api/jobs');
    expect(h.store.saved, isEmpty);
    expect(h.requests.single.headers['cookie'], isNull);
  });
}
