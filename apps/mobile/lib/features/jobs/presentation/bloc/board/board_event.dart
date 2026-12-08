part of 'board_bloc.dart';

sealed class BoardEvent {
  const BoardEvent();
}

/// Load the jobs again (on open, pull-to-refresh, back from a job, Try again).
final class BoardRefreshed extends BoardEvent {
  const BoardRefreshed({this.done});

  /// Completed when the load has finished, so pull-to-refresh knows when to stop spinning.
  final Completer<void>? done;
}

final class BoardJobMoved extends BoardEvent {
  const BoardJobMoved({required this.jobId, required this.status});

  final String jobId;
  final JobStatus status;
}
