import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../entities/job.dart';

abstract class JobsRepository {
  Future<Either<Failure, List<Job>>> getJobs();
  Future<Either<Failure, Job>> getJob(String id);
  Future<Either<Failure, Job>> updateJobStatus(String id, JobStatus status);
}
