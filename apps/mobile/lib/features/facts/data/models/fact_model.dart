import '../../../../core/utils/json.dart';
import '../../domain/entities/fact.dart';

/// A [Fact] read from the api's JSON (`factSchema` in `packages/shared/src/facts.ts`).
class FactModel extends Fact {
  const FactModel({
    required super.id,
    required super.project,
    required super.statement,
    required super.source,
    required super.tags,
  });

  factory FactModel.fromJson(Object? json) {
    if (json case {
      'id': String id,
      'project': String project,
      'statement': String statement,
      'source': String? source,
      'tags': final Object? tags,
    }) {
      return FactModel(
        id: id,
        project: project,
        statement: statement,
        source: source,
        tags: stringList(tags),
      );
    }
    throw const FormatException('fact');
  }

  static List<FactModel> listFromJson(Object? json) =>
      jsonList(json).map(FactModel.fromJson).toList();
}
