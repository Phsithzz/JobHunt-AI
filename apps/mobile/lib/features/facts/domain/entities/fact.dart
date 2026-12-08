import 'package:equatable/equatable.dart';

/// A checkable statement about something the user did in a project.
class Fact extends Equatable {
  const Fact({
    required this.id,
    required this.project,
    required this.statement,
    required this.source,
    required this.tags,
  });

  final String id;
  final String project;
  final String statement;

  /// Where it can be checked (a repo, a link), if anywhere.
  final String? source;
  final List<String> tags;

  @override
  List<Object?> get props => [id, project, statement, source, tags];
}
