import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/network/api_exception.dart';
import 'package:jobhunt_mobile/features/jobs/data/datasources/jobs_remote_data_source.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/data/repositories/jobs_repository_impl.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fixtures.dart';

class MockJobsRemoteDataSource extends Mock implements JobsRemoteDataSource {}

void main() {
  late MockJobsRemoteDataSource remote;
  late JobsRepositoryImpl repository;
  final job = JobModel.fromJson(jobJson());
  const notFound = ApiException(
    ApiErrorKind.http,
    'Job not found',
    status: 404,
  );

  setUp(() {
    remote = MockJobsRemoteDataSource();
    repository = JobsRepositoryImpl(remote: remote);
  });

  test('getJobs returns the jobs', () async {
    when(() => remote.getJobs()).thenAnswer((_) async => [job]);
    final result = await repository.getJobs();
    expect(result.getOrElse(() => []), [job]);
  });

  test('getJob returns the job', () async {
    when(() => remote.getJob('job-1')).thenAnswer((_) async => job);
    expect(await repository.getJob('job-1'), Right<Failure, Job>(job));
  });

  test('getJob turns a 404 into a NotFoundFailure', () async {
    when(() => remote.getJob('job-1')).thenThrow(notFound);
    expect(
      await repository.getJob('job-1'),
      const Left<Failure, Job>(NotFoundFailure('Job not found')),
    );
  });

  test('updateJobStatus returns the updated job', () async {
    when(
      () => remote.updateJobStatus('job-1', JobStatus.applied),
    ).thenAnswer((_) async => job);
    expect(
      await repository.updateJobStatus('job-1', JobStatus.applied),
      Right<Failure, Job>(job),
    );
  });

  test('updateJobStatus turns an error into a Failure', () async {
    when(
      () => remote.updateJobStatus('job-1', JobStatus.applied),
    ).thenThrow(notFound);
    expect(
      await repository.updateJobStatus('job-1', JobStatus.applied),
      const Left<Failure, Job>(NotFoundFailure('Job not found')),
    );
  });
}
