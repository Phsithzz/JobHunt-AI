import { z } from 'zod';

/** Board columns, in display order. */
export const JOB_STATUSES = ['SAVED', 'APPLIED', 'INTERVIEW', 'OFFER', 'REJECTED'] as const;
export const jobStatusSchema = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof jobStatusSchema>;

const title = z.string().trim().min(1).max(200);
const company = z.string().trim().min(1).max(200);
// Only http(s): a pasted `javascript:` link must never become a clickable href.
const sourceUrl = z.url({ protocol: /^https?$/ }).max(2000);
const rawText = z.string().max(20_000);
const salary = z.int().min(0).max(10_000_000);
const notes = z.string().max(5_000);

type SalaryRange = { salaryMin?: number | null; salaryMax?: number | null };
const salaryInOrder = ({ salaryMin, salaryMax }: SalaryRange) =>
  salaryMin == null || salaryMax == null || salaryMin <= salaryMax;
const salaryIssue = {
  error: 'Must not be lower than the starting salary',
  path: ['salaryMax'],
};

export const createJobSchema = z
  .object({
    title,
    company,
    sourceUrl: sourceUrl.optional(),
    rawText: rawText.default(''),
    salaryMin: salary.optional(),
    salaryMax: salary.optional(),
    notes: notes.optional(),
    status: jobStatusSchema.default('SAVED'),
  })
  .refine(salaryInOrder, salaryIssue);

/** Every field optional; `null` clears an optional field. The salary check runs only when both are sent. */
export const updateJobSchema = z
  .object({
    title: title.optional(),
    company: company.optional(),
    sourceUrl: sourceUrl.nullable().optional(),
    rawText: rawText.optional(),
    salaryMin: salary.nullable().optional(),
    salaryMax: salary.nullable().optional(),
    notes: notes.nullable().optional(),
    status: jobStatusSchema.optional(),
  })
  .refine((fields) => Object.keys(fields).length > 0, { error: 'Send at least one field' })
  .refine(salaryInOrder, salaryIssue);

/** A job as the api returns it. Dates are ISO strings; the owner id is never sent. */
export const jobSchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string(),
  sourceUrl: z.string().nullable(),
  rawText: z.string(),
  salaryMin: z.int().nullable(),
  salaryMax: z.int().nullable(),
  status: jobStatusSchema,
  appliedAt: z.iso.datetime().nullable(),
  notes: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const jobListSchema = z.array(jobSchema);

export const listJobsQuerySchema = z.object({
  status: jobStatusSchema.optional(),
});

export type CreateJobInput = z.infer<typeof createJobSchema>;
export type UpdateJobInput = z.infer<typeof updateJobSchema>;
export type Job = z.infer<typeof jobSchema>;
