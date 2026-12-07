import type { LabelledFact } from '../facts/select-facts';
import { selectFacts } from '../facts/select-facts';
import { estimateTokens } from '../llm/estimate-tokens';
import type { MatchSkill } from './check-match';
import {
  buildMatchPrompt,
  MATCH_NUM_PREDICT,
  MATCH_SYSTEM_PROMPT,
  matchFactBudget,
} from './match-prompt';

const skills: MatchSkill[] = [
  { label: 'S1', skill: 'Flutter', kind: 'required' },
  { label: 'S2', skill: 'Docker', kind: 'preferred' },
];
const fact: LabelledFact = {
  label: 'F1',
  id: 'fact-a',
  project: 'Hotel Booking',
  statement: 'Built the booking app in Flutter.',
  tags: ['Flutter'],
  updatedAt: new Date('2026-12-01'),
};

describe('buildMatchPrompt', () => {
  it('skills and facts go in the user message, not the system prompt', () => {
    const [system, user, ...rest] = buildMatchPrompt(skills, [fact]);

    expect(rest).toEqual([]);
    expect(system).toEqual({ role: 'system', content: MATCH_SYSTEM_PROMPT });
    expect(system.content).not.toContain('Flutter');
    expect(user.role).toBe('user');
    expect(user.content).toContain(
      'Skills the job asks for:\nS1 (required): Flutter\nS2 (preferred): Docker',
    );
    expect(user.content).toContain(
      'Facts about the user:\n[F1] (Hotel Booking) Built the booking app in Flutter. Tags: Flutter',
    );
  });

  it('the fact budget leaves room for the answer', () => {
    const numCtx = 8192;
    const budget = matchFactBudget(numCtx, skills);
    expect(budget).toBeGreaterThan(4_000);
    expect(budget).toBeLessThan(numCtx - MATCH_NUM_PREDICT);

    const many = Array.from({ length: 2_000 }, (_, i) => ({
      ...fact,
      id: `fact-${i}`,
      statement: `Fact number ${i} about a Flutter screen.`,
    }));
    const prompt = buildMatchPrompt(skills, selectFacts(many, ['Flutter'], budget));
    const used = prompt.reduce((sum, message) => sum + estimateTokens(message.content), 0);
    expect(used).toBeLessThanOrEqual(numCtx - MATCH_NUM_PREDICT);
  });
});
