import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/features/facts/data/models/fact_model.dart';

import '../../../../support/fixtures.dart';

void main() {
  test('reads a list of facts', () {
    final facts = FactModel.listFromJson([factJson()]);
    expect(facts, hasLength(1));
    expect(
      facts.single,
      const FactModel(
        id: 'fact-1',
        project: 'Recipe App',
        statement: 'Built the Recipe App screens in Flutter.',
        source: 'https://example.com/recipe-app',
        tags: ['Flutter'],
      ),
    );
  });

  test('a fact without a source', () {
    final fact = FactModel.fromJson(factJson()..['source'] = null);
    expect(fact.source, isNull);
  });

  test('tags that are not a list are rejected', () {
    expect(
      () => FactModel.fromJson(factJson()..['tags'] = 'x'),
      throwsFormatException,
    );
  });

  test('a fact without an id is rejected', () {
    expect(
      () => FactModel.fromJson(factJson()..remove('id')),
      throwsFormatException,
    );
  });

  test('an answer that is not a list is rejected', () {
    expect(() => FactModel.listFromJson(factJson()), throwsFormatException);
  });
}
