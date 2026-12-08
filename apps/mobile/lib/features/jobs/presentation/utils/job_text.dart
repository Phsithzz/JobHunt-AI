// The web app's text helpers (apps/web/src/lib/extraction.ts and match.ts), ported so both apps
// word things the same way.

import '../../domain/entities/job.dart';
import '../../domain/entities/job_extraction.dart';
import '../../domain/entities/job_match.dart';

/// A pasted-only job has no title until the analysis fills it.
String jobTitle(Job job) {
  final title = job.title;
  if (title != null && title.isNotEmpty) return title;
  return job.extractionStatus.busy ? 'Analysing…' : 'Untitled job';
}

String formatExperience(int? min, int? max) {
  if (min != null && max != null) return '$min–$max years';
  if (min == 0) return 'No experience required';
  if (min != null) return '$min+ years';
  if (max != null) return 'Up to $max years';
  return '—';
}

String formatSalary(Salary salary) {
  final Salary(:min, :max, :currency, :period) = salary;
  if (min == null && max == null) return 'Not stated';
  final unit = [?currency, if (period != null) '/ $period'].join(' ');
  final range = switch ((min, max)) {
    (final num min, final num max) => '${_amount(min)}–${_amount(max)}',
    (final num min, null) => 'From ${_amount(min)}',
    (null, final num max) => 'Up to ${_amount(max)}',
    _ => '',
  };
  return unit.isEmpty ? range : '$range $unit';
}

/// The salary the user typed on the job (always THB a month in the web form).
String? formatJobSalary(int? min, int? max) {
  if (min == null && max == null) return null;
  return formatSalary(
    Salary(min: min, max: max, currency: 'THB', period: 'month'),
  );
}

String coverageText(JobMatch match) {
  final required =
      '${match.required.matched} of ${match.required.total} required';
  if (match.preferred.total == 0) return required;
  return '$required · ${match.preferred.matched} of ${match.preferred.total} preferred';
}

/// `Lead with: Recipe App (3 skills), Weather App (1 skill)`, or `null` when there is none.
String? leadWithText(List<RecommendedProject> projects) {
  if (projects.isEmpty) return null;
  final list = projects
      .map(
        (p) =>
            '${p.project} (${p.skills} ${p.skills == 1 ? 'skill' : 'skills'})',
      )
      .join(', ');
  return 'Lead with: $list';
}

/// The note shown when the api dropped citations to facts the AI was never shown.
String? rejectedText(int count) {
  if (count == 0) return null;
  if (count == 1) {
    return 'The AI cited 1 fact that does not exist; it was ignored.';
  }
  return 'The AI cited $count facts that do not exist; they were ignored.';
}

/// `full-time` → `Full-time`; `unknown` → `Not stated`.
String optionLabel(String value) => value == 'unknown'
    ? 'Not stated'
    : value.isEmpty
    ? value
    : value[0].toUpperCase() + value.substring(1);

String workModeLabel(String value) => switch (value) {
  'onsite' => 'On-site',
  'hybrid' => 'Hybrid',
  'remote' => 'Remote',
  _ => 'Not stated',
};

/// The local date as `YYYY-MM-DD`.
String formatDate(DateTime date) {
  final local = date.toLocal();
  String two(int n) => n.toString().padLeft(2, '0');
  return '${local.year}-${two(local.month)}-${two(local.day)}';
}

const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const _months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/// `Wed 9 Dec, 10:00` in the phone's time zone: the shape the web and the reminder use.
String formatInterview(DateTime at) {
  final local = at.toLocal();
  String two(int n) => n.toString().padLeft(2, '0');
  final day =
      '${_weekdays[local.weekday - 1]} ${local.day} ${_months[local.month - 1]}';
  return '$day, ${two(local.hour)}:${two(local.minute)}';
}

/// `1200000` → `1,200,000`, like `toLocaleString('en-US')`.
String _amount(num value) {
  final text = value == value.truncate()
      ? value.truncate().toString()
      : value.toString();
  final [whole, ...fraction] = text.split('.');
  final negative = whole.startsWith('-');
  final digits = negative ? whole.substring(1) : whole;
  final grouped = StringBuffer(negative ? '-' : '');
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) grouped.write(',');
    grouped.write(digits[i]);
  }
  if (fraction.isNotEmpty) grouped.write('.${fraction.first}');
  return grouped.toString();
}
