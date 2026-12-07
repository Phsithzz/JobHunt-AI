import type { ChatUsage } from '@jobhunt/shared';

const count = new Intl.NumberFormat('en-US');

/** `1,512 → 297 tokens · 34.9 s`: what the answer cost. Seconds are cut, not rounded up. */
export function formatUsage(usage: ChatUsage): string {
  const seconds = `${(Math.floor(usage.durationMs / 100) / 10).toFixed(1)} s`;
  if (usage.promptTokens === null || usage.outputTokens === null) return seconds;
  return `${count.format(usage.promptTokens)} → ${count.format(usage.outputTokens)} tokens · ${seconds}`;
}
