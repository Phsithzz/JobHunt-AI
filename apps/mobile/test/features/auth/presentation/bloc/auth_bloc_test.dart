import 'dart:async';

import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/features/auth/domain/entities/user.dart';
import 'package:jobhunt_mobile/features/auth/domain/repositories/auth_repository.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/get_current_user.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/login.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/logout.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/watch_session_expired.dart';
import 'package:jobhunt_mobile/features/auth/presentation/bloc/auth_bloc.dart';
import 'package:jobhunt_mobile/features/notifications/domain/usecases/unregister_this_device.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fake_push_messaging.dart';
import '../../../../support/mocks.dart' show MockDevicesRepository;

class MockAuthRepository extends Mock implements AuthRepository {}

const user = User(id: 'u1', email: 'ann@example.com');

void main() {
  late MockAuthRepository repository;
  late StreamController<void> expired;
  late MockDevicesRepository devices;
  late FakePushMessaging push;

  AuthBloc build() => AuthBloc(
    getCurrentUser: GetCurrentUser(repository),
    login: Login(repository),
    logout: Logout(repository),
    watchSessionExpired: WatchSessionExpired(repository),
    unregisterDevice: UnregisterThisDevice(
      messaging: push,
      repository: devices,
    ),
  );

  void currentUserIs(Either<Failure, User?> result) =>
      when(() => repository.getCurrentUser()).thenAnswer((_) async => result);

  setUp(() {
    repository = MockAuthRepository();
    expired = StreamController<void>.broadcast();
    when(() => repository.sessionExpired).thenAnswer((_) => expired.stream);
    devices = MockDevicesRepository();
    push = FakePushMessaging();
    when(
      () => devices.unregister(any()),
    ).thenAnswer((_) async => const Right(null));
  });

  tearDown(() => expired.close());

  test('starts unknown', () {
    expect(build().state, const AuthState());
  });

  group('AuthStarted', () {
    blocTest<AuthBloc, AuthState>(
      'a saved session signs in',
      setUp: () => currentUserIs(const Right(user)),
      build: build,
      act: (bloc) => bloc.add(const AuthStarted()),
      expect: () => [
        const AuthState(status: AuthStatus.authenticated, user: user),
      ],
    );

    blocTest<AuthBloc, AuthState>(
      'no session shows the sign-in page',
      setUp: () => currentUserIs(const Right(null)),
      build: build,
      act: (bloc) => bloc.add(const AuthStarted()),
      expect: () => [const AuthState(status: AuthStatus.unauthenticated)],
    );

    blocTest<AuthBloc, AuthState>(
      'no connection is offline, with the reason',
      setUp: () => currentUserIs(
        const Left(
          NetworkFailure('Could not reach JobHunt at http://test.local.'),
        ),
      ),
      build: build,
      act: (bloc) => bloc.add(const AuthStarted()),
      expect: () => [
        const AuthState(
          status: AuthStatus.offline,
          error: 'Could not reach JobHunt at http://test.local.',
        ),
      ],
    );

    blocTest<AuthBloc, AuthState>(
      'a 429 says nothing about the session: offline',
      setUp: () => currentUserIs(const Left(RateLimitFailure())),
      build: build,
      act: (bloc) => bloc.add(const AuthStarted()),
      expect: () => [
        const AuthState(
          status: AuthStatus.offline,
          error: 'Too many attempts. Try again in a minute.',
        ),
      ],
    );

    blocTest<AuthBloc, AuthState>(
      'a 503 is offline',
      setUp: () =>
          currentUserIs(const Left(ServerFailure('Down', statusCode: 503))),
      build: build,
      act: (bloc) => bloc.add(const AuthStarted()),
      expect: () => [
        const AuthState(status: AuthStatus.offline, error: 'Down'),
      ],
    );

    blocTest<AuthBloc, AuthState>(
      'a 400 shows the sign-in page',
      setUp: () =>
          currentUserIs(const Left(ServerFailure('Bad', statusCode: 400))),
      build: build,
      act: (bloc) => bloc.add(const AuthStarted()),
      expect: () => [const AuthState(status: AuthStatus.unauthenticated)],
    );

    blocTest<AuthBloc, AuthState>(
      'trying again from offline shows the check in progress',
      setUp: () => currentUserIs(const Right(user)),
      build: build,
      seed: () => const AuthState(status: AuthStatus.offline, error: 'x'),
      act: (bloc) => bloc.add(const AuthStarted()),
      expect: () => [
        const AuthState(),
        const AuthState(status: AuthStatus.authenticated, user: user),
      ],
    );
  });

  group('AuthLoginRequested', () {
    blocTest<AuthBloc, AuthState>(
      'signs in',
      setUp: () => when(
        () => repository.login(email: 'ann@example.com', password: 'secret12'),
      ).thenAnswer((_) async => const Right(user)),
      build: build,
      seed: () => const AuthState(status: AuthStatus.unauthenticated),
      act: (bloc) => bloc.add(
        const AuthLoginRequested(
          email: 'ann@example.com',
          password: 'secret12',
        ),
      ),
      expect: () => [
        const AuthState(status: AuthStatus.unauthenticated, submitting: true),
        const AuthState(status: AuthStatus.authenticated, user: user),
      ],
    );

    blocTest<AuthBloc, AuthState>(
      'a wrong password shows the api message',
      setUp: () =>
          when(
            () => repository.login(email: 'ann@example.com', password: 'wrong'),
          ).thenAnswer(
            (_) async => const Left(AuthFailure('Invalid email or password')),
          ),
      build: build,
      seed: () => const AuthState(
        status: AuthStatus.unauthenticated,
        error: 'Your session ended. Sign in again.',
      ),
      act: (bloc) => bloc.add(
        const AuthLoginRequested(email: 'ann@example.com', password: 'wrong'),
      ),
      expect: () => [
        const AuthState(status: AuthStatus.unauthenticated, submitting: true),
        const AuthState(
          status: AuthStatus.unauthenticated,
          error: 'Invalid email or password',
        ),
      ],
    );
  });

  blocTest<AuthBloc, AuthState>(
    'sign out unregisters the phone first',
    setUp: () async {
      await push.register(); // registered after sign-in
      when(
        () => repository.logout(),
      ).thenAnswer((_) async => const Right(null));
    },
    build: build,
    act: (bloc) => bloc.add(const AuthLogoutRequested()),
    expect: () => [const AuthState(status: AuthStatus.unauthenticated)],
    verify: (_) {
      verifyInOrder([
        () => devices.unregister('fid-a'),
        () => repository.logout(),
      ]);
      expect(push.unregistered, isTrue);
    },
  );

  blocTest<AuthBloc, AuthState>(
    'AuthLogoutRequested signs out even when the api fails',
    setUp: () => when(() => repository.logout()).thenAnswer(
      (_) async => const Left(ServerFailure('Down', statusCode: 500)),
    ),
    build: build,
    seed: () => const AuthState(status: AuthStatus.authenticated, user: user),
    act: (bloc) => bloc.add(const AuthLogoutRequested()),
    expect: () => [const AuthState(status: AuthStatus.unauthenticated)],
  );

  blocTest<AuthBloc, AuthState>(
    'an ended session signs out with a reason',
    build: build,
    seed: () => const AuthState(status: AuthStatus.authenticated, user: user),
    act: (_) => expired.add(null),
    expect: () => [
      const AuthState(
        status: AuthStatus.unauthenticated,
        error: 'Your session ended. Sign in again.',
      ),
    ],
  );
}
