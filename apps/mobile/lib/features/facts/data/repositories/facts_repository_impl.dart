import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../../domain/entities/fact.dart';
import '../../domain/repositories/facts_repository.dart';
import '../datasources/facts_remote_data_source.dart';

class FactsRepositoryImpl implements FactsRepository {
  FactsRepositoryImpl({required this.remote});

  final FactsRemoteDataSource remote;

  @override
  Future<Either<Failure, List<Fact>>> getFacts() async {
    try {
      return Right(await remote.getFacts());
    } catch (error) {
      return Left(failureFrom(error));
    }
  }
}
