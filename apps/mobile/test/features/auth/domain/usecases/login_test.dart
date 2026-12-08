import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/features/auth/domain/entities/user.dart';
import 'package:jobhunt_mobile/features/auth/domain/repositories/auth_repository.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/login.dart';
import 'package:mocktail/mocktail.dart';

class MockAuthRepository extends Mock implements AuthRepository {}

void main() {
  test('trims and lower-cases the email before signing in', () async {
    final repository = MockAuthRepository();
    const user = User(id: 'u1', email: 'ann@example.com');
    when(
      () => repository.login(
        email: any(named: 'email'),
        password: any(named: 'password'),
      ),
    ).thenAnswer((_) async => const Right(user));

    await Login(repository)(
      const LoginParams(email: ' Ann@Example.COM ', password: 'p'),
    );

    verify(
      () => repository.login(email: 'ann@example.com', password: 'p'),
    ).called(1);
  });
}
