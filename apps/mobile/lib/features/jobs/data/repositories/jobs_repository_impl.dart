import 'package:dartz/dartz.dart';

import '../../../../core/errors/failures.dart';
import '../../domain/entities/job.dart';
import '../../domain/repositories/jobs_repository.dart';
import '../datasources/jobs_remote_data_source.dart';

class JobsRepositoryImpl implements JobsRepository {
  JobsRepositoryImpl({required this.remote});

  final JobsRemoteDataSource remote;

  @override
  Future<Either<Failure, List<Job>>> getJobs() async {
    try {
      return Right(await remote.getJobs());
    } catch (error) {
      return Left(failureFrom(error));
    }
  }

  @override
  Future<Either<Failure, Job>> getJob(String id) async {
    try {
      return Right(await remote.getJob(id));
    } catch (error) {
      return Left(failureFrom(error));
    }
  }

  @override
  Future<Either<Failure, Job>> updateJobStatus(
    String id,
    JobStatus status,
  ) async {
    try {
      return Right(await remote.updateJobStatus(id, status));
    } catch (error) {
      return Left(failureFrom(error));
    }
  }
}
