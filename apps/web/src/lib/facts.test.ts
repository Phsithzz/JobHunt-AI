import type { Fact } from '@jobhunt/shared';
import { groupByProject, parseTags } from './facts';

const fact = (id: string, project: string) => ({ id, project }) as Fact;

describe('parseTags', () => {
  it('parseTags splits on commas and drops empty parts', () => {
    expect(parseTags(' Jest, Supertest ,, PostgreSQL , ')).toEqual([
      'Jest',
      'Supertest',
      'PostgreSQL',
    ]);
    expect(parseTags('   ')).toEqual([]);
  });
});

describe('groupByProject', () => {
  it('groupByProject sorts projects and keeps fact order', () => {
    const facts = [fact('1', 'Hotel Booking'), fact('2', 'Chat App'), fact('3', 'Hotel Booking')];

    expect(groupByProject(facts)).toEqual([
      { project: 'Chat App', facts: [facts[1]] },
      { project: 'Hotel Booking', facts: [facts[0], facts[2]] },
    ]);
  });
});
