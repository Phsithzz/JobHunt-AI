import 'package:flutter/material.dart';

import '../../domain/entities/job.dart';

/// Where an AI step is, as a small label. Shows nothing when it never ran or is done.
class AiBadge extends StatelessWidget {
  const AiBadge({
    super.key,
    required this.status,
    this.runningText = 'Analysing',
    this.failedText = 'Analysis failed',
  });

  final AiStatus status;
  final String runningText;
  final String failedText;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final (text, color) = switch (status) {
      AiStatus.none || AiStatus.done => (null, colors.outline),
      AiStatus.queued => ('Queued', colors.outline),
      AiStatus.running => (runningText, colors.primary),
      AiStatus.failed => (failedText, colors.error),
    };
    if (text == null) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        border: Border.all(color: color),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        text,
        style: Theme.of(context).textTheme.labelSmall?.copyWith(color: color),
      ),
    );
  }
}
