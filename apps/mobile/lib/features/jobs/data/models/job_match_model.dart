import '../../../../core/utils/json.dart';
import '../../domain/entities/job_match.dart';

class JobMatchModel extends JobMatch {
  const JobMatchModel({
    required super.score,
    required super.required,
    required super.preferred,
    required super.skills,
    required super.recommendedProjects,
    required super.rejectedCitations,
  });

  factory JobMatchModel.fromJson(Object? json) {
    if (json case {
      'score': int score,
      'required': final Object? required,
      'preferred': final Object? preferred,
      'skills': final Object? skills,
      'recommendedProjects': final Object? projects,
      'rejectedCitations': int rejectedCitations,
    }) {
      return JobMatchModel(
        score: score,
        required: _coverage(required),
        preferred: _coverage(preferred),
        skills: jsonList(skills).map(_skill).toList(),
        recommendedProjects: jsonList(projects).map(_project).toList(),
        rejectedCitations: rejectedCitations,
      );
    }
    throw const FormatException('match');
  }

  static Coverage _coverage(Object? json) => switch (json) {
    {'matched': int matched, 'total': int total} => Coverage(
      matched: matched,
      total: total,
    ),
    _ => throw const FormatException('coverage'),
  };

  static MatchedSkill _skill(Object? json) => switch (json) {
    {
      'skill': String skill,
      'kind': String kind,
      'factIds': final Object? factIds,
      'reason': String? reason,
    } =>
      MatchedSkill(
        skill: skill,
        kind: kind,
        factIds: stringList(factIds),
        reason: reason,
      ),
    _ => throw const FormatException('skill'),
  };

  static RecommendedProject _project(Object? json) => switch (json) {
    {'project': String project, 'skills': int skills} => RecommendedProject(
      project: project,
      skills: skills,
    ),
    _ => throw const FormatException('project'),
  };
}
