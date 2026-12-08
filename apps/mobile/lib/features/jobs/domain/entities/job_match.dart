import 'package:equatable/equatable.dart';

class Coverage extends Equatable {
  const Coverage({required this.matched, required this.total});

  final int matched;
  final int total;

  @override
  List<Object?> get props => [matched, total];
}

/// One skill of the post and the user's facts that show it (none: no evidence).
class MatchedSkill extends Equatable {
  const MatchedSkill({
    required this.skill,
    required this.kind,
    required this.factIds,
    required this.reason,
  });

  final String skill;

  /// `required` or `preferred`.
  final String kind;
  final List<String> factIds;
  final String? reason;

  bool get hasEvidence => factIds.isNotEmpty;

  @override
  List<Object?> get props => [skill, kind, factIds, reason];
}

class RecommendedProject extends Equatable {
  const RecommendedProject({required this.project, required this.skills});

  final String project;

  /// How many of the post's skills this project covers.
  final int skills;

  @override
  List<Object?> get props => [project, skills];
}

/// How the user's facts cover a job's skills (`jobMatchSchema` in `packages/shared`).
class JobMatch extends Equatable {
  const JobMatch({
    required this.score,
    required this.required,
    required this.preferred,
    required this.skills,
    required this.recommendedProjects,
    required this.rejectedCitations,
  });

  /// 0–100.
  final int score;
  final Coverage required;
  final Coverage preferred;
  final List<MatchedSkill> skills;
  final List<RecommendedProject> recommendedProjects;

  /// Facts the AI cited that it was never shown; the api dropped them.
  final int rejectedCitations;

  @override
  List<Object?> get props => [
    score,
    required,
    preferred,
    skills,
    recommendedProjects,
    rejectedCitations,
  ];
}
