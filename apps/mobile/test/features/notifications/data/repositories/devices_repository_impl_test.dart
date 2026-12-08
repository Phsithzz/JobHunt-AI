import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/network/api_exception.dart';
import 'package:jobhunt_mobile/features/notifications/data/datasources/devices_remote_data_source.dart';
import 'package:jobhunt_mobile/features/notifications/data/repositories/devices_repository_impl.dart';
import 'package:mocktail/mocktail.dart';

class MockDevicesRemoteDataSource extends Mock
    implements DevicesRemoteDataSource {}

void main() {
  late MockDevicesRemoteDataSource remote;
  late DevicesRepositoryImpl repository;
  const offline = ApiException(
    ApiErrorKind.network,
    'Could not reach JobHunt at http://test.local.',
  );

  setUp(() {
    remote = MockDevicesRemoteDataSource();
    repository = DevicesRepositoryImpl(remote: remote);
  });

  test('register: Right on success, a Failure on an ApiException', () async {
    when(() => remote.register('fid-a')).thenAnswer((_) async {});
    expect(
      await repository.register('fid-a'),
      const Right<Failure, void>(null),
    );

    when(() => remote.register('fid-a')).thenThrow(offline);
    expect(
      await repository.register('fid-a'),
      const Left<Failure, void>(
        NetworkFailure('Could not reach JobHunt at http://test.local.'),
      ),
    );
  });

  test('unregister: Right on success, a Failure on an ApiException', () async {
    when(() => remote.unregister('fid-a')).thenAnswer((_) async {});
    expect(
      await repository.unregister('fid-a'),
      const Right<Failure, void>(null),
    );

    when(() => remote.unregister('fid-a')).thenThrow(offline);
    expect(await repository.unregister('fid-a'), isA<Left<Failure, void>>());
  });
}
