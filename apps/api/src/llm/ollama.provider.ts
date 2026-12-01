import { jobExtractionSchema, type JobExtraction } from '@jobhunt/shared';
import { extractionSystemPrompt, extractionUserMessage } from './extraction-prompt';
import {
  LlmInputTooLongError,
  LlmInvalidOutputError,
  LlmModelMissingError,
  LlmTimeoutError,
  LlmUnavailableError,
} from './llm-errors';
import type { LlmProvider, LlmUsage } from './llm-provider';
import { toOllamaFormat } from './ollama-format';

export interface OllamaOptions {
  url: string;
  model: string;
  numCtx: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

/** Room kept for the answer: a prompt this close to num_ctx was probably cut by Ollama. */
const OUTPUT_HEADROOM_TOKENS = 512;

interface OllamaChatResponse {
  message?: { content?: string };
  prompt_eval_count?: number;
  eval_count?: number;
  total_duration?: number; // nanoseconds
}

/** Calls a local Ollama server's /api/chat with a JSON-schema `format`, so the answer has the extraction shape. */
export class OllamaProvider implements LlmProvider {
  private readonly format = toOllamaFormat(jobExtractionSchema);
  private readonly systemPrompt = extractionSystemPrompt(JSON.stringify(this.format));

  constructor(private readonly options: OllamaOptions) {}

  async extractJob(text: string): Promise<{ data: JobExtraction; usage: LlmUsage }> {
    const { url, model, numCtx, timeoutMs } = this.options;
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const started = Date.now();
    const timeout = AbortSignal.timeout(timeoutMs);

    let res: Response;
    try {
      res = await fetchImpl(`${url}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: timeout,
        body: JSON.stringify({
          model,
          stream: false,
          think: false,
          format: this.format,
          keep_alive: '10m',
          options: { temperature: 0, num_ctx: numCtx },
          messages: [
            { role: 'system', content: this.systemPrompt },
            { role: 'user', content: extractionUserMessage(text) },
          ],
        }),
      });
    } catch (error) {
      if (timeout.aborted)
        throw new LlmTimeoutError(`Ollama did not answer within ${timeoutMs} ms`);
      throw new LlmUnavailableError(`Could not reach Ollama at ${url}: ${String(error)}`);
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      if (res.status === 404 || /not found/i.test(body)) {
        throw new LlmModelMissingError(`Ollama has no model ${model}: ${body}`);
      }
      throw new LlmUnavailableError(`Ollama answered ${res.status}: ${body}`);
    }

    const reply = (await res.json()) as OllamaChatResponse;
    if ((reply.prompt_eval_count ?? 0) >= numCtx - OUTPUT_HEADROOM_TOKENS) {
      throw new LlmInputTooLongError(
        `Prompt used ${reply.prompt_eval_count} of ${numCtx} context tokens`,
      );
    }

    const content = reply.message?.content ?? '';
    let json: unknown;
    try {
      json = JSON.parse(content);
    } catch {
      throw new LlmInvalidOutputError('The model did not return JSON', content);
    }
    const parsed = jobExtractionSchema.safeParse(json);
    if (!parsed.success) {
      throw new LlmInvalidOutputError(
        `The model's JSON does not fit: ${parsed.error.message}`,
        content,
      );
    }

    return {
      data: parsed.data,
      usage: {
        model,
        promptTokens: reply.prompt_eval_count ?? null,
        outputTokens: reply.eval_count ?? null,
        durationMs:
          reply.total_duration !== undefined
            ? Math.round(reply.total_duration / 1e6)
            : Date.now() - started,
      },
    };
  }
}
