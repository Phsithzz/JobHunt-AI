import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../../core/usecase/usecase.dart';
import '../../../domain/entities/job.dart';
import '../../../domain/usecases/get_jobs.dart';
import '../../../domain/usecases/update_job_status.dart';

part 'board_event.dart';
part 'board_state.dart';

class BoardBloc extends Bloc<BoardEvent, BoardState> {
  BoardBloc({required this._getJobs, required this._updateJobStatus})
    : super(const BoardState()) {
    on<BoardRefreshed>(_onRefreshed);
    on<BoardJobMoved>(_onJobMoved);
  }

  final GetJobs _getJobs;
  final UpdateJobStatus _updateJobStatus;

  Future<void> _onRefreshed(
    BoardRefreshed event,
    Emitter<BoardState> emit,
  ) async {
    try {
      if (state.status == BoardStatus.failure) emit(const BoardState());
      final result = await _getJobs(const NoParams());
      result.fold(
        (failure) => emit(
          state.status == BoardStatus.ready
              // Keep showing the jobs we have, with the reason above them.
              ? BoardState(
                  status: BoardStatus.ready,
                  jobs: state.jobs,
                  error: failure.message,
                  moveError: state.moveError,
                )
              : BoardState(status: BoardStatus.failure, error: failure.message),
        ),
        (jobs) => emit(BoardState(status: BoardStatus.ready, jobs: jobs)),
      );
    } finally {
      event.done?.complete();
    }
  }

  /// Moves the card at once (optimistic), then asks the api. If the api says no, only this
  /// card goes back: another move made in the meantime stays.
  Future<void> _onJobMoved(
    BoardJobMoved event,
    Emitter<BoardState> emit,
  ) async {
    final index = state.jobs.indexWhere((job) => job.id == event.jobId);
    if (index < 0) return;
    final previous = state.jobs[index].status;
    if (previous == event.status) return;

    emit(
      _withJob(event.jobId, (job) => job.copyWith(status: event.status), null),
    );
    final result = await _updateJobStatus(
      UpdateJobStatusParams(id: event.jobId, status: event.status),
    );
    result.fold(
      (failure) => emit(
        _withJob(
          event.jobId,
          (job) => job.copyWith(status: previous),
          failure.message,
        ),
      ),
      (updated) => emit(_withJob(event.jobId, (_) => updated, state.moveError)),
    );
  }

  /// The current state with one job replaced.
  BoardState _withJob(
    String id,
    Job Function(Job job) change,
    String? moveError,
  ) => BoardState(
    status: state.status,
    jobs: [for (final job in state.jobs) job.id == id ? change(job) : job],
    error: state.error,
    moveError: moveError,
  );
}
