import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/usecase/usecase.dart';
import 'package:jobhunt_mobile/features/notifications/domain/usecases/unregister_this_device.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fake_push_messaging.dart';
import '../../../../support/mocks.dart';

void main() {
  late MockDevicesRepository repository;
  late FakePushMessaging messaging;

  UnregisterThisDevice build() =>
      UnregisterThisDevice(messaging: messaging, repository: repository);

  setUp(() async {
    repository = MockDevicesRepository();
    messaging = FakePushMessaging();
    await messaging.register(); // registered after sign-in
  });

  test('tells the api, then unregisters the phone from FCM', () async {
    when(() => repository.unregister('fid-a')).thenAnswer((_) async {
      expect(messaging.unregistered, isFalse); // the api hears first
      return const Right(null);
    });

    expect(await build()(const NoParams()), const Right<Failure, void>(null));
    verify(() => repository.unregister('fid-a')).called(1);
    expect(messaging.unregistered, isTrue);
  });

  test('the phone is unregistered even when the api cannot be told', () async {
    when(() => repository.unregister('fid-a')).thenAnswer(
      (_) async => const Left(NetworkFailure('Could not reach JobHunt.')),
    );

    expect(await build()(const NoParams()), const Right<Failure, void>(null));
    expect(messaging.unregistered, isTrue);
  });

  test(
    'FCM failing to unregister (offline) does not stop the sign-out',
    () async {
      when(
        () => repository.unregister('fid-a'),
      ).thenAnswer((_) async => const Right(null));
      messaging.unregisterError = Exception('SERVICE_NOT_AVAILABLE');

      expect(await build()(const NoParams()), const Right<Failure, void>(null));
    },
  );

  test('never registered in this run: nothing to tell the api', () async {
    await messaging.unregister();
    messaging.unregistered = false;

    expect(await build()(const NoParams()), const Right<Failure, void>(null));
    verifyNever(() => repository.unregister(any()));
    expect(messaging.unregistered, isTrue);
  });
}
