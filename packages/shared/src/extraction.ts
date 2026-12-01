import { z } from 'zod';

/** What the AI reads out of a job post. The same shape is sent to Ollama as its output format. */
export const jobExtractionSchema = z.object({
  title: z.string(),
  company: z.string().nullable(),
  seniority: z.enum(['intern', 'junior', 'mid', 'senior', 'lead', 'unknown']),
  employmentType: z.enum(['full-time', 'part-time', 'contract', 'internship', 'unknown']),
  yearsOfExperienceMin: z.int().nullable(),
  yearsOfExperienceMax: z.int().nullable(),
  salary: z.object({
    min: z.number().nullable(),
    max: z.number().nullable(),
    // ISO 4217 code. A pattern rather than free text: without it small models answer "บาท".
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable(),
    period: z.enum(['hour', 'day', 'month', 'year']).nullable(),
  }),
  location: z.string().nullable(),
  workMode: z.enum(['onsite', 'hybrid', 'remote', 'unknown']),
  requiredSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
});

export type JobExtraction = z.infer<typeof jobExtractionSchema>;

/** NONE: never asked. QUEUED → RUNNING → DONE or FAILED. */
export const EXTRACTION_STATUSES = ['NONE', 'QUEUED', 'RUNNING', 'DONE', 'FAILED'] as const;
export const extractionStatusSchema = z.enum(EXTRACTION_STATUSES);
export type ExtractionStatus = z.infer<typeof extractionStatusSchema>;
