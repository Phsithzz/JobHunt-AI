import { MAX_NAME_CHARS, type JobExtraction } from '@jobhunt/shared';
import { fillableFields } from './apply-extraction';

const data: JobExtraction = {
  title: 'Junior Flutter Developer',
  company: 'Acme Co., Ltd.',
  seniority: 'junior',
  employmentType: 'full-time',
  yearsOfExperienceMin: 0,
  yearsOfExperienceMax: 2,
  salary: { min: 25000, max: 37000, currency: 'THB', period: 'month' },
  location: 'Bangkok',
  workMode: 'onsite',
  requiredSkills: ['Flutter'],
  preferredSkills: [],
};
const empty = { title: null, company: null, salaryMin: null, salaryMax: null };
const withSalary = (salary: Partial<JobExtraction['salary']>): JobExtraction => ({
  ...data,
  salary: { ...data.salary, ...salary },
});

describe('fillableFields', () => {
  it('fills title, company and salary when they are empty', () => {
    expect(fillableFields(empty, data)).toEqual({
      title: 'Junior Flutter Developer',
      company: 'Acme Co., Ltd.',
      salaryMin: 25000,
      salaryMax: 37000,
    });
  });

  it('keeps a title typed while the analysis ran', () => {
    const fill = fillableFields({ ...empty, title: 'My own title' }, data);
    expect(fill).not.toHaveProperty('title');
    expect(fill.company).toBe('Acme Co., Ltd.');
  });

  it('skips a title or company longer than the job allows (the edit form would reject it)', () => {
    const fill = fillableFields(empty, {
      ...data,
      title: 'x'.repeat(MAX_NAME_CHARS + 1),
      company: 'y'.repeat(MAX_NAME_CHARS),
    });
    expect(fill).not.toHaveProperty('title');
    expect(fill.company).toBe('y'.repeat(MAX_NAME_CHARS));
  });

  it('treats blank strings from the model as missing', () => {
    const fill = fillableFields(empty, { ...data, title: '   ', company: '' });
    expect(fill).not.toHaveProperty('title');
    expect(fill).not.toHaveProperty('company');
  });

  it('trims the values it fills', () => {
    expect(fillableFields(empty, { ...data, title: '  Dev  ' }).title).toBe('Dev');
  });

  it('does not fill salary values the job cannot hold', () => {
    for (const salary of [
      { min: 25000.5 },
      { min: -1 },
      { max: 20_000_000 },
      { min: 40000, max: 30000 },
      { max: null },
    ]) {
      const fill = fillableFields(empty, withSalary(salary));
      expect(fill).not.toHaveProperty('salaryMin');
      expect(fill).not.toHaveProperty('salaryMax');
    }
  });

  it('only fills salary for THB per month, and only when both job values are empty', () => {
    expect(fillableFields(empty, withSalary({ currency: 'USD' }))).not.toHaveProperty('salaryMin');
    expect(fillableFields(empty, withSalary({ period: 'year' }))).not.toHaveProperty('salaryMin');
    expect(fillableFields({ ...empty, salaryMin: 30000 }, data)).not.toHaveProperty('salaryMax');
  });
});
