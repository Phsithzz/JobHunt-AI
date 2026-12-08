import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/app.dart';
import 'package:jobhunt_mobile/core/di/injection_container.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/push/push_messaging.dart';
import 'package:jobhunt_mobile/features/auth/domain/entities/user.dart';
import 'package:jobhunt_mobile/features/auth/domain/repositories/auth_repository.dart';
import 'package:jobhunt_mobile/features/auth/presentation/bloc/auth_bloc.dart';
import 'package:jobhunt_mobile/features/auth/presentation/pages/login_page.dart';
import 'package:jobhunt_mobile/features/facts/domain/repositories/facts_repository.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/domain/repositories/jobs_repository.dart';
import 'package:jobhunt_mobile/features/jobs/presentation/pages/job_detail_page.dart';
import 'package:jobhunt_mobile/features/notifications/domain/repositories/devices_repository.dart';
import 'package:jobhunt_mobile/features/notifications/presentation/bloc/push_cubit.dart';
import 'package:mocktail/mocktail.dart';

import '../../support/fake_push_messaging.dart';
import '../../support/fixtures.dart';
import '../../support/mocks.dart';

const user = User(id: 'u1', email: 'ann@example.com');

void main() {
  late MockAuthRepository auth;
  late MockJobsRepository jobs;
  late MockFactsRepository facts;
  late MockDevicesRepository devices;
  late FakePushMessaging push;

  setUp(() async {
    await sl.reset();
    auth = MockAuthRepository();
    jobs = MockJobsRepository();
    facts = MockFactsRepository();
    devices = MockDevicesRepository();
    push = FakePushMessaging();
    when(() => auth.sessionExpired).thenAnswer((_) => const Stream.empty());
    when(() => jobs.getJobs()).thenAnswer((_) async => const Right([]));
    when(
      () => devices.register(any()),
    ).thenAnswer((_) async => const Right(null));
    when(
      () => devices.unregister(any()),
    ).thenAnswer((_) async => const Right(null));
    sl
      ..registerSingleton<AuthRepository>(auth)
      ..registerSingleton<JobsRepository>(jobs)
      ..registerSingleton<FactsRepository>(facts)
      ..registerSingleton<DevicesRepository>(devices)
      ..registerSingleton<PushMessaging>(push);
    registerUseCasesAndBlocs();
  });

  tearDown(() => sl.reset());

  /// Signed in with one job, `job-1`, whose page can open.
  void signedInWithOneJob() {
    final job = JobModel.fromJson(jobJson());
    when(
      () => auth.getCurrentUser(),
    ).thenAnswer((_) async => const Right(user));
    when(() => jobs.getJobs()).thenAnswer((_) async => Right([job]));
    when(() => jobs.getJob('job-1')).thenAnswer((_) async => Right(job));
    when(() => facts.getFacts()).thenAnswer((_) async => const Right([]));
  }

  Future<void> openApp(WidgetTester tester) async {
    await sl<PushCubit>().start(); // main.dart starts push at launch
    sl<AuthBloc>().add(const AuthStarted());
    await tester.pumpWidget(const JobHuntApp());
    await tester.pumpAndSettle();
  }

  testWidgets('a saved session opens the board', (tester) async {
    when(
      () => auth.getCurrentUser(),
    ).thenAnswer((_) async => const Right(user));
    await openApp(tester);
    expect(find.text('Your jobs'), findsOneWidget);
  });

  testWidgets('no session opens the sign-in page', (tester) async {
    when(
      () => auth.getCurrentUser(),
    ).thenAnswer((_) async => const Right(null));
    await openApp(tester);
    expect(find.byType(LoginView), findsOneWidget);
  });

  testWidgets('offline shows why and lets the user try again', (tester) async {
    when(() => auth.getCurrentUser()).thenAnswer(
      (_) async => const Left(
        NetworkFailure('Could not reach JobHunt at http://test.local.'),
      ),
    );
    await openApp(tester);
    expect(
      find.text('Could not reach JobHunt at http://test.local.'),
      findsOneWidget,
    );
    expect(
      find.text(
        'Start JobHunt on your computer (docker compose up), then try again.',
      ),
      findsOneWidget,
    );

    when(
      () => auth.getCurrentUser(),
    ).thenAnswer((_) async => const Right(user));
    await tester.tap(find.widgetWithText(FilledButton, 'Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Your jobs'), findsOneWidget);
  });

  testWidgets('tapping a job opens its page, and back returns to the board', (
    tester,
  ) async {
    final job = JobModel.fromJson(jobJson());
    when(
      () => auth.getCurrentUser(),
    ).thenAnswer((_) async => const Right(user));
    when(() => jobs.getJobs()).thenAnswer((_) async => Right([job]));
    when(() => jobs.getJob('job-1')).thenAnswer((_) async => Right(job));
    when(() => facts.getFacts()).thenAnswer((_) async => const Right([]));
    await openApp(tester);

    await tester.tap(find.text('Flutter Developer'));
    await tester.pumpAndSettle();
    expect(find.text('AI analysis'), findsOneWidget);

    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('Your jobs'), findsOneWidget);
    verify(() => jobs.getJobs()).called(2); // reloaded on the way back
  });

  testWidgets('the session ending on a job page goes to sign-in cleanly', (
    tester,
  ) async {
    final job = JobModel.fromJson(jobJson());
    when(
      () => auth.getCurrentUser(),
    ).thenAnswer((_) async => const Right(user));
    when(() => auth.logout()).thenAnswer((_) async => const Right(null));
    when(() => jobs.getJobs()).thenAnswer((_) async => Right([job]));
    when(() => jobs.getJob('job-1')).thenAnswer((_) async => Right(job));
    when(() => facts.getFacts()).thenAnswer((_) async => const Right([]));
    await openApp(tester);
    await tester.tap(find.text('Flutter Developer'));
    await tester.pumpAndSettle();

    sl<AuthBloc>().add(const AuthLogoutRequested());
    await tester.pumpAndSettle();

    expect(find.byType(LoginView), findsOneWidget);
  });

  testWidgets('signing out goes back to the sign-in page', (tester) async {
    when(
      () => auth.getCurrentUser(),
    ).thenAnswer((_) async => const Right(user));
    when(() => auth.logout()).thenAnswer((_) async => const Right(null));
    await openApp(tester);
    sl<AuthBloc>().add(const AuthLogoutRequested());
    await tester.pumpAndSettle();
    expect(find.byType(LoginView), findsOneWidget);
  });

  group('reminders', () {
    testWidgets('a saved session registers the phone', (tester) async {
      signedInWithOneJob();
      await openApp(tester);

      verify(() => devices.register('fid-a')).called(1);
    });

    testWidgets('tapping a notification opens the job', (tester) async {
      signedInWithOneJob();
      await openApp(tester);

      push.opened.add('job-1');
      await tester.pumpAndSettle();
      expect(find.byType(JobDetailView), findsOneWidget);

      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text('Your jobs'), findsOneWidget);
    });

    testWidgets(
      'a notification that launched the app opens the job after the session check',
      (tester) async {
        signedInWithOneJob();
        final session = Completer<Either<Failure, User?>>();
        when(() => auth.getCurrentUser()).thenAnswer((_) => session.future);
        await sl<PushCubit>().start();
        push.opened.add('job-1'); // the tap that launched the app
        sl<AuthBloc>().add(const AuthStarted());
        await tester.pumpWidget(const JobHuntApp());
        await tester.pump();
        expect(find.byType(JobDetailView), findsNothing);

        session.complete(const Right(user));
        await tester.pumpAndSettle();
        expect(find.byType(JobDetailView), findsOneWidget);
      },
    );

    testWidgets('a notice in the foreground shows a SnackBar with Open', (
      tester,
    ) async {
      signedInWithOneJob();
      await openApp(tester);

      push.notices.add(
        const PushNotice(
          title: 'Interview in 1 hour',
          body: 'Flutter Developer at Invented Co',
          jobId: 'job-1',
        ),
      );
      await tester.pumpAndSettle(); // the SnackBar slides in
      expect(
        find.text('Interview in 1 hour: Flutter Developer at Invented Co'),
        findsOneWidget,
      );

      await tester.tap(find.widgetWithText(SnackBarAction, 'Open'));
      await tester.pumpAndSettle();
      expect(find.byType(JobDetailView), findsOneWidget);
    });

    testWidgets('signing out unregisters the phone', (tester) async {
      signedInWithOneJob();
      when(() => auth.logout()).thenAnswer((_) async => const Right(null));
      await openApp(tester);

      sl<AuthBloc>().add(const AuthLogoutRequested());
      await tester.pumpAndSettle();

      verify(() => devices.unregister('fid-a')).called(1);
      expect(push.unregistered, isTrue);
      expect(find.byType(LoginView), findsOneWidget);
    });
  });
}
