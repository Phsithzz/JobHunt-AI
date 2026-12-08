import '../../../../core/utils/json.dart';
import '../../domain/entities/job.dart';
import 'job_extraction_model.dart';
import 'job_match_model.dart';

/// A [Job] read from the api's JSON (`jobSchema` in `packages/shared/src/jobs.ts`).
class JobModel extends Job {
  const JobModel({
    required super.id,
    required super.title,
    required super.company,
    required super.sourceUrl,
    required super.rawText,
    required super.salaryMin,
    required super.salaryMax,
    required super.status,
    required super.appliedAt,
    required super.interviewAt,
    required super.notes,
    required super.updatedAt,
    required super.extractionStatus,
    required super.extraction,
    required super.extractionError,
    required super.extractionStale,
    required super.matchStatus,
    required super.match,
    required super.matchError,
    required super.matchStale,
  });

  factory JobModel.fromJson(Object? json) {
    if (json case {
      'id': String id,
      'title': String? title,
      'company': String? company,
      'sourceUrl': String? sourceUrl,
      'rawText': String rawText,
      'salaryMin': int? salaryMin,
      'salaryMax': int? salaryMax,
      'status': String status,
      'appliedAt': final Object? appliedAt,
      'interviewAt': final Object? interviewAt,
      'notes': String? notes,
      'updatedAt': final Object? updatedAt,
      'extractionStatus': String extractionStatus,
      'extraction': final Object? extraction,
      'extractionError': String? extractionError,
      'extractionStale': bool extractionStale,
      'matchStatus': String matchStatus,
      'match': final Object? match,
      'matchError': String? matchError,
      'matchStale': bool matchStale,
    }) {
      return JobModel(
        id: id,
        title: title,
        company: company,
        sourceUrl: sourceUrl,
        rawText: rawText,
        salaryMin: salaryMin,
        salaryMax: salaryMax,
        status: jobStatusFromApi(status),
        appliedAt: optionalDateTime(appliedAt),
        interviewAt: optionalDateTime(interviewAt),
        notes: notes,
        updatedAt: dateTime(updatedAt),
        extractionStatus: aiStatusFromApi(extractionStatus),
        extraction: extraction == null
            ? null
            : JobExtractionModel.fromJson(extraction),
        extractionError: extractionError,
        extractionStale: extractionStale,
        matchStatus: aiStatusFromApi(matchStatus),
        match: match == null ? null : JobMatchModel.fromJson(match),
        matchError: matchError,
        matchStale: matchStale,
      );
    }
    throw const FormatException('job');
  }

  static List<JobModel> listFromJson(Object? json) =>
      jsonList(json).map(JobModel.fromJson).toList();
}

JobStatus jobStatusFromApi(String value) => JobStatus.values.firstWhere(
  (status) => status.apiValue == value,
  orElse: () => throw FormatException('Unknown job status: $value'),
);

AiStatus aiStatusFromApi(String value) => AiStatus.values.firstWhere(
  (status) => status.apiValue == value,
  orElse: () => throw FormatException('Unknown AI status: $value'),
);
