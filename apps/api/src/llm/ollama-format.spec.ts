import { jobExtractionSchema } from '@jobhunt/shared';
import { z } from 'zod';
import { toOllamaFormat } from './ollama-format';

describe('toOllamaFormat', () => {
  it('removes $schema and the safe-integer bounds at every depth', () => {
    const format = toOllamaFormat(
      z.object({ n: z.int(), nested: z.object({ m: z.int().nullable() }) }),
    );
    const json = JSON.stringify(format);

    expect(format).not.toHaveProperty('$schema');
    expect(json).not.toContain('9007199254740991');
    expect(json).toContain('"integer"');
  });

  it('keeps other constraints such as the currency pattern', () => {
    expect(JSON.stringify(toOllamaFormat(jobExtractionSchema))).toContain('^[A-Z]{3}$');
  });
});
