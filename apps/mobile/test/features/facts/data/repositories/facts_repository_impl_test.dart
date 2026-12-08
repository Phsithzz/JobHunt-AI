import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/network/api_exception.dart';
import 'package:jobhunt_mobile/features/facts/data/datasources/facts_remote_data_source.dart';
import 'package:jobhunt_mobile/features/facts/data/models/fact_model.dart';
import 'package:jobhunt_mobile/features/facts/data/repositories/facts_repository_impl.dart';
import 'package:mocktail/mocktail.dart';

import '../../../../support/fixtures.dart';

class MockFactsRemoteDataSource extends Mock implements FactsRemoteDataSource {}

void main() {
  late MockFactsRemoteDataSource remote;
  late FactsRepositoryImpl repository;

  setUp(() {
    remote = MockFactsRemoteDataSource();
    repository = FactsRepositoryImpl(remote: remote);
  });

  test('returns the facts on success', () async {
    final facts = [FactModel.fromJson(factJson())];
    when(() => remote.getFacts()).thenAnswer((_) async => facts);
    expect(await repository.getFacts(), Right<Failure, List<FactModel>>(facts));
  });

  test('turns an ApiException into a Failure', () async {
    when(() => remote.getFacts()).thenThrow(
      const ApiException(
        ApiErrorKind.network,
        'Could not reach JobHunt at http://test.local.',
      ),
    );
    expect(
      await repository.getFacts(),
      const Left<Failure, Object>(
        NetworkFailure('Could not reach JobHunt at http://test.local.'),
      ),
    );
  });
}
