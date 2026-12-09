import 'package:equatable/equatable.dart';

import 'job_extraction.dart';
import 'job_match.dart';

/// The columns of the board, in order.
enum JobStatus {
  saved('SAVED', 'Saved'),
  applied('APPLIED', 'Applied'),
  interview('INTERVIEW', 'Interview'),
  offer('OFFER', 'Offer'),
  rejected('REJECTED', 'Rejected');

  const JobStatus(this.apiValue, this.label);

  /// How the api writes it.
  final String apiValue;
  final String label;
}

/// Where the AI analysis or the match of a job is.
enum AiStatus {
  none,
  queued,
  running,
  done,
  failed;

  String get apiValue => name.toUpperCase();

  /// Waiting in the queue or running.
  bool get busy => this == queued || this == running;
}

class Job extends Equatable {
  const Job({
    required this.id,
    required this.title,
    required this.company,
    required this.sourceUrl,
    required this.rawText,
    required this.salaryMin,
    required this.salaryMax,
    required this.status,
    required this.appliedAt,
    required this.interviewAt,
    required this.notes,
    required this.updatedAt,
    required this.extractionStatus,
    required this.extraction,
    required this.extractionError,
    required this.extractionStale,
    required this.matchStatus,
    required this.match,
    required this.matchError,
    required this.matchStale,
  });

  final String id;

  /// `null` until the user types it or the analysis fills it.
  final String? title;
  final String? company;
  final String? sourceUrl;

  /// The job post as pasted.
  final String rawText;
  final int? salaryMin;
  final int? salaryMax;
  final JobStatus status;
  final DateTime? appliedAt;

  /// When the interview starts; set in the web app.
  final DateTime? interviewAt;
  final String? notes;
  final DateTime updatedAt;
  final AiStatus extractionStatus;
  final JobExtraction? extraction;
  final String? extractionError;

  /// The post changed after the analysis.
  final bool extractionStale;
  final AiStatus matchStatus;
  final JobMatch? match;
  final String? matchError;

  /// The facts or the analysis changed after the match.
  final bool matchStale;

  Job copyWith({JobStatus? status}) => Job(
    id: id,
    title: title,
    company: company,
    sourceUrl: sourceUrl,
    rawText: rawText,
    salaryMin: salaryMin,
    salaryMax: salaryMax,
    status: status ?? this.status,
    appliedAt: appliedAt,
    interviewAt: interviewAt,
    notes: notes,
    updatedAt: updatedAt,
    extractionStatus: extractionStatus,
    extraction: extraction,
    extractionError: extractionError,
    extractionStale: extractionStale,
    matchStatus: matchStatus,
    match: match,
    matchError: matchError,
    matchStale: matchStale,
  );

  @override
  List<Object?> get props => [
    id,
    title,
    company,
    sourceUrl,
    rawText,
    salaryMin,
    salaryMax,
    status,
    appliedAt,
    interviewAt,
    notes,
    updatedAt,
    extractionStatus,
    extraction,
    extractionError,
    extractionStale,
    matchStatus,
    match,
    matchError,
    matchStale,
  ];
}
