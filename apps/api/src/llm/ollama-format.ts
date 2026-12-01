import { z } from 'zod';

/**
 * A Zod schema as the JSON schema Ollama's `format` expects. Ollama turns it into a grammar for
 * the model's decoder, so the huge ±MAX_SAFE_INTEGER bounds Zod puts on `int()` are removed:
 * they only make that grammar bigger.
 */
export function toOllamaFormat(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  stripSafeIntegerBounds(json);
  return json;
}

function stripSafeIntegerBounds(node: unknown): void {
  if (!node || typeof node !== 'object') return;
  const record = node as Record<string, unknown>;
  for (const key of ['minimum', 'maximum']) {
    if (Math.abs(record[key] as number) === Number.MAX_SAFE_INTEGER) delete record[key];
  }
  Object.values(record).forEach(stripSafeIntegerBounds);
}
