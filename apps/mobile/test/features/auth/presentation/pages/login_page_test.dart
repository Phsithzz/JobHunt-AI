import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/features/auth/domain/entities/user.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/get_current_user.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/login.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/logout.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/watch_session_expired.dart';
import 'package:jobhunt_mobile/features/auth/presentation/bloc/auth_bloc.dart';
import 'package:jobhunt_mobile/features/auth/presentation/pages/login_page.dart';
import 'package:jobhunt_mobile/features/notifications/domain/usecases/unregister_this_device.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fake_push_messaging.dart';
import '../../../../support/mocks.dart';

const user = User(id: 'u1', email: 'ann@example.com');

void main() {
  late MockAuthRepository repository;
  late AuthBloc bloc;

  setUp(() {
    repository = MockAuthRepository();
    when(
      () => repository.sessionExpired,
    ).thenAnswer((_) => const Stream.empty());
  });

  tearDown(() => bloc.close());

  // The bloc is made inside the test, so its events run in the test's fake-async zone and
  // `pump` sees them.
  Future<void> show(WidgetTester tester) {
    bloc = AuthBloc(
      getCurrentUser: GetCurrentUser(repository),
      login: Login(repository),
      logout: Logout(repository),
      watchSessionExpired: WatchSessionExpired(repository),
      unregisterDevice: UnregisterThisDevice(
        messaging: FakePushMessaging(),
        repository: MockDevicesRepository(),
      ),
    );
    return tester.pumpWidget(
      MaterialApp(
        home: BlocProvider.value(value: bloc, child: const LoginView()),
      ),
    );
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);
  final button = find.byType(FilledButton);

  testWidgets('checks the fields before calling the api', (tester) async {
    await show(tester);
    await tester.tap(button);
    await tester.pump();
    expect(find.text('Enter a valid email address'), findsOneWidget);
    expect(find.text('Enter your password'), findsOneWidget);
    verifyNever(
      () => repository.login(
        email: any(named: 'email'),
        password: any(named: 'password'),
      ),
    );
  });

  testWidgets('signs in with the normalised email', (tester) async {
    final answer = Completer<Either<Failure, User>>();
    when(
      () => repository.login(email: 'ann@example.com', password: 'secret12'),
    ).thenAnswer((_) => answer.future);
    await show(tester);

    await tester.enterText(field('Email'), ' Ann@Example.com ');
    await tester.enterText(field('Password'), 'secret12');
    await tester.tap(button);
    await tester.pumpAndSettle();

    expect(find.text('Signing in…'), findsOneWidget);
    expect(tester.widget<FilledButton>(button).onPressed, isNull);
    verify(
      () => repository.login(email: 'ann@example.com', password: 'secret12'),
    ).called(1);

    answer.complete(const Right(user));
    await tester.pumpAndSettle();
    expect(bloc.state.status, AuthStatus.authenticated);
  });

  testWidgets('shows the api message when sign-in fails', (tester) async {
    when(
      () => repository.login(email: 'ann@example.com', password: 'wrong'),
    ).thenAnswer(
      (_) async => const Left(AuthFailure('Invalid email or password')),
    );
    await show(tester);
    await tester.enterText(field('Email'), 'ann@example.com');
    await tester.enterText(field('Password'), 'wrong');
    await tester.tap(button);
    await tester.pumpAndSettle();
    expect(find.text('Invalid email or password'), findsOneWidget);
    expect(find.text('Sign in'), findsNWidgets(2)); // title and button again
  });

  testWidgets('says why the session ended', (tester) async {
    await show(tester);
    bloc.emit(
      const AuthState(
        status: AuthStatus.unauthenticated,
        error: 'Your session ended. Sign in again.',
      ),
    );
    await tester.pump();
    expect(find.text('Your session ended. Sign in again.'), findsOneWidget);
  });

  testWidgets('points to the web app to create an account', (tester) async {
    await show(tester);
    expect(
      find.text('No account yet? Create one in the web app.'),
      findsOneWidget,
    );
  });
}
