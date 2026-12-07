import { z } from 'zod';

/** Most tags one fact can carry. */
export const MAX_FACT_TAGS = 12;

const project = z.string().trim().min(1).max(100);
const statement = z.string().trim().min(1).max(500);
// Where the fact can be checked (a repo, a link, a file). An empty box means "none".
const source = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .transform((value) => (value === '' ? null : value));
// Removes repeats ignoring case and keeps the spelling typed first.
const tags = z
  .array(z.string().trim().min(1).max(40))
  .max(MAX_FACT_TAGS)
  .transform((list) => {
    const seen = new Set<string>();
    return list.filter((tag) => {
      const key = tag.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

/** One checkable statement about something the user did in a project. */
export const createFactSchema = z.object({
  project,
  statement,
  source: source.optional().transform((value) => value ?? null),
  tags: tags.default([]),
});

// Built separately: in Zod 4 a default inside .partial() still fills the field, and an edit of
// the statement alone must not wipe the source and tags.
export const updateFactSchema = z
  .object({
    project: project.optional(),
    statement: statement.optional(),
    source: source.optional(),
    tags: tags.optional(),
  })
  .refine((fields) => Object.keys(fields).length > 0, { error: 'Send at least one field' });

/** A fact as the api returns it. */
export const factSchema = z.object({
  id: z.string(),
  project: z.string(),
  statement: z.string(),
  source: z.string().nullable(),
  tags: z.array(z.string()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const factListSchema = z.array(factSchema);

export type CreateFactInput = z.infer<typeof createFactSchema>;
export type UpdateFactInput = z.infer<typeof updateFactSchema>;
export type Fact = z.infer<typeof factSchema>;
