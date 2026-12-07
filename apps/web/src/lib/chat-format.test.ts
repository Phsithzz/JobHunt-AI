import { formatUsage } from './chat-format';

describe('formatUsage', () => {
  it('shows prompt and output tokens and seconds', () => {
    expect(formatUsage({ promptTokens: 1512, outputTokens: 297, durationMs: 34956 })).toBe(
      '1,512 → 297 tokens · 34.9 s',
    );
  });

  it('shows only seconds when tokens are unknown', () => {
    expect(formatUsage({ promptTokens: null, outputTokens: null, durationMs: 1200 })).toBe('1.2 s');
  });
});
