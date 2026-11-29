import { z } from 'zod';

/** Body of `GET /health` on the api. The web app parses it with this same schema. */
export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'error']),
  db: z.enum(['up', 'down']),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
