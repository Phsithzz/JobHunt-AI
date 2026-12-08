import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../entities/job.dart';
import '../repositories/jobs_repository.dart';

class GetJobs implements UseCase<List<Job>, NoParams> {
  GetJobs(this.repository);

  final JobsRepository repository;

  @override
  Future<Either<Failure, List<Job>>> call(NoParams params) =>
      repository.getJobs();
}
