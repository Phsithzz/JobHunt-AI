import { EXTRACTION_STATUSES, jobExtractionSchema } from './extraction';

const valid = {
  title: 'Junior Front end developer (Flutter)',
  company: 'WATAWASTE COMPANY LIMITED',
  seniority: 'junior',
  employmentType: 'full-time',
  yearsOfExperienceMin: null,
  yearsOfExperienceMax: null,
  salary: { min: 25000, max: 37000, currency: 'THB', period: 'month' },
  location: 'กรุงเทพมหานคร',
  workMode: 'unknown',
  requiredSkills: ['Flutter', 'Dart', 'Git'],
  preferredSkills: [],
};

describe('jobExtractionSchema', () => {
  it('accepts the shape the bake-off produced', () => {
    expect(jobExtractionSchema.parse(valid)).toEqual(valid);
  });

  it('rejects a currency that is not a 3-letter code', () => {
    for (const currency of ['บาท', 'usd']) {
      const result = jobExtractionSchema.safeParse({
        ...valid,
        salary: { ...valid.salary, currency },
      });
      expect(result.success).toBe(false);
    }
  });
});

describe('EXTRACTION_STATUSES', () => {
  it('lists the five states in order', () => {
    expect(EXTRACTION_STATUSES).toEqual(['NONE', 'QUEUED', 'RUNNING', 'DONE', 'FAILED']);
  });
});
