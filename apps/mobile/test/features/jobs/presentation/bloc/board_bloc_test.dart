import 'dart:async';

import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/get_jobs.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/update_job_status.dart';
import 'package:jobhunt_mobile/features/jobs/presentation/bloc/board/board_bloc.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fixtures.dart';
import '../../../../support/mocks.dart';

void main() {
  late MockJobsRepository repository;
  final a = JobModel.fromJson(jobJson(id: 'a'));
  final b = JobModel.fromJson(jobJson(id: 'b'));
  const offline = NetworkFailure(
    'Could not reach JobHunt at http://test.local.',
  );

  BoardBloc build() => BoardBloc(
    getJobs: GetJobs(repository),
    updateJobStatus: UpdateJobStatus(repository),
  );

  setUp(() => repository = MockJobsRepository());

  test('starts loading', () {
    expect(build().state, const BoardState());
  });

  group('BoardRefreshed', () {
    blocTest<BoardBloc, BoardState>(
      'loads the jobs',
      setUp: () => when(
        () => repository.getJobs(),
      ).thenAnswer((_) async => Right([a, b])),
      build: build,
      act: (bloc) => bloc.add(BoardRefreshed()),
      expect: () => [
        BoardState(status: BoardStatus.ready, jobs: [a, b]),
      ],
    );

    blocTest<BoardBloc, BoardState>(
      'a first load that fails shows the reason',
      setUp: () => when(
        () => repository.getJobs(),
      ).thenAnswer((_) async => const Left(offline)),
      build: build,
      act: (bloc) => bloc.add(BoardRefreshed()),
      expect: () => [
        BoardState(status: BoardStatus.failure, error: offline.message),
      ],
    );

    blocTest<BoardBloc, BoardState>(
      'trying again after a failed first load shows the loading state',
      setUp: () =>
          when(() => repository.getJobs()).thenAnswer((_) async => Right([a])),
      build: build,
      seed: () =>
          BoardState(status: BoardStatus.failure, error: offline.message),
      act: (bloc) => bloc.add(BoardRefreshed()),
      expect: () => [
        const BoardState(),
        BoardState(status: BoardStatus.ready, jobs: [a]),
      ],
    );

    blocTest<BoardBloc, BoardState>(
      'a refresh that fails keeps the board',
      setUp: () => when(
        () => repository.getJobs(),
      ).thenAnswer((_) async => const Left(offline)),
      build: build,
      seed: () => BoardState(status: BoardStatus.ready, jobs: [a]),
      act: (bloc) => bloc.add(BoardRefreshed()),
      expect: () => [
        BoardState(
          status: BoardStatus.ready,
          jobs: [a],
          error: offline.message,
        ),
      ],
    );

    test('completes its done future when finished', () async {
      when(() => repository.getJobs()).thenAnswer((_) async => const Right([]));
      final bloc = build();
      final done = Completer<void>();
      bloc.add(BoardRefreshed(done: done));
      await expectLater(done.future, completes);
      await bloc.close();
    });
  });

  group('BoardJobMoved', () {
    blocTest<BoardBloc, BoardState>(
      'moves the card at once, then takes the job the api returned',
      setUp: () => when(
        () => repository.updateJobStatus('a', JobStatus.applied),
      ).thenAnswer((_) async => Right(b.copyWith(status: JobStatus.applied))),
      build: build,
      seed: () =>
          BoardState(status: BoardStatus.ready, jobs: [a, b], moveError: 'old'),
      act: (bloc) =>
          bloc.add(const BoardJobMoved(jobId: 'a', status: JobStatus.applied)),
      expect: () => [
        BoardState(
          status: BoardStatus.ready,
          jobs: [
            a.copyWith(status: JobStatus.applied),
            b,
          ],
        ),
        BoardState(
          status: BoardStatus.ready,
          jobs: [
            b.copyWith(status: JobStatus.applied),
            b,
          ],
        ),
      ],
    );

    blocTest<BoardBloc, BoardState>(
      'a failed move puts the card back and says why',
      setUp: () => when(
        () => repository.updateJobStatus('a', JobStatus.offer),
      ).thenAnswer((_) async => const Left(NotFoundFailure('Job not found'))),
      build: build,
      seed: () => BoardState(status: BoardStatus.ready, jobs: [a]),
      act: (bloc) =>
          bloc.add(const BoardJobMoved(jobId: 'a', status: JobStatus.offer)),
      expect: () => [
        BoardState(
          status: BoardStatus.ready,
          jobs: [a.copyWith(status: JobStatus.offer)],
        ),
        BoardState(
          status: BoardStatus.ready,
          jobs: [a.copyWith(status: JobStatus.saved)],
          moveError: 'Job not found',
        ),
      ],
    );

    blocTest<BoardBloc, BoardState>(
      'moving to the same column does nothing',
      build: build,
      seed: () => BoardState(status: BoardStatus.ready, jobs: [a]),
      act: (bloc) =>
          bloc.add(const BoardJobMoved(jobId: 'a', status: JobStatus.saved)),
      expect: () => <BoardState>[],
    );

    // Review Focus 4: two quick moves, the second fails, and the first answers last.
    test('a failed move puts back only its own card', () async {
      final firstAnswer = Completer<Either<Failure, Job>>();
      when(
        () => repository.updateJobStatus('a', JobStatus.applied),
      ).thenAnswer((_) => firstAnswer.future);
      when(
        () => repository.updateJobStatus('b', JobStatus.offer),
      ).thenAnswer((_) async => const Left(NotFoundFailure('Job not found')));
      final bloc = build()
        ..emit(BoardState(status: BoardStatus.ready, jobs: [a, b]));

      bloc
        ..add(const BoardJobMoved(jobId: 'a', status: JobStatus.applied))
        ..add(const BoardJobMoved(jobId: 'b', status: JobStatus.offer));
      await Future<void>.delayed(Duration.zero);
      firstAnswer.complete(Right(a.copyWith(status: JobStatus.applied)));
      await Future<void>.delayed(Duration.zero);

      expect(bloc.state.jobs.map((job) => (job.id, job.status)), [
        ('a', JobStatus.applied),
        ('b', JobStatus.saved),
      ]);
      expect(bloc.state.moveError, 'Job not found');
      await bloc.close();
    });
  });
}
