import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../entities/fact.dart';
import '../repositories/facts_repository.dart';

class GetFacts implements UseCase<List<Fact>, NoParams> {
  GetFacts(this.repository);

  final FactsRepository repository;

  @override
  Future<Either<Failure, List<Fact>>> call(NoParams params) =>
      repository.getFacts();
}
