import 'package:dartz/dartz.dart';
import 'package:equatable/equatable.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/usecase/usecase.dart';
import '../entities/job.dart';
import '../repositories/jobs_repository.dart';

class GetJob implements UseCase<Job, GetJobParams> {
  GetJob(this.repository);

  final JobsRepository repository;

  @override
  Future<Either<Failure, Job>> call(GetJobParams params) =>
      repository.getJob(params.id);
}

class GetJobParams extends Equatable {
  const GetJobParams(this.id);

  final String id;

  @override
  List<Object?> get props => [id];
}
