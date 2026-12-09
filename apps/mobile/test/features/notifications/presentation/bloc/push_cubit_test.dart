import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/push/push_messaging.dart';
import 'package:jobhunt_mobile/features/notifications/domain/usecases/register_device.dart';
import 'package:jobhunt_mobile/features/notifications/presentation/bloc/push_cubit.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fake_push_messaging.dart';
import '../../../../support/mocks.dart';

/// Lets stream events and awaited futures run.
Future<void> settle() => Future<void>.delayed(Duration.zero);

void main() {
  late FakePushMessaging messaging;
  late MockDevicesRepository devices;
  late PushCubit cubit;

  const notice = PushNotice(
    title: 'Interview in 1 hour',
    body: 'Flutter developer at Invented Co',
    jobId: 'job-1',
  );

  setUp(() {
    messaging = FakePushMessaging();
    devices = MockDevicesRepository();
    when(
      () => devices.register(any()),
    ).thenAnswer((_) async => const Right(null));
    cubit = PushCubit(
      messaging: messaging,
      registerDevice: RegisterDevice(devices),
    );
  });

  tearDown(() => cubit.close());

  test('push is available once Firebase starts', () async {
    expect(cubit.state, const PushState());
    await cubit.start();
    expect(cubit.state, const PushState(available: true));
  });

  test('signed in: asks permission, then registers the id', () async {
    await cubit.start();
    await cubit.signedIn();

    expect(messaging.permissionRequests, 1);
    verify(() => devices.register('fid-a')).called(1);
  });

  test('signed in before Firebase finished starting still registers', () async {
    final starting = cubit.start();
    await cubit.signedIn();
    await starting;

    verify(() => devices.register('fid-a')).called(1);
  });

  test('a denied permission does not register', () async {
    messaging.granted = false;
    await cubit.start();
    await cubit.signedIn();

    expect(messaging.registrations, 0);
    verifyNever(() => devices.register(any()));
  });

  test('push unavailable keeps the app working', () async {
    messaging.available = false;
    await cubit.start();
    await cubit.signedIn();

    expect(cubit.state, const PushState());
    expect(messaging.permissionRequests, 0);
    verifyNever(() => devices.register(any()));
  });

  test('a new id is registered while signed in, not after signedOut', () async {
    await cubit.start();
    await cubit.signedIn();

    messaging.changes.add('fid-b');
    await settle();
    verify(() => devices.register('fid-b')).called(1);

    cubit.signedOut();
    messaging.changes.add('fid-c');
    await settle();
    verifyNever(() => devices.register('fid-c'));
  });

  test('a notice in the foreground is shown once', () async {
    await cubit.start();

    messaging.notices.add(notice);
    await settle();
    expect(cubit.state.notice, notice);

    cubit.noticeShown();
    expect(cubit.state.notice, isNull);
    expect(cubit.state.available, isTrue);
  });

  test('a tapped notification opens its job', () async {
    await cubit.start();

    messaging.opened.add('job-1');
    await settle();
    expect(cubit.state.openJobId, 'job-1');

    cubit.jobOpened();
    expect(cubit.state.openJobId, isNull);
  });
}
