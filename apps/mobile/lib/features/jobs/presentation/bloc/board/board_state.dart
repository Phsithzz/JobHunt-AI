part of 'board_bloc.dart';

enum BoardStatus { loading, ready, failure }

class BoardState extends Equatable {
  const BoardState({
    this.status = BoardStatus.loading,
    this.jobs = const [],
    this.error,
    this.moveError,
  });

  final BoardStatus status;
  final List<Job> jobs;

  /// Why the last load failed. With [BoardStatus.ready] the board still shows the old jobs.
  final String? error;

  /// Why the last move failed; the card is back in its column.
  final String? moveError;

  List<Job> jobsIn(JobStatus column) => [
    for (final job in jobs)
      if (job.status == column) job,
  ];

  @override
  List<Object?> get props => [status, jobs, error, moveError];
}
