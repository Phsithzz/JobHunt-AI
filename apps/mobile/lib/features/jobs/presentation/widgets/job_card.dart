import 'package:flutter/material.dart';

import '../../domain/entities/job.dart';
import '../utils/job_text.dart';
import 'ai_badge.dart';

class JobCard extends StatelessWidget {
  const JobCard({
    super.key,
    required this.job,
    required this.onTap,
    required this.onMove,
  });

  final Job job;
  final VoidCallback onTap;
  final ValueChanged<JobStatus> onMove;

  @override
  Widget build(BuildContext context) {
    final company = job.company;
    return Card(
      child: ListTile(
        onTap: onTap,
        title: Text(jobTitle(job)),
        subtitle: Wrap(
          spacing: 8,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            if (company != null) Text(company),
            if (job.interviewAt case final at?)
              Text(
                'Interview ${formatInterview(at)}',
                style: TextStyle(color: Theme.of(context).colorScheme.primary),
              ),
            AiBadge(status: job.extractionStatus),
            AiBadge(
              status: job.matchStatus,
              runningText: 'Matching',
              failedText: 'Match failed',
            ),
          ],
        ),
        trailing: PopupMenuButton<JobStatus>(
          tooltip: 'Move',
          onSelected: onMove,
          itemBuilder: (_) => [
            for (final status in JobStatus.values)
              if (status != job.status)
                PopupMenuItem(
                  value: status,
                  child: Text('Move to ${status.label}'),
                ),
          ],
        ),
      ),
    );
  }
}
