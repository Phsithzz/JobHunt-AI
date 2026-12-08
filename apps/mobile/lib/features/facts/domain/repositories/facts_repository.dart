import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../entities/fact.dart';

abstract class FactsRepository {
  Future<Either<Failure, List<Fact>>> getFacts();
}
