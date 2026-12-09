import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../../domain/repositories/devices_repository.dart';
import '../datasources/devices_remote_data_source.dart';

class DevicesRepositoryImpl implements DevicesRepository {
  DevicesRepositoryImpl({required this.remote});

  final DevicesRemoteDataSource remote;

  @override
  Future<Either<Failure, void>> register(String token) async {
    try {
      await remote.register(token);
      return const Right(null);
    } catch (error) {
      return Left(failureFrom(error));
    }
  }

  @override
  Future<Either<Failure, void>> unregister(String token) async {
    try {
      await remote.unregister(token);
      return const Right(null);
    } catch (error) {
      return Left(failureFrom(error));
    }
  }
}
