import 'package:flutter/material.dart';

import '../../domain/entities/fact.dart';

/// A cited fact, by its project. Tap it to read the fact.
class FactChip extends StatelessWidget {
  const FactChip(this.fact, {super.key});

  final Fact fact;

  @override
  Widget build(BuildContext context) {
    return ActionChip(
      label: Text(fact.project),
      visualDensity: VisualDensity.compact,
      onPressed: () => showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(fact.project),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(fact.statement),
              if (fact.source case final source?) ...[
                const SizedBox(height: 12),
                SelectableText('Source: $source'),
              ],
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Close'),
            ),
          ],
        ),
      ),
    );
  }
}

/// A fact the match cites that the user has since deleted.
class DeletedFactChip extends StatelessWidget {
  const DeletedFactChip({super.key});

  @override
  Widget build(BuildContext context) => const Chip(
    label: Text('Deleted fact'),
    visualDensity: VisualDensity.compact,
  );
}
