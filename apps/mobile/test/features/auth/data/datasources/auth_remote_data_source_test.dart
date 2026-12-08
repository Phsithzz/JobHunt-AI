import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:jobhunt_mobile/core/network/api_client.dart';
import 'package:jobhunt_mobile/core/network/api_exception.dart';
import 'package:jobhunt_mobile/features/auth/data/datasources/auth_remote_data_source.dart';
import 'package:jobhunt_mobile/features/auth/data/models/user_model.dart';

import '../../../../support/memory_session_store.dart';

const userJson = {
  'user': {'id': 'u1', 'email': 'ann@example.com'},
};

void main() {
  late List<http.Request> requests;
  late MemorySessionStore store;

  AuthRemoteDataSourceImpl remote(http.Response Function(http.Request) server) {
    return AuthRemoteDataSourceImpl(
      client: ApiClient(
        baseUrl: 'http://test.local',
        session: store,
        client: MockClient((request) async {
          requests.add(request);
          return server(request);
        }),
      ),
    );
  }

  setUp(() {
    requests = [];
    store = MemorySessionStore({'access_token': 'a1', 'refresh_token': 'r1'});
  });

  test('login posts the email and password and returns the user', () async {
    final user = await remote(
      (_) => http.Response(jsonEncode(userJson), 200),
    ).login(email: 'ann@example.com', password: 'secret12');
    expect(requests.single.method, 'POST');
    expect(requests.single.url.path, '/api/auth/login');
    expect(jsonDecode(requests.single.body), {
      'email': 'ann@example.com',
      'password': 'secret12',
    });
    expect(user, const UserModel(id: 'u1', email: 'ann@example.com'));
  });

  test('getMe reads GET /api/auth/me', () async {
    final user = await remote(
      (_) => http.Response(jsonEncode(userJson), 200),
    ).getMe();
    expect(requests.single.url.path, '/api/auth/me');
    expect(user.email, 'ann@example.com');
  });

  test('logout clears the session even when the api fails', () async {
    await expectLater(
      remote((_) => http.Response('', 500)).logout(),
      throwsA(isA<ApiException>()),
    );
    expect(requests.single.url.path, '/api/auth/logout');
    expect(store.saved, isEmpty);
  });

  test('a user answer of the wrong shape is rejected', () async {
    await expectLater(
      remote((_) => http.Response(jsonEncode({'id': 'u1'}), 200)).getMe(),
      throwsA(
        isA<ApiException>().having(
          (e) => e.kind,
          'kind',
          ApiErrorKind.invalidResponse,
        ),
      ),
    );
  });
}
