import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/core/errors/failures.dart';
import 'package:jobhunt_mobile/core/usecase/usecase.dart';
import 'package:jobhunt_mobile/features/facts/domain/entities/fact.dart';
import 'package:jobhunt_mobile/features/facts/domain/repositories/facts_repository.dart';
import 'package:jobhunt_mobile/features/facts/domain/usecases/get_facts.dart';
import 'package:mocktail/mocktail.dart';

class MockFactsRepository extends Mock implements FactsRepository {}

void main() {
  test('returns what the repository returns', () async {
    final repository = MockFactsRepository();
    const facts = [
      Fact(
        id: 'fact-1',
        project: 'Recipe App',
        statement: 'Built the Recipe App screens in Flutter.',
        source: null,
        tags: [],
      ),
    ];
    when(
      () => repository.getFacts(),
    ).thenAnswer((_) async => const Right(facts));
    expect(
      await GetFacts(repository)(const NoParams()),
      const Right<Failure, List<Fact>>(facts),
    );
  });
}
