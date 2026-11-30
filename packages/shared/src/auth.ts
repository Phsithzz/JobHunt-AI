import { z } from 'zod';

/** Trimmed and lowercased before the format check, so ` Alice@Example.COM ` is stored as `alice@example.com`. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address' }).max(254));

// The messages are shown under the form fields as they are.
export const registerSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(8, { error: 'Use at least 8 characters' })
    .max(128, { error: 'Use at most 128 characters' }),
});

/** Login accepts any non-empty password; the length rule only applies when one is chosen. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: 'Enter your password' }).max(128),
});

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
});

export const authResponseSchema = z.object({
  user: userSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type User = z.infer<typeof userSchema>;
export type AuthResponse = z.infer<typeof authResponseSchema>;
