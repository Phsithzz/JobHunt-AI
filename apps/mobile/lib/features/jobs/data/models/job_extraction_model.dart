import '../../../../core/utils/json.dart';
import '../../domain/entities/job_extraction.dart';

class JobExtractionModel extends JobExtraction {
  const JobExtractionModel({
    required super.title,
    required super.company,
    required super.seniority,
    required super.employmentType,
    required super.yearsOfExperienceMin,
    required super.yearsOfExperienceMax,
    required super.salary,
    required super.location,
    required super.workMode,
    required super.requiredSkills,
    required super.preferredSkills,
  });

  factory JobExtractionModel.fromJson(Object? json) {
    if (json case {
      'title': String title,
      'company': String? company,
      'seniority': String seniority,
      'employmentType': String employmentType,
      'yearsOfExperienceMin': int? yearsMin,
      'yearsOfExperienceMax': int? yearsMax,
      'salary': {
        'min': num? min,
        'max': num? max,
        'currency': String? currency,
        'period': String? period,
      },
      'location': String? location,
      'workMode': String workMode,
      'requiredSkills': final Object? requiredSkills,
      'preferredSkills': final Object? preferredSkills,
    }) {
      return JobExtractionModel(
        title: title,
        company: company,
        seniority: seniority,
        employmentType: employmentType,
        yearsOfExperienceMin: yearsMin,
        yearsOfExperienceMax: yearsMax,
        salary: Salary(min: min, max: max, currency: currency, period: period),
        location: location,
        workMode: workMode,
        requiredSkills: stringList(requiredSkills),
        preferredSkills: stringList(preferredSkills),
      );
    }
    throw const FormatException('extraction');
  }
}
