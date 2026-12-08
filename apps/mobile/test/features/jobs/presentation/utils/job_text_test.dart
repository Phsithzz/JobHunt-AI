import 'package:flutter_test/flutter_test.dart';
import 'package:jobhunt_mobile/features/jobs/data/models/job_model.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job_extraction.dart';
import 'package:jobhunt_mobile/features/jobs/domain/entities/job_match.dart';
import 'package:jobhunt_mobile/features/jobs/presentation/utils/job_text.dart';

import '../../../../support/fixtures.dart';

JobMatch match({int preferredTotal = 2}) => JobMatch(
  score: 72,
  required: const Coverage(matched: 4, total: 6),
  preferred: Coverage(
    matched: preferredTotal == 0 ? 0 : 1,
    total: preferredTotal,
  ),
  skills: const [],
  recommendedProjects: const [],
  rejectedCitations: 0,
);

void main() {
  group('jobTitle', () {
    test('the title when there is one', () {
      expect(jobTitle(JobModel.fromJson(jobJson())), 'Flutter Developer');
    });
    test('Analysing… while the analysis is queued', () {
      final job = JobModel.fromJson(
        jobJson(title: null, extractionStatus: 'QUEUED'),
      );
      expect(jobTitle(job), 'Analysing…');
    });
    test('Analysing… while the analysis runs', () {
      final job = JobModel.fromJson(
        jobJson(title: null, extractionStatus: 'RUNNING'),
      );
      expect(jobTitle(job), 'Analysing…');
    });
    test('Untitled job when the analysis failed', () {
      final job = JobModel.fromJson(
        jobJson(title: null, extractionStatus: 'FAILED'),
      );
      expect(jobTitle(job), 'Untitled job');
    });
  });

  test('formatExperience', () {
    expect(formatExperience(2, 4), '2–4 years');
    expect(formatExperience(0, null), 'No experience required');
    expect(formatExperience(3, null), '3+ years');
    expect(formatExperience(null, 5), 'Up to 5 years');
    expect(formatExperience(null, null), '—');
  });

  test('formatSalary', () {
    expect(
      formatSalary(
        const Salary(min: 25000, max: 35000, currency: 'THB', period: 'month'),
      ),
      '25,000–35,000 THB / month',
    );
    expect(formatSalary(const Salary()), 'Not stated');
    expect(
      formatSalary(const Salary(min: 25000, currency: 'THB', period: 'month')),
      'From 25,000 THB / month',
    );
    expect(formatSalary(const Salary(max: 1200000)), 'Up to 1,200,000');
    expect(
      formatSalary(const Salary(min: 450, period: 'day')),
      'From 450 / day',
    );
    expect(formatSalary(const Salary(min: 1500.5)), 'From 1,500.5');
  });

  test('formatJobSalary', () {
    expect(formatJobSalary(25000, 35000), '25,000–35,000 THB / month');
    expect(formatJobSalary(25000, null), 'From 25,000 THB / month');
    expect(formatJobSalary(null, null), isNull);
  });

  test('coverageText', () {
    expect(coverageText(match()), '4 of 6 required · 1 of 2 preferred');
    expect(coverageText(match(preferredTotal: 0)), '4 of 6 required');
  });

  test('rejectedText', () {
    expect(rejectedText(0), isNull);
    expect(
      rejectedText(1),
      'The AI cited 1 fact that does not exist; it was ignored.',
    );
    expect(
      rejectedText(2),
      'The AI cited 2 facts that do not exist; they were ignored.',
    );
  });

  test('leadWithText', () {
    expect(leadWithText(const []), isNull);
    expect(
      leadWithText(const [
        RecommendedProject(project: 'Recipe App', skills: 3),
        RecommendedProject(project: 'Weather App', skills: 1),
      ]),
      'Lead with: Recipe App (3 skills), Weather App (1 skill)',
    );
  });

  test('optionLabel and workModeLabel', () {
    expect(optionLabel('full-time'), 'Full-time');
    expect(optionLabel('junior'), 'Junior');
    expect(optionLabel('unknown'), 'Not stated');
    expect(workModeLabel('onsite'), 'On-site');
    expect(workModeLabel('hybrid'), 'Hybrid');
    expect(workModeLabel('remote'), 'Remote');
    expect(workModeLabel('unknown'), 'Not stated');
  });

  test('formatInterview shows the local day, date and 24-hour time', () {
    expect(formatInterview(DateTime(2026, 12, 9, 10)), 'Wed 9 Dec, 10:00');
    expect(formatInterview(DateTime(2026, 12, 9, 9, 5)), 'Wed 9 Dec, 09:05');
    expect(
      formatInterview(DateTime(2026, 12, 31, 23, 30)),
      'Thu 31 Dec, 23:30',
    );
    expect(
      formatInterview(DateTime(2026, 12, 9, 10).toUtc()),
      'Wed 9 Dec, 10:00',
    );
  });

  test('formatDate uses the local date', () {
    expect(formatDate(DateTime(2026, 12, 8, 23, 59)), '2026-12-08');
    expect(formatDate(DateTime(2026, 1, 5)), '2026-01-05');
  });

  test('JobStatus labels', () {
    expect(JobStatus.values.map((s) => s.label), [
      'Saved',
      'Applied',
      'Interview',
      'Offer',
      'Rejected',
    ]);
  });
}
