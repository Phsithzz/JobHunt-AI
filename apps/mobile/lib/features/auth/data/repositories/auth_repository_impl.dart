import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/network/api_exception.dart';
import '../../domain/entities/user.dart';
import '../../domain/repositories/auth_repository.dart';
import '../datasources/auth_remote_data_source.dart';

class AuthRepositoryImpl implements AuthRepository {
  AuthRepositoryImpl({required this.remote});

  final AuthRemoteDataSource remote;

  @override
  Future<Either<Failure, User?>> getCurrentUser() async {
    try {
      return Right(await remote.getMe());
    } on ApiException catch (error) {
      // No session, or one the refresh could not save: not an error, just signed out.
      if (error.status == 401) return const Right(null);
      return Left(failureFrom(error));
    } catch (error) {
      return Left(failureFrom(error));
    }
  }

  @override
  Future<Either<Failure, User>> login({
    required String email,
    required String password,
  }) async {
    try {
      return Right(await remote.login(email: email, password: password));
    } catch (error) {
      return Left(failureFrom(error));
    }
  }

  @override
  Future<Either<Failure, void>> logout() async {
    try {
      await remote.logout();
      return const Right(null);
    } catch (error) {
      return Left(failureFrom(error));
    }
  }

  @override
  Stream<void> get sessionExpired => remote.sessionExpired;
}
