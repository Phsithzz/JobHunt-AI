import { z } from 'zod';

/**
 * What the model answers when matching a job. It sees short labels instead of database ids:
 * skills are S1, S2…, facts are F1, F2… The api checks every label it gets back.
 */
export const matchOutputSchema = z.object({
  verdicts: z.array(
    z.object({
      skill: z.string().regex(/^S\d+$/),
      facts: z.array(z.string().regex(/^F\d+$/)),
      reason: z.string(),
    }),
  ),
});

export type MatchOutput = z.infer<typeof matchOutputSchema>;

const count = z.int().min(0);

/** A checked match as the api stores and returns it. The score is computed in code. */
export const jobMatchSchema = z.object({
  score: z.int().min(0).max(100),
  required: z.object({ matched: count, total: count }),
  preferred: z.object({ matched: count, total: count }),
  skills: z.array(
    z.object({
      skill: z.string(),
      kind: z.enum(['required', 'preferred']),
      /** Facts that show the skill; empty means no evidence. */
      factIds: z.array(z.string()),
      reason: z.string().nullable(),
    }),
  ),
  /** Projects to lead with, most matched skills first. */
  recommendedProjects: z.array(z.object({ project: z.string(), skills: count })).max(3),
  /** Citations the model made to facts it was not shown; they were dropped. */
  rejectedCitations: count,
});

export type JobMatch = z.infer<typeof jobMatchSchema>;
