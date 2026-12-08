import 'package:dartz/dartz.dart';
import 'package:equatable/equatable.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../entities/job.dart';
import '../repositories/jobs_repository.dart';

/// Moves a job to another column. The api sets `appliedAt` the first time it leaves Saved.
class UpdateJobStatus implements UseCase<Job, UpdateJobStatusParams> {
  UpdateJobStatus(this.repository);

  final JobsRepository repository;

  @override
  Future<Either<Failure, Job>> call(UpdateJobStatusParams params) =>
      repository.updateJobStatus(params.id, params.status);
}

class UpdateJobStatusParams extends Equatable {
  const UpdateJobStatusParams({required this.id, required this.status});

  final String id;
  final JobStatus status;

  @override
  List<Object?> get props => [id, status];
}
