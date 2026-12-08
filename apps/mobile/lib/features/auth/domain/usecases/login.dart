import 'package:dartz/dartz.dart';
import 'package:equatable/equatable.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../entities/user.dart';
import '../repositories/auth_repository.dart';

class Login implements UseCase<User, LoginParams> {
  Login(this.repository);

  final AuthRepository repository;

  /// Emails are stored trimmed and in lower case (`emailSchema` in `packages/shared`), so
  /// ` Ann@Example.COM ` signs in as `ann@example.com`.
  @override
  Future<Either<Failure, User>> call(LoginParams params) => repository.login(
    email: params.email.trim().toLowerCase(),
    password: params.password,
  );
}

class LoginParams extends Equatable {
  const LoginParams({required this.email, required this.password});

  final String email;
  final String password;

  @override
  List<Object?> get props => [email, password];
}
