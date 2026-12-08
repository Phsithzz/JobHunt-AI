import { searchFacts } from './search-facts';
import { makeFact } from './testing/fixtures';

describe('searchFacts', () => {
  const flutter = makeFact({ id: '1', project: 'Hotel Booking', tags: ['Flutter'] });
  const docker = makeFact({
    id: '2',
    project: 'Shop API',
    statement: 'Ran the api in DOCKER compose.',
    tags: [],
  });
  const other = makeFact({
    id: '3',
    project: 'Notes',
    statement: 'Wrote docs.',
    tags: ['Markdown'],
  });
  const facts = [flutter, docker, other];

  it('search matches any word in the project, statement or tags, ignoring case', () => {
    expect(searchFacts(facts, 'flutter docker')).toEqual([flutter, docker]);
    expect(searchFacts(facts, 'HOTEL')).toEqual([flutter]);
    expect(searchFacts(facts, 'kotlin')).toEqual([]);
  });

  it('an empty or missing query returns every fact', () => {
    expect(searchFacts(facts, '')).toEqual(facts);
    expect(searchFacts(facts, '   ')).toEqual(facts);
    expect(searchFacts(facts, undefined)).toEqual(facts);
  });
});
