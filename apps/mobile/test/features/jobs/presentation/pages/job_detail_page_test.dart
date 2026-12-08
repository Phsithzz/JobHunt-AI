import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/features/facts/data/models/fact_model.dart';
import 'package:jobhunt_mobile/features/facts/domain/usecases/get_facts.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/get_job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/update_job_status.dart';
import 'package:jobhunt_mobile/features/jobs/presentation/bloc/job_detail/job_detail_cubit.dart';
import 'package:jobhunt_mobile/features/jobs/presentation/pages/job_detail_page.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fixtures.dart';
import '../../../../support/mocks.dart';

void main() {
  late MockJobsRepository jobs;
  late MockFactsRepository facts;

  setUp(() {
    jobs = MockJobsRepository();
    facts = MockFactsRepository();
    when(
      () => facts.getFacts(),
    ).thenAnswer((_) async => Right([FactModel.fromJson(factJson())]));
  });

  // The cubit is made inside the test so its work runs in the test's fake-async zone.
  Future<void> show(WidgetTester tester, Map<String, Object?> json) async {
    when(
      () => jobs.getJob('job-1'),
    ).thenAnswer((_) async => Right(JobModel.fromJson(json)));
    final cubit = JobDetailCubit(
      getJob: GetJob(jobs),
      getFacts: GetFacts(facts),
      updateJobStatus: UpdateJobStatus(jobs),
      jobId: 'job-1',
    )..load();
    addTearDown(cubit.close);
    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider.value(value: cubit, child: const JobDetailView()),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> scrollTo(WidgetTester tester, Finder finder) async {
    // The page's own scroll view (SelectableText has scrollables of its own).
    await tester.scrollUntilVisible(
      finder,
      200,
      scrollable: find
          .descendant(
            of: find.byType(SingleChildScrollView),
            matching: find.byType(Scrollable),
          )
          .first,
    );
    await tester.pumpAndSettle();
  }

  testWidgets('shows the job and its analysis', (tester) async {
    await show(tester, jobJson());
    expect(find.text('Flutter Developer'), findsOneWidget);
    expect(find.text('Acme Co., Ltd.'), findsOneWidget);
    // The salary typed on the job, and the one the analysis read from the post.
    expect(find.text('25,000–35,000 THB / month'), findsNWidgets(2));
    expect(find.text('AI analysis'), findsOneWidget);
    expect(find.text('การทดสอบ'), findsOneWidget);
    await scrollTo(tester, find.text('2–4 years'));
    expect(find.text('Experience'), findsOneWidget);
    expect(find.text('Hybrid'), findsOneWidget);
    expect(find.text('Full-time'), findsOneWidget);
  });

  testWidgets('shows the interview time', (tester) async {
    final at = DateTime(2026, 12, 9, 10).toUtc().toIso8601String();
    await show(tester, jobJson(status: 'INTERVIEW', interviewAt: at));
    expect(find.text('Interview Wed 9 Dec, 10:00'), findsOneWidget);
  });

  testWidgets('shows the match with the facts behind it', (tester) async {
    await show(tester, jobJson());
    await scrollTo(tester, find.text('Lead with: Recipe App (3 skills)'));
    expect(find.text('72'), findsOneWidget);
    expect(find.text('4 of 6 required · 1 of 2 preferred'), findsOneWidget);
    expect(find.text('Recipe App'), findsOneWidget);
    expect(find.text('Recipe App uses Flutter.'), findsOneWidget);
    expect(find.text('No evidence'), findsOneWidget);
  });

  testWidgets('a fact chip opens the fact', (tester) async {
    await show(tester, jobJson());
    await scrollTo(tester, find.text('Recipe App'));
    await tester.tap(find.text('Recipe App'));
    await tester.pumpAndSettle();
    expect(
      find.text('Built the Recipe App screens in Flutter.'),
      findsOneWidget,
    );
    expect(find.text('Source: https://example.com/recipe-app'), findsOneWidget);
  });

  testWidgets('a cited fact that is gone', (tester) async {
    when(() => facts.getFacts()).thenAnswer((_) async => const Right([]));
    await show(tester, jobJson());
    await scrollTo(tester, find.text('Deleted fact'));
    expect(find.text('Deleted fact'), findsOneWidget);
  });

  testWidgets('a job never analysed or matched', (tester) async {
    await show(
      tester,
      jobJson(extractionStatus: 'NONE', withMatch: false)
        ..['extraction'] = null,
    );
    expect(
      find.text('Not analysed yet. Analyse it in the web app.'),
      findsOneWidget,
    );
    await scrollTo(
      tester,
      find.text('Not matched yet. Run Match in the web app.'),
    );
  });

  testWidgets('stale results and dropped citations say so', (tester) async {
    final json = jobJson()
      ..['extractionStale'] = true
      ..['matchStale'] = true;
    (json['match']! as Map<String, Object?>)['rejectedCitations'] = 1;
    await show(tester, json);
    expect(find.text('The post changed after this analysis.'), findsOneWidget);
    await scrollTo(
      tester,
      find.text('The AI cited 1 fact that does not exist; it was ignored.'),
    );
    expect(
      find.text('Your facts or the post analysis changed since this match.'),
      findsOneWidget,
    );
  });

  testWidgets('a job that is gone', (tester) async {
    when(
      () => jobs.getJob('job-1'),
    ).thenAnswer((_) async => const Left(NotFoundFailure('Job not found')));
    final cubit = JobDetailCubit(
      getJob: GetJob(jobs),
      getFacts: GetFacts(facts),
      updateJobStatus: UpdateJobStatus(jobs),
      jobId: 'job-1',
    )..load();
    addTearDown(cubit.close);
    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider.value(value: cubit, child: const JobDetailView()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Job not found.'), findsOneWidget);
  });

  testWidgets('changing the status', (tester) async {
    when(() => jobs.updateJobStatus('job-1', JobStatus.interview)).thenAnswer(
      (_) async => Right(JobModel.fromJson(jobJson(status: 'INTERVIEW'))),
    );
    await show(tester, jobJson());
    await tester.tap(find.byType(DropdownButton<JobStatus>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Interview').last);
    await tester.pumpAndSettle();
    verify(() => jobs.updateJobStatus('job-1', JobStatus.interview)).called(1);
  });

  testWidgets('a status change that fails says why', (tester) async {
    when(
      () => jobs.updateJobStatus('job-1', JobStatus.offer),
    ).thenAnswer((_) async => const Left(NotFoundFailure('Job not found')));
    await show(tester, jobJson());
    await tester.tap(find.byType(DropdownButton<JobStatus>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Offer').last);
    await tester.pumpAndSettle();
    expect(find.text('Job not found'), findsOneWidget);
  });
}
