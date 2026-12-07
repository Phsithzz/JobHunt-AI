import { jobExtractionSchema } from '@jobhunt/shared';
import type { ExtractionStatus } from '../generated/prisma/client';
import { labelSkills, type MatchSkill } from './check-match';

export const NOT_ANALYSED = 'Analyse the post first.';
export const NO_SKILLS = 'The analysis found no skills to match.';
export const NO_FACTS = 'Add some facts about your projects first.';

/**
 * The skills to match, or why the job cannot be matched yet. Checked when the match is asked
 * for (a 400) and again when it runs, since the analysis or the facts may have changed between.
 */
export function skillsToMatch(
  job: { extractionStatus: ExtractionStatus; extraction: unknown },
  factCount: number,
): { skills: MatchSkill[] } | { refusal: string } {
  const extraction =
    job.extractionStatus === 'DONE' ? jobExtractionSchema.safeParse(job.extraction) : null;
  if (!extraction?.success) return { refusal: NOT_ANALYSED };
  const skills = labelSkills(extraction.data);
  if (skills.length === 0) return { refusal: NO_SKILLS };
  if (factCount === 0) return { refusal: NO_FACTS };
  return { skills };
}
