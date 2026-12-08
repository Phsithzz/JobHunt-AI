import 'package:flutter/material.dart';

import '../../../facts/domain/entities/fact.dart';
import '../../../facts/presentation/widgets/fact_chip.dart';
import '../../domain/entities/job.dart';
import '../../domain/entities/job_match.dart';
import '../utils/job_text.dart';
import 'ai_badge.dart';
import 'section.dart';

/// How the user's facts cover the job's skills (the web app's MatchPanel, read-only).
class MatchSection extends StatelessWidget {
  const MatchSection({super.key, required this.job, required this.facts});

  final Job job;
  final Map<String, Fact> facts;

  @override
  Widget build(BuildContext context) {
    final match = job.match;
    return Section(
      title: 'Match with my facts',
      badge: AiBadge(
        status: job.matchStatus,
        runningText: 'Matching',
        failedText: 'Match failed',
      ),
      children: [
        if (job.matchStatus == AiStatus.failed && job.matchError != null)
          ErrorText(job.matchError!),
        if (match == null && !job.matchStatus.busy)
          const Text('Not matched yet. Run Match in the web app.'),
        if (match != null) ..._result(context, match),
      ],
    );
  }

  List<Widget> _result(BuildContext context, JobMatch match) {
    final lead = leadWithText(match.recommendedProjects);
    final rejected = rejectedText(match.rejectedCitations);
    return [
      if (job.matchStale)
        const Note('Your facts or the post analysis changed since this match.'),
      Row(
        crossAxisAlignment: CrossAxisAlignment.baseline,
        textBaseline: TextBaseline.alphabetic,
        children: [
          Text(
            '${match.score}',
            style: Theme.of(context).textTheme.displaySmall,
          ),
          const SizedBox(width: 12),
          Expanded(child: Text(coverageText(match))),
        ],
      ),
      const SizedBox(height: 8),
      for (final item in match.skills) _SkillRow(item: item, facts: facts),
      if (lead != null)
        Padding(padding: const EdgeInsets.only(top: 8), child: Text(lead)),
      if (rejected != null)
        Padding(padding: const EdgeInsets.only(top: 8), child: Text(rejected)),
    ];
  }
}

class _SkillRow extends StatelessWidget {
  const _SkillRow({required this.item, required this.facts});

  final MatchedSkill item;
  final Map<String, Fact> facts;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final matched = item.hasEvidence;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Semantics(
                label: matched ? 'Has evidence' : 'No evidence',
                child: ExcludeSemantics(
                  child: Text(
                    matched ? '✓' : '✗',
                    style: TextStyle(
                      color: matched
                          ? Colors.green.shade700
                          : theme.colorScheme.error,
                    ),
                  ),
                ),
              ),
              Text(
                item.skill,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              Text(item.kind, style: theme.textTheme.labelSmall),
              if (matched)
                for (final id in item.factIds)
                  if (facts[id] case final fact?)
                    FactChip(fact)
                  else
                    const DeletedFactChip()
              else
                ErrorText('No evidence'),
            ],
          ),
          if (item.reason case final reason?)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(reason, style: theme.textTheme.bodySmall),
            ),
        ],
      ),
    );
  }
}
