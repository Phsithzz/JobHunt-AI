import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/features/notifications/domain/usecases/register_device.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/mocks.dart';

void main() {
  test('registers the given token', () async {
    final repository = MockDevicesRepository();
    when(
      () => repository.register('fid-a'),
    ).thenAnswer((_) async => const Right(null));

    expect(
      await RegisterDevice(repository)(const DeviceParams('fid-a')),
      const Right<Failure, void>(null),
    );
    verify(() => repository.register('fid-a')).called(1);
  });
}
