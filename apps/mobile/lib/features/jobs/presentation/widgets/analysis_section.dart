import 'package:flutter/material.dart';

import '../../domain/entities/job.dart';
import '../../domain/entities/job_extraction.dart';
import '../utils/job_text.dart';
import 'ai_badge.dart';
import 'section.dart';

/// What the AI read out of the post (the web app's ExtractionPanel, without the buttons).
class AnalysisSection extends StatelessWidget {
  const AnalysisSection({super.key, required this.job});

  final Job job;

  @override
  Widget build(BuildContext context) {
    final extraction = job.extraction;
    return Section(
      title: 'AI analysis',
      badge: AiBadge(status: job.extractionStatus),
      children: [
        if (job.extractionStale && !job.extractionStatus.busy)
          const Note('The post changed after this analysis.'),
        if (job.extractionStatus == AiStatus.none)
          const Text('Not analysed yet. Analyse it in the web app.'),
        if (job.extractionStatus == AiStatus.failed)
          ErrorText(job.extractionError ?? 'The analysis failed.'),
        if (job.extractionStatus == AiStatus.done && extraction != null)
          _Details(extraction),
      ],
    );
  }
}

class _Details extends StatelessWidget {
  const _Details(this.data);

  final JobExtraction data;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _Field('Required skills', _Skills(data.requiredSkills)),
        _Field('Preferred skills', _Skills(data.preferredSkills)),
        _Field(
          'Experience',
          Text(
            formatExperience(
              data.yearsOfExperienceMin,
              data.yearsOfExperienceMax,
            ),
          ),
        ),
        _Field('Salary', Text(formatSalary(data.salary))),
        _Field('Location', Text(data.location ?? 'Not stated')),
        _Field('Work mode', Text(workModeLabel(data.workMode))),
        _Field('Seniority', Text(optionLabel(data.seniority))),
        _Field('Employment', Text(optionLabel(data.employmentType))),
      ],
    );
  }
}

class _Field extends StatelessWidget {
  const _Field(this.label, this.value);

  final String label;
  final Widget value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: Theme.of(context).textTheme.labelMedium),
          const SizedBox(height: 4),
          value,
        ],
      ),
    );
  }
}

class _Skills extends StatelessWidget {
  const _Skills(this.skills);

  final List<String> skills;

  @override
  Widget build(BuildContext context) {
    if (skills.isEmpty) return const Text('None listed');
    return Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [
        for (final skill in skills)
          Chip(label: Text(skill), visualDensity: VisualDensity.compact),
      ],
    );
  }
}
