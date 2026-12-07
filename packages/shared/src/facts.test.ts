import { createFactSchema, updateFactSchema } from './facts';

describe('createFactSchema', () => {
  it('create: trims fields, turns an empty source into null', () => {
    const fact = createFactSchema.parse({
      project: '  Hotel Booking ',
      statement: ' Wrote 40 Jest tests for the booking API. ',
      source: '   ',
    });
    expect(fact).toEqual({
      project: 'Hotel Booking',
      statement: 'Wrote 40 Jest tests for the booking API.',
      source: null,
      tags: [],
    });
  });

  it('create: removes duplicate tags ignoring case and keeps the first spelling', () => {
    const fact = createFactSchema.parse({
      project: 'App',
      statement: 'Built the app.',
      tags: ['Flutter', 'flutter', ' Dart '],
    });
    expect(fact.tags).toEqual(['Flutter', 'Dart']);
  });

  it('create: rejects an empty statement, 501 characters and 13 tags', () => {
    const base = { project: 'App', statement: 'Built it.' };
    expect(createFactSchema.safeParse({ ...base, statement: '   ' }).success).toBe(false);
    expect(createFactSchema.safeParse({ ...base, statement: 'x'.repeat(501) }).success).toBe(false);
    const tags = Array.from({ length: 13 }, (_, i) => `tag${i}`);
    expect(createFactSchema.safeParse({ ...base, tags }).success).toBe(false);
    expect(createFactSchema.safeParse({ ...base, tags: tags.slice(0, 12) }).success).toBe(true);
  });
});

describe('updateFactSchema', () => {
  it('update: rejects an empty object', () => {
    expect(updateFactSchema.safeParse({}).success).toBe(false);
    expect(updateFactSchema.parse({ source: '' })).toEqual({ source: null });
  });
});
