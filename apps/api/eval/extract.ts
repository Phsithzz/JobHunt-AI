/**
 * Measures how well the configured model reads job posts. Uses the real model, so it is slow and
 * never runs in CI.
 *
 *   pnpm --filter @jobhunt/api eval:extract [--model <ollama model>]
 *
 * Posts: eval/posts/*.json (committed, synthetic) and eval/private/*.json (gitignored; put real
 * ads there). Each file is { id, text, expected } — see score.ts for the answer-key format.
 */
import 'dotenv/config';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LlmError } from '../src/llm/llm-errors';
import { OllamaProvider } from '../src/llm/ollama.provider';
import { score, type EvalPost } from './score';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};

const model = arg('model') ?? process.env.OLLAMA_MODEL ?? 'qwen3.5:4b-q4_K_M';
const provider = new OllamaProvider({
  url: process.env.OLLAMA_URL ?? 'http://localhost:11434',
  model,
  numCtx: Number(process.env.OLLAMA_NUM_CTX ?? 8192),
  numPredict: Number(process.env.CHAT_NUM_PREDICT ?? 1024),
  timeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS ?? 180_000),
});

function loadPosts(dir: string): EvalPost[] {
  const path = join(__dirname, dir);
  return readdirSync(path)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(path, f), 'utf8')) as EvalPost);
}

async function main() {
  const posts = [...loadPosts('posts'), ...loadPosts('private')];
  console.log(`model ${model} · ${posts.length} posts\n`);
  const results: { valid: boolean; total: number; seconds: number }[] = [];

  for (const post of posts) {
    const started = Date.now();
    try {
      const { data, usage } = await provider.extractJob(post.text);
      const s = score(data, post.expected);
      const seconds = usage.durationMs / 1000;
      results.push({ valid: true, total: s.total, seconds });
      console.log(
        `${post.id.padEnd(24)} ${s.total.toFixed(2)}/9  ${seconds.toFixed(1).padStart(5)}s  ` +
          `prompt ${usage.promptTokens}  missed [${s.missed.join(', ')}]  ` +
          `req ${s.requiredRecall.toFixed(2)} pref ${s.preferredRecall.toFixed(2)}  ` +
          `unexpected [${s.unexpectedSkills.join(', ')}]`,
      );
    } catch (error) {
      const seconds = (Date.now() - started) / 1000;
      results.push({ valid: false, total: 0, seconds });
      const reason =
        error instanceof LlmError ? `${error.outcome}: ${error.message}` : String(error);
      console.log(`${post.id.padEnd(24)} FAILED  ${seconds.toFixed(1)}s  ${reason}`);
    }
  }

  const valid = results.filter((r) => r.valid);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(xs.length, 1);
  console.log(
    `\nsummary: valid ${valid.length}/${results.length} · average score ` +
      `${avg(valid.map((r) => r.total)).toFixed(2)}/9 · average ${avg(results.map((r) => r.seconds)).toFixed(1)}s per post`,
  );
}

void main();
