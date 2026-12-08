import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../../../core/di/injection_container.dart';
import '../../domain/entities/job.dart';
import '../bloc/job_detail/job_detail_cubit.dart';
import '../utils/job_text.dart';
import '../widgets/analysis_section.dart';
import '../widgets/match_section.dart';
import '../widgets/section.dart';

/// One job: its status, the AI analysis and the match. Read-only, except for the status.
class JobDetailPage extends StatelessWidget {
  const JobDetailPage({super.key, required this.id});

  final String id;

  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => sl<JobDetailCubit>(param1: id)..load(),
    child: const JobDetailView(),
  );
}

class JobDetailView extends StatelessWidget {
  const JobDetailView({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<JobDetailCubit, JobDetailState>(
      listenWhen: (before, now) =>
          now.actionError != null && now.actionError != before.actionError,
      listener: (context, state) => ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(state.actionError!))),
      builder: (context, state) {
        final job = state.job;
        return Scaffold(
          appBar: AppBar(title: Text(job == null ? '' : jobTitle(job))),
          body: switch (state.status) {
            JobDetailStatus.loading => const Center(
              child: CircularProgressIndicator(),
            ),
            JobDetailStatus.failure => _LoadFailed(state: state),
            JobDetailStatus.ready => RefreshIndicator(
              onRefresh: context.read<JobDetailCubit>().load,
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (state.error != null) ErrorText(state.error!),
                    _Header(job: job!, updating: state.updating),
                    AnalysisSection(job: job),
                    MatchSection(job: job, facts: state.facts),
                    if (job.notes case final notes? when notes.isNotEmpty)
                      Section(title: 'Notes', children: [Text(notes)]),
                    const SizedBox(height: 16),
                    ExpansionTile(
                      title: const Text('Job post'),
                      tilePadding: EdgeInsets.zero,
                      childrenPadding: const EdgeInsets.only(bottom: 16),
                      children: [SelectableText(job.rawText)],
                    ),
                  ],
                ),
              ),
            ),
          },
        );
      },
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.job, required this.updating});

  final Job job;
  final bool updating;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final salary = formatJobSalary(job.salaryMin, job.salaryMax);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (job.company case final company?)
          Text(company, style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        Wrap(
          spacing: 16,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Status'),
                const SizedBox(width: 8),
                DropdownButton<JobStatus>(
                  value: job.status,
                  onChanged: updating
                      ? null
                      : (status) {
                          if (status != null) {
                            context.read<JobDetailCubit>().changeStatus(status);
                          }
                        },
                  items: [
                    for (final status in JobStatus.values)
                      DropdownMenuItem(
                        value: status,
                        child: Text(status.label),
                      ),
                  ],
                ),
              ],
            ),
            if (job.appliedAt case final appliedAt?)
              Text('Applied on ${formatDate(appliedAt)}'),
            if (job.interviewAt case final at?)
              Text(
                'Interview ${formatInterview(at)}',
                style: TextStyle(
                  color: Theme.of(context).colorScheme.primary,
                  fontWeight: FontWeight.w600,
                ),
              ),
          ],
        ),
        if (salary != null) Text(salary),
        if (job.sourceUrl case final url?) SelectableText(url),
      ],
    );
  }
}

class _LoadFailed extends StatelessWidget {
  const _LoadFailed({required this.state});

  final JobDetailState state;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            state.notFound ? 'Job not found.' : state.error ?? '',
            textAlign: TextAlign.center,
          ),
          if (!state.notFound) ...[
            const SizedBox(height: 16),
            FilledButton(
              onPressed: context.read<JobDetailCubit>().load,
              child: const Text('Try again'),
            ),
          ],
        ],
      ),
    ),
  );
}
