import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/di/injection_container.dart';
import '../../../../core/router/app_router.dart';
import '../../../auth/presentation/bloc/auth_bloc.dart';
import '../../domain/entities/job.dart';
import '../bloc/board/board_bloc.dart';
import '../widgets/job_card.dart';

/// The board: one tab per status. The page makes its [BoardBloc]; [BoardView] draws it.
class BoardPage extends StatelessWidget {
  const BoardPage({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => sl<BoardBloc>()..add(const BoardRefreshed()),
    child: const BoardView(),
  );
}

class BoardView extends StatelessWidget {
  const BoardView({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<BoardBloc, BoardState>(
      listenWhen: (before, now) =>
          now.moveError != null && now.moveError != before.moveError,
      listener: (context, state) => ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(state.moveError!))),
      builder: (context, state) => DefaultTabController(
        length: JobStatus.values.length,
        child: Scaffold(
          appBar: AppBar(
            title: const Text('Your jobs'),
            actions: [
              IconButton(
                tooltip: 'Sign out',
                icon: const Icon(Icons.logout),
                onPressed: () =>
                    context.read<AuthBloc>().add(const AuthLogoutRequested()),
              ),
            ],
            bottom: TabBar(
              isScrollable: true,
              tabAlignment: TabAlignment.start,
              tabs: [
                for (final status in JobStatus.values)
                  Tab(text: '${status.label} (${state.jobsIn(status).length})'),
              ],
            ),
          ),
          body: switch (state.status) {
            BoardStatus.loading => const Center(
              child: CircularProgressIndicator(),
            ),
            BoardStatus.failure => _LoadFailed(message: state.error ?? ''),
            BoardStatus.ready => Column(
              children: [
                if (state.error != null) _ErrorLine(message: state.error!),
                Expanded(
                  child: TabBarView(
                    children: [
                      for (final status in JobStatus.values)
                        _JobList(jobs: state.jobsIn(status)),
                    ],
                  ),
                ),
              ],
            ),
          },
        ),
      ),
    );
  }
}

class _JobList extends StatelessWidget {
  const _JobList({required this.jobs});

  final List<Job> jobs;

  Future<void> _refresh(BuildContext context) {
    final done = Completer<void>();
    context.read<BoardBloc>().add(BoardRefreshed(done: done));
    return done.future;
  }

  Future<void> _open(BuildContext context, Job job) async {
    final board = context.read<BoardBloc>();
    await context.push(Routes.job(job.id));
    // The job may have changed on its page.
    board.add(const BoardRefreshed());
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: () => _refresh(context),
      child: jobs.isEmpty
          ? ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              children: const [
                Padding(
                  padding: EdgeInsets.all(32),
                  child: Center(child: Text('No jobs')),
                ),
              ],
            )
          : ListView.builder(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(8),
              itemCount: jobs.length,
              itemBuilder: (context, index) {
                final job = jobs[index];
                return JobCard(
                  key: ValueKey(job.id),
                  job: job,
                  onTap: () => _open(context, job),
                  onMove: (status) => context.read<BoardBloc>().add(
                    BoardJobMoved(jobId: job.id, status: status),
                  ),
                );
              },
            ),
    );
  }
}

class _LoadFailed extends StatelessWidget {
  const _LoadFailed({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: () =>
                context.read<BoardBloc>().add(const BoardRefreshed()),
            child: const Text('Try again'),
          ),
        ],
      ),
    ),
  );
}

class _ErrorLine extends StatelessWidget {
  const _ErrorLine({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      color: colors.errorContainer,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Text(message, style: TextStyle(color: colors.onErrorContainer)),
    );
  }
}
