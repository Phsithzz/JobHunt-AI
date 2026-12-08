import 'package:equatable/equatable.dart';

class Salary extends Equatable {
  const Salary({this.min, this.max, this.currency, this.period});

  final num? min;
  final num? max;

  /// ISO 4217 code, e.g. `THB`.
  final String? currency;

  /// `hour`, `day`, `month` or `year`.
  final String? period;

  @override
  List<Object?> get props => [min, max, currency, period];
}

/// What the AI read out of a job post (`jobExtractionSchema` in `packages/shared`).
class JobExtraction extends Equatable {
  const JobExtraction({
    required this.title,
    required this.company,
    required this.seniority,
    required this.employmentType,
    required this.yearsOfExperienceMin,
    required this.yearsOfExperienceMax,
    required this.salary,
    required this.location,
    required this.workMode,
    required this.requiredSkills,
    required this.preferredSkills,
  });

  final String title;
  final String? company;

  /// `intern`, `junior`, `mid`, `senior`, `lead` or `unknown`.
  final String seniority;

  /// `full-time`, `part-time`, `contract`, `internship` or `unknown`.
  final String employmentType;
  final int? yearsOfExperienceMin;
  final int? yearsOfExperienceMax;
  final Salary salary;
  final String? location;

  /// `onsite`, `hybrid`, `remote` or `unknown`.
  final String workMode;
  final List<String> requiredSkills;
  final List<String> preferredSkills;

  @override
  List<Object?> get props => [
    title,
    company,
    seniority,
    employmentType,
    yearsOfExperienceMin,
    yearsOfExperienceMax,
    salary,
    location,
    workMode,
    requiredSkills,
    preferredSkills,
  ];
}
