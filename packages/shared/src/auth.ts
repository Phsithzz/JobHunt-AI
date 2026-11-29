import { z } from 'zod';

/** Trimmed and lowercased before the format check, so ` Alice@Example.COM ` is stored as `alice@example.com`. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const registerSchema = z.object({
  email: emailSchema,
  password: z.string().min(8).max(128),
});

/** Login accepts any non-empty password; the length rule only applies when one is chosen. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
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
