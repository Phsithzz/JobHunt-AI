import 'dart:async';

import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/features/facts/data/models/fact_model.dart';
import 'package:jobhunt_mobile/features/facts/domain/usecases/get_facts.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/get_job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/update_job_status.dart';
import 'package:jobhunt_mobile/features/jobs/presentation/bloc/job_detail/job_detail_cubit.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fixtures.dart';
import '../../../../support/mocks.dart';

void main() {
  late MockJobsRepository jobs;
  late MockFactsRepository facts;
  final job = JobModel.fromJson(jobJson());
  final fact = FactModel.fromJson(factJson());
  const offline = NetworkFailure(
    'Could not reach JobHunt at http://test.local.',
  );

  JobDetailCubit build() => JobDetailCubit(
    getJob: GetJob(jobs),
    getFacts: GetFacts(facts),
    updateJobStatus: UpdateJobStatus(jobs),
    jobId: 'job-1',
  );

  setUp(() {
    jobs = MockJobsRepository();
    facts = MockFactsRepository();
    when(() => facts.getFacts()).thenAnswer((_) async => Right([fact]));
  });

  test('starts loading', () {
    expect(build().state, const JobDetailState());
  });

  group('load', () {
    blocTest<JobDetailCubit, JobDetailState>(
      'shows the job, with the facts by id',
      setUp: () =>
          when(() => jobs.getJob('job-1')).thenAnswer((_) async => Right(job)),
      build: build,
      act: (cubit) => cubit.load(),
      expect: () => [
        JobDetailState(
          status: JobDetailStatus.ready,
          job: job,
          facts: {'fact-1': fact},
        ),
      ],
    );

    blocTest<JobDetailCubit, JobDetailState>(
      'a job that is gone',
      setUp: () => when(
        () => jobs.getJob('job-1'),
      ).thenAnswer((_) async => const Left(NotFoundFailure('Job not found'))),
      build: build,
      act: (cubit) => cubit.load(),
      expect: () => [
        const JobDetailState(
          status: JobDetailStatus.failure,
          error: 'Job not found',
          notFound: true,
        ),
      ],
    );

    blocTest<JobDetailCubit, JobDetailState>(
      'no connection',
      setUp: () => when(
        () => jobs.getJob('job-1'),
      ).thenAnswer((_) async => const Left(offline)),
      build: build,
      act: (cubit) => cubit.load(),
      expect: () => [
        JobDetailState(status: JobDetailStatus.failure, error: offline.message),
      ],
    );

    blocTest<JobDetailCubit, JobDetailState>(
      'facts that fail to load fail the page (cited facts would look deleted)',
      setUp: () {
        when(() => jobs.getJob('job-1')).thenAnswer((_) async => Right(job));
        when(
          () => facts.getFacts(),
        ).thenAnswer((_) async => const Left(offline));
      },
      build: build,
      act: (cubit) => cubit.load(),
      expect: () => [
        JobDetailState(status: JobDetailStatus.failure, error: offline.message),
      ],
    );

    blocTest<JobDetailCubit, JobDetailState>(
      'a reload that fails keeps the job on screen',
      setUp: () => when(
        () => jobs.getJob('job-1'),
      ).thenAnswer((_) async => const Left(offline)),
      build: build,
      seed: () => JobDetailState(status: JobDetailStatus.ready, job: job),
      act: (cubit) => cubit.load(),
      expect: () => [
        JobDetailState(
          status: JobDetailStatus.ready,
          job: job,
          error: offline.message,
        ),
      ],
    );

    blocTest<JobDetailCubit, JobDetailState>(
      'trying again after a failure shows the loading state',
      setUp: () =>
          when(() => jobs.getJob('job-1')).thenAnswer((_) async => Right(job)),
      build: build,
      seed: () => JobDetailState(
        status: JobDetailStatus.failure,
        error: offline.message,
      ),
      act: (cubit) => cubit.load(),
      expect: () => [
        const JobDetailState(),
        JobDetailState(
          status: JobDetailStatus.ready,
          job: job,
          facts: {'fact-1': fact},
        ),
      ],
    );
  });

  group('changeStatus', () {
    final moved = job.copyWith(status: JobStatus.interview);

    blocTest<JobDetailCubit, JobDetailState>(
      'takes the job the api returned',
      setUp: () => when(
        () => jobs.updateJobStatus('job-1', JobStatus.interview),
      ).thenAnswer((_) async => Right(moved)),
      build: build,
      seed: () => JobDetailState(status: JobDetailStatus.ready, job: job),
      act: (cubit) => cubit.changeStatus(JobStatus.interview),
      expect: () => [
        JobDetailState(status: JobDetailStatus.ready, job: job, updating: true),
        JobDetailState(status: JobDetailStatus.ready, job: moved),
      ],
    );

    blocTest<JobDetailCubit, JobDetailState>(
      'a job deleted on the web keeps its status and says why',
      setUp: () => when(
        () => jobs.updateJobStatus('job-1', JobStatus.interview),
      ).thenAnswer((_) async => const Left(NotFoundFailure('Job not found'))),
      build: build,
      seed: () => JobDetailState(status: JobDetailStatus.ready, job: job),
      act: (cubit) => cubit.changeStatus(JobStatus.interview),
      expect: () => [
        JobDetailState(status: JobDetailStatus.ready, job: job, updating: true),
        JobDetailState(
          status: JobDetailStatus.ready,
          job: job,
          actionError: 'Job not found',
        ),
      ],
    );

    blocTest<JobDetailCubit, JobDetailState>(
      'the same status does nothing',
      build: build,
      seed: () => JobDetailState(status: JobDetailStatus.ready, job: job),
      act: (cubit) => cubit.changeStatus(JobStatus.saved),
      expect: () => <JobDetailState>[],
    );
  });

  group('leaving the page before the api answers', () {
    test('a load ends quietly', () async {
      final answer = Completer<Either<Failure, Job>>();
      when(() => jobs.getJob('job-1')).thenAnswer((_) => answer.future);
      final cubit = build();
      final loading = cubit.load();

      await cubit.close();
      answer.complete(Right(job));

      await expectLater(loading, completes);
    });

    test('a status change ends quietly', () async {
      final answer = Completer<Either<Failure, Job>>();
      when(() => jobs.getJob('job-1')).thenAnswer((_) async => Right(job));
      when(
        () => jobs.updateJobStatus('job-1', JobStatus.applied),
      ).thenAnswer((_) => answer.future);
      final cubit = build();
      await cubit.load();
      final changing = cubit.changeStatus(JobStatus.applied);

      await cubit.close();
      answer.complete(Right(job.copyWith(status: JobStatus.applied)));

      await expectLater(changing, completes);
    });
  });
}
