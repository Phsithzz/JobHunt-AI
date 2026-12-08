import { z } from 'zod';
import { extractionStatusSchema, jobExtractionSchema } from './extraction';
import { jobMatchSchema } from './match';

/** A pasted post at least this long can stand in for the title and company (the AI fills them). */
export const MIN_POST_CHARS = 50;

/** Board columns, in display order. */
export const JOB_STATUSES = ['SAVED', 'APPLIED', 'INTERVIEW', 'OFFER', 'REJECTED'] as const;
export const jobStatusSchema = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof jobStatusSchema>;

/** Longest title or company a job holds; the analysis does not fill longer ones. */
export const MAX_NAME_CHARS = 200;

const title = z.string().trim().min(1).max(MAX_NAME_CHARS);
const company = z.string().trim().min(1).max(MAX_NAME_CHARS);
// Only http(s): a pasted `javascript:` link must never become a clickable href.
const sourceUrl = z.url({ protocol: /^https?$/ }).max(2000);
const rawText = z.string().max(20_000);
const salary = z.int().min(0).max(10_000_000);
/** The longest the notes on one job can be. */
export const MAX_NOTES_CHARS = 5_000;
/** The longest one appended note can be (POST /api/jobs/:id/notes). */
export const MAX_NOTE_CHARS = 1_000;

const notes = z.string().max(MAX_NOTES_CHARS);
/** When the interview starts; any ISO time with an offset, stored as UTC. */
const interviewAt = z.iso.datetime({ offset: true });

type SalaryRange = { salaryMin?: number | null; salaryMax?: number | null };
const salaryInOrder = ({ salaryMin, salaryMax }: SalaryRange) =>
  salaryMin == null || salaryMax == null || salaryMin <= salaryMax;
const salaryIssue = {
  error: 'Must not be lower than the starting salary',
  path: ['salaryMax'],
};

const POST_OR_NAMES = 'Paste the job post, or fill in the title and company';

export const createJobSchema = z
  .object({
    title: title.optional(),
    company: company.optional(),
    sourceUrl: sourceUrl.optional(),
    rawText: rawText.default(''),
    salaryMin: salary.optional(),
    salaryMax: salary.optional(),
    notes: notes.optional(),
    status: jobStatusSchema.default('SAVED'),
  })
  .refine(
    ({ title, company, rawText }) =>
      (title !== undefined && company !== undefined) || rawText.trim().length >= MIN_POST_CHARS,
    { error: POST_OR_NAMES, path: ['rawText'] },
  )
  .refine(salaryInOrder, salaryIssue);

/** Every field optional; `null` clears an optional field. The salary check runs only when both are sent. */
export const updateJobSchema = z
  .object({
    // null clears them; the api only allows that while the job still has its post text.
    title: title.nullable().optional(),
    company: company.nullable().optional(),
    sourceUrl: sourceUrl.nullable().optional(),
    rawText: rawText.optional(),
    salaryMin: salary.nullable().optional(),
    salaryMax: salary.nullable().optional(),
    notes: notes.nullable().optional(),
    status: jobStatusSchema.optional(),
    interviewAt: interviewAt.nullable().optional(),
  })
  .refine((fields) => Object.keys(fields).length > 0, { error: 'Send at least one field' })
  .refine(salaryInOrder, salaryIssue);

/** One note appended to a job's notes (an MCP server adds them through an access token). */
export const addJobNoteSchema = z.object({
  text: z.string().trim().min(1).max(MAX_NOTE_CHARS),
});

export type AddJobNoteInput = z.infer<typeof addJobNoteSchema>;

/** A job as the api returns it. Dates are ISO strings; the owner id is never sent. */
export const jobSchema = z.object({
  id: z.string(),
  // null until the user types them or the AI fills them from the post
  title: z.string().nullable(),
  company: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  rawText: z.string(),
  salaryMin: z.int().nullable(),
  salaryMax: z.int().nullable(),
  status: jobStatusSchema,
  appliedAt: z.iso.datetime().nullable(),
  /** When the interview starts (the api reminds the user's phone a day and an hour before). */
  interviewAt: z.iso.datetime().nullable(),
  notes: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  extractionStatus: extractionStatusSchema,
  extraction: jobExtractionSchema.nullable(),
  extractionError: z.string().nullable(),
  extractedAt: z.iso.datetime().nullable(),
  /** The post text changed after the analysis, or the stored result no longer fits the schema. */
  extractionStale: z.boolean(),
  /** The match against the user's facts runs in the same queue as the analysis. */
  matchStatus: extractionStatusSchema,
  match: jobMatchSchema.nullable(),
  matchError: z.string().nullable(),
  matchedAt: z.iso.datetime().nullable(),
  /** Facts or the analysis changed after the match, or the stored match no longer fits. */
  matchStale: z.boolean(),
});

export const jobListSchema = z.array(jobSchema);

export const listJobsQuerySchema = z.object({
  status: jobStatusSchema.optional(),
});

export type CreateJobInput = z.infer<typeof createJobSchema>;
export type UpdateJobInput = z.infer<typeof updateJobSchema>;
export type Job = z.infer<typeof jobSchema>;
