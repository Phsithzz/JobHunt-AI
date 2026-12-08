import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/usecase/usecase.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/repositories/jobs_repository.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/get_job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/get_jobs.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/update_job_status.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fixtures.dart';

class MockJobsRepository extends Mock implements JobsRepository {}

void main() {
  late MockJobsRepository repository;
  final job = JobModel.fromJson(jobJson());

  setUp(() => repository = MockJobsRepository());

  test('GetJobs returns the repository jobs', () async {
    final result = Right<Failure, List<Job>>([job]);
    when(() => repository.getJobs()).thenAnswer((_) async => result);
    expect(await GetJobs(repository)(const NoParams()), same(result));
  });

  test('GetJob passes the id', () async {
    final result = Right<Failure, Job>(job);
    when(() => repository.getJob('job-1')).thenAnswer((_) async => result);
    expect(await GetJob(repository)(const GetJobParams('job-1')), same(result));
  });

  test('UpdateJobStatus passes the id and the status', () async {
    const result = Left<Failure, Job>(NotFoundFailure('Job not found'));
    when(
      () => repository.updateJobStatus('job-1', JobStatus.offer),
    ).thenAnswer((_) async => result);
    expect(
      await UpdateJobStatus(repository)(
        const UpdateJobStatusParams(id: 'job-1', status: JobStatus.offer),
      ),
      same(result),
    );
  });
}
