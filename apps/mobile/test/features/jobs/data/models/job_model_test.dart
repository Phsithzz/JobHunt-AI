import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';

import '../../../../support/fixtures.dart';

void main() {
  test('reads a job with its analysis and match', () {
    final job = JobModel.fromJson(jobJson());
    expect(job.id, 'job-1');
    expect(job.title, 'Flutter Developer');
    expect(job.company, 'Acme Co., Ltd.');
    expect(job.status, JobStatus.saved);
    expect(job.salaryMin, 25000);
    expect(job.appliedAt, isNull);
    expect(job.updatedAt, DateTime.utc(2026, 12, 2, 10, 30));
    expect(job.extractionStatus, AiStatus.done);
    expect(job.extraction!.requiredSkills, ['Flutter', 'Dart', 'การทดสอบ']);
    expect(job.extraction!.salary.currency, 'THB');
    expect(job.extraction!.yearsOfExperienceMin, 2);
    expect(job.matchStatus, AiStatus.done);
    expect(job.match!.score, 72);
    expect(job.match!.required.matched, 4);
    expect(job.match!.skills.first.factIds, ['fact-1']);
    expect(job.match!.skills.last.reason, isNull);
    expect(job.match!.recommendedProjects.single.project, 'Recipe App');
  });

  test('reads the interview time as UTC, and none', () {
    final job = JobModel.fromJson(
      jobJson(interviewAt: '2026-12-09T03:00:00.000Z'),
    );
    expect(job.interviewAt, DateTime.utc(2026, 12, 9, 3));
    expect(JobModel.fromJson(jobJson()).interviewAt, isNull);
  });

  test('a job that was never analysed or matched', () {
    final job = JobModel.fromJson(
      jobJson(withMatch: false, extractionStatus: 'NONE')
        ..['extraction'] = null,
    );
    expect(job.extraction, isNull);
    expect(job.match, isNull);
    expect(job.extractionStatus, AiStatus.none);
    expect(job.matchStatus, AiStatus.none);
  });

  test('reads every status', () {
    expect([
      for (final status in [
        'SAVED',
        'APPLIED',
        'INTERVIEW',
        'OFFER',
        'REJECTED',
      ])
        JobModel.fromJson(jobJson(status: status)).status,
    ], JobStatus.values);
  });

  test('an unknown status is rejected', () {
    expect(
      () => JobModel.fromJson(jobJson(status: 'ARCHIVED')),
      throwsFormatException,
    );
  });

  test('a score given as a string is rejected', () {
    final json = jobJson();
    (json['match']! as Map<String, Object?>)['score'] = '72';
    expect(() => JobModel.fromJson(json), throwsFormatException);
  });

  test('a job without an id is rejected', () {
    expect(
      () => JobModel.fromJson(jobJson()..remove('id')),
      throwsFormatException,
    );
  });

  test('reads a list of jobs', () {
    final jobs = JobModel.listFromJson([jobJson(), jobJson(id: 'job-2')]);
    expect(jobs.map((job) => job.id), ['job-1', 'job-2']);
  });

  test('copyWith changes only the status', () {
    final job = JobModel.fromJson(jobJson());
    final moved = job.copyWith(status: JobStatus.applied);
    expect(moved.status, JobStatus.applied);
    expect(moved.id, job.id);
    expect(moved.match, job.match);
  });
}
