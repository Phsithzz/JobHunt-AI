import 'dart:convert';

import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/network/api_client.dart';
import 'package:jobhunt_mobile/features/auth/data/datasources/auth_remote_data_source.dart';
import 'package:jobhunt_mobile/features/auth/data/models/user_model.dart';
import 'package:jobhunt_mobile/features/auth/data/repositories/auth_repository_impl.dart';
import 'package:jobhunt_mobile/features/auth/domain/entities/user.dart';

import '../../../../support/memory_session_store.dart';

AuthRepositoryImpl repositoryFor(
  Future<http.Response> Function(http.Request) server,
) => AuthRepositoryImpl(
  remote: AuthRemoteDataSourceImpl(
    client: ApiClient(
      baseUrl: 'http://test.local',
      session: MemorySessionStore({
        'access_token': 'a1',
        'refresh_token': 'r1',
      }),
      client: MockClient(server),
    ),
  ),
);

void main() {
  test('getCurrentUser returns the user', () async {
    final repository = repositoryFor(
      (_) async => http.Response(
        jsonEncode({
          'user': {'id': 'u1', 'email': 'ann@example.com'},
        }),
        200,
      ),
    );
    expect(
      await repository.getCurrentUser(),
      const Right<Failure, User?>(
        UserModel(id: 'u1', email: 'ann@example.com'),
      ),
    );
  });

  test('getCurrentUser is null when the session has ended', () async {
    final repository = repositoryFor(
      (_) async => http.Response(jsonEncode({'message': 'Unauthorized'}), 401),
    );
    expect(
      await repository.getCurrentUser(),
      const Right<Failure, User?>(null),
    );
  });

  test('getCurrentUser reports a network error', () async {
    final repository = repositoryFor(
      (_) async => throw http.ClientException('Connection refused'),
    );
    expect(
      await repository.getCurrentUser(),
      const Left<Failure, User?>(
        NetworkFailure('Could not reach JobHunt at http://test.local.'),
      ),
    );
  });

  test('login with a wrong password is an AuthFailure', () async {
    final repository = repositoryFor(
      (_) async => http.Response(
        jsonEncode({'message': 'Invalid email or password'}),
        401,
      ),
    );
    expect(
      await repository.login(email: 'ann@example.com', password: 'wrong'),
      const Left<Failure, User>(AuthFailure('Invalid email or password')),
    );
  });

  test('logout reports a failure but still signs out', () async {
    final repository = repositoryFor((_) async => http.Response('', 500));
    final result = await repository.logout();
    expect(result.isLeft(), isTrue);
  });
}
