import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../../core/errors/failures.dart';
import '../../../../../core/usecase/usecase.dart';
import '../../../../facts/domain/entities/fact.dart';
import '../../../../facts/domain/usecases/get_facts.dart';
import '../../../domain/entities/job.dart';
import '../../../domain/usecases/get_job.dart';
import '../../../domain/usecases/update_job_status.dart';

part 'job_detail_state.dart';

/// One job's page. A Cubit rather than a Bloc: the page calls two methods and needs no events.
class JobDetailCubit extends Cubit<JobDetailState> {
  JobDetailCubit({
    required this._getJob,
    required this._getFacts,
    required this._updateJobStatus,
    required this._jobId,
  }) : super(const JobDetailState());

  final GetJob _getJob;
  final GetFacts _getFacts;
  final UpdateJobStatus _updateJobStatus;
  final String _jobId;

  /// Loads the job and the facts together. A reload keeps the shown job while it runs.
  Future<void> load() async {
    if (state.status == JobDetailStatus.failure) emit(const JobDetailState());
    final (jobResult, factsResult) = await (
      _getJob(GetJobParams(_jobId)),
      _getFacts(const NoParams()),
    ).wait;
    // The page was left while the api answered: a closed Cubit cannot emit.
    if (isClosed) return;

    // Without the facts every cited fact would look deleted, so they fail the page too.
    final failure =
        jobResult.fold((f) => f, (_) => null) ??
        factsResult.fold((f) => f, (_) => null);
    if (failure != null) {
      final current = state.job;
      emit(
        current != null && failure is! NotFoundFailure
            ? JobDetailState(
                status: JobDetailStatus.ready,
                job: current,
                facts: state.facts,
                error: failure.message,
              )
            : JobDetailState(
                status: JobDetailStatus.failure,
                error: failure.message,
                notFound: failure is NotFoundFailure,
              ),
      );
      return;
    }

    emit(
      JobDetailState(
        status: JobDetailStatus.ready,
        job: jobResult.getOrElse(() => throw StateError('unreachable')),
        facts: {
          for (final fact in factsResult.getOrElse(() => const []))
            fact.id: fact,
        },
      ),
    );
  }

  /// Waits for the api (no optimistic change: this page shows one job, and a wrong status
  /// here would be confusing).
  Future<void> changeStatus(JobStatus status) async {
    final job = state.job;
    if (job == null || job.status == status || state.updating) return;

    emit(_ready(job, updating: true));
    final result = await _updateJobStatus(
      UpdateJobStatusParams(id: job.id, status: status),
    );
    if (isClosed) return;
    result.fold(
      (failure) => emit(_ready(job, actionError: failure.message)),
      (updated) => emit(_ready(updated)),
    );
  }

  JobDetailState _ready(
    Job job, {
    bool updating = false,
    String? actionError,
  }) => JobDetailState(
    status: JobDetailStatus.ready,
    job: job,
    facts: state.facts,
    error: state.error,
    updating: updating,
    actionError: actionError,
  );
}
