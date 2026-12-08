import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../entities/user.dart';

abstract class AuthRepository {
  /// The signed-in user, or `null` when there is no session.
  Future<Either<Failure, User?>> getCurrentUser();

  Future<Either<Failure, User>> login({
    required String email,
    required String password,
  });

  /// Always forgets the session on this phone, even when the api call fails.
  Future<Either<Failure, void>> logout();

  /// Fires when the api rejects the refresh token: the user has to sign in again.
  Stream<void> get sessionExpired;
}
