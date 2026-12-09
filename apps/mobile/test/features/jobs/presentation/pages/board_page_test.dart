import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/get_current_user.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/login.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/logout.dart';
import 'package:jobhunt_mobile/features/auth/domain/usecases/watch_session_expired.dart';
import 'package:jobhunt_mobile/features/auth/presentation/bloc/auth_bloc.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/get_jobs.dart';
import 'package:jobhunt_mobile/features/jobs/domain/usecases/update_job_status.dart';
import 'package:jobhunt_mobile/features/jobs/presentation/bloc/board/board_bloc.dart';
import 'package:jobhunt_mobile/features/jobs/presentation/pages/board_page.dart';
import 'package:jobhunt_mobile/features/notifications/domain/usecases/unregister_this_device.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fixtures.dart';
import '../../../../support/fake_push_messaging.dart';
import '../../../../support/mocks.dart';

void main() {
  late MockJobsRepository jobs;
  late MockAuthRepository auth;

  final saved1 = JobModel.fromJson(jobJson(id: 'a'));
  final saved2 = JobModel.fromJson(
    jobJson(id: 'b', title: null, extractionStatus: 'QUEUED'),
  );
  final applied = JobModel.fromJson(
    jobJson(id: 'c', title: 'Mobile Engineer', status: 'APPLIED'),
  );

  setUp(() {
    jobs = MockJobsRepository();
    auth = MockAuthRepository();
    when(() => auth.sessionExpired).thenAnswer((_) => const Stream.empty());
    when(
      () => jobs.getJobs(),
    ).thenAnswer((_) async => Right([saved1, saved2, applied]));
  });

  // Blocs are made inside the test so their events run in the test's fake-async zone.
  Future<void> show(WidgetTester tester) async {
    final board = BoardBloc(
      getJobs: GetJobs(jobs),
      updateJobStatus: UpdateJobStatus(jobs),
    )..add(BoardRefreshed());
    final authBloc = AuthBloc(
      getCurrentUser: GetCurrentUser(auth),
      login: Login(auth),
      logout: Logout(auth),
      watchSessionExpired: WatchSessionExpired(auth),
      unregisterDevice: UnregisterThisDevice(
        messaging: FakePushMessaging(),
        repository: MockDevicesRepository(),
      ),
    );
    addTearDown(board.close);
    addTearDown(authBloc.close);
    await tester.pumpWidget(
      MaterialApp(
        home: MultiBlocProvider(
          providers: [
            BlocProvider.value(value: authBloc),
            BlocProvider.value(value: board),
          ],
          child: const BoardView(),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('counts the jobs in each column', (tester) async {
    await show(tester);
    for (final tab in [
      'Saved (2)',
      'Applied (1)',
      'Interview (0)',
      'Offer (0)',
      'Rejected (0)',
    ]) {
      expect(find.text(tab), findsOneWidget);
    }
  });

  testWidgets('a card shows the interview time', (tester) async {
    final at = DateTime(2026, 12, 9, 10).toUtc().toIso8601String();
    when(() => jobs.getJobs()).thenAnswer(
      (_) async => Right([JobModel.fromJson(jobJson(interviewAt: at))]),
    );
    await show(tester);
    expect(find.text('Interview Wed 9 Dec, 10:00'), findsOneWidget);
  });

  testWidgets('no interview time, no line', (tester) async {
    await show(tester);
    expect(find.textContaining('Interview Wed'), findsNothing);
    expect(find.textContaining(RegExp(r'^Interview \w{3} ')), findsNothing);
  });

  testWidgets('an empty column says so', (tester) async {
    await show(tester);
    await tester.tap(find.text('Offer (0)'));
    await tester.pumpAndSettle();
    expect(find.text('No jobs'), findsOneWidget);
  });

  testWidgets('a job still being analysed', (tester) async {
    await show(tester);
    expect(find.text('Flutter Developer'), findsOneWidget);
    expect(find.text('Analysing…'), findsOneWidget);
    expect(find.text('Queued'), findsOneWidget);
  });

  testWidgets('the Move menu lists the other columns', (tester) async {
    when(() => jobs.updateJobStatus('a', JobStatus.applied)).thenAnswer(
      (_) async => Right(saved1.copyWith(status: JobStatus.applied)),
    );
    await show(tester);
    await tester.tap(find.byTooltip('Move').first);
    await tester.pumpAndSettle();
    expect(find.text('Move to Saved'), findsNothing);
    for (final item in [
      'Move to Applied',
      'Move to Interview',
      'Move to Offer',
      'Move to Rejected',
    ]) {
      expect(find.text(item), findsOneWidget);
    }

    await tester.tap(find.text('Move to Applied'));
    await tester.pumpAndSettle();
    verify(() => jobs.updateJobStatus('a', JobStatus.applied)).called(1);
    expect(find.text('Saved (1)'), findsOneWidget);
    expect(find.text('Applied (2)'), findsOneWidget);
  });

  testWidgets('a failed move says why', (tester) async {
    when(() => jobs.updateJobStatus('a', JobStatus.offer)).thenAnswer(
      (_) async =>
          const Left(ServerFailure('Request failed (400)', statusCode: 400)),
    );
    await show(tester);
    await tester.tap(find.byTooltip('Move').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Move to Offer'));
    await tester.pumpAndSettle();
    expect(find.text('Request failed (400)'), findsOneWidget);
    expect(find.text('Saved (2)'), findsOneWidget);
  });

  testWidgets('a first load that fails offers to try again', (tester) async {
    when(() => jobs.getJobs()).thenAnswer(
      (_) async => const Left(
        NetworkFailure('Could not reach JobHunt at http://test.local.'),
      ),
    );
    await show(tester);
    expect(
      find.text('Could not reach JobHunt at http://test.local.'),
      findsOneWidget,
    );
    when(() => jobs.getJobs()).thenAnswer((_) async => Right([applied]));
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Applied (1)'), findsOneWidget);
  });

  testWidgets('Sign out signs out', (tester) async {
    when(() => auth.logout()).thenAnswer((_) async => const Right(null));
    await show(tester);
    await tester.tap(find.byTooltip('Sign out'));
    await tester.pumpAndSettle();
    verify(() => auth.logout()).called(1);
  });
}
