part of 'job_detail_cubit.dart';

enum JobDetailStatus { loading, ready, failure }

class JobDetailState extends Equatable {
  const JobDetailState({
    this.status = JobDetailStatus.loading,
    this.job,
    this.facts = const {},
    this.error,
    this.notFound = false,
    this.updating = false,
    this.actionError,
  });

  final JobDetailStatus status;
  final Job? job;

  /// The user's facts by id, to show the ones the match cites.
  final Map<String, Fact> facts;

  /// Why the last load failed. With [JobDetailStatus.ready] the old job is still shown.
  final String? error;

  /// The job does not exist (any more).
  final bool notFound;

  /// A status change is waiting for the api.
  final bool updating;

  /// Why the last status change failed (shown once, in a SnackBar).
  final String? actionError;

  @override
  List<Object?> get props => [
    status,
    job,
    facts,
    error,
    notFound,
    updating,
    actionError,
  ];
}
