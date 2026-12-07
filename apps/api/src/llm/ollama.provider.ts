import {
  jobExtractionSchema,
  matchOutputSchema,
  type JobExtraction,
  type MatchOutput,
} from '@jobhunt/shared';
import type { z } from 'zod';
import { MATCH_NUM_PREDICT } from '../match/match-prompt';
import { extractionSystemPrompt, extractionUserMessage } from './extraction-prompt';
import {
  LlmInputTooLongError,
  LlmInvalidOutputError,
  LlmModelMissingError,
  LlmTimeoutError,
  LlmUnavailableError,
} from './llm-errors';
import type { LlmChatChunk, LlmChatMessage, LlmProvider, LlmUsage } from './llm-provider';
import { readNdjson } from './ndjson';
import { toOllamaFormat } from './ollama-format';

export interface OllamaOptions {
  url: string;
  model: string;
  /** Must be the same for every call: a different value makes Ollama reload the model. */
  numCtx: number;
  /** Longest chat answer, in tokens. */
  numPredict: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

interface OllamaStreamLine {
  message?: { content?: string };
  done?: boolean;
  error?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  total_duration?: number; // nanoseconds
}

/** Room kept for the answer: a prompt this close to num_ctx was probably cut by Ollama. */
const OUTPUT_HEADROOM_TOKENS = 512;

interface OllamaChatResponse {
  message?: { content?: string };
  prompt_eval_count?: number;
  eval_count?: number;
  total_duration?: number; // nanoseconds
}

/**
 * Calls a local Ollama server's /api/chat. Extraction and matching send a JSON-schema `format`,
 * so the answer has the shape the app expects; the chat streams plain text.
 */
export class OllamaProvider implements LlmProvider {
  private readonly format = toOllamaFormat(jobExtractionSchema);
  private readonly matchFormat = toOllamaFormat(matchOutputSchema);
  private readonly systemPrompt = extractionSystemPrompt(JSON.stringify(this.format));

  constructor(private readonly options: OllamaOptions) {}

  extractJob(text: string): Promise<{ data: JobExtraction; usage: LlmUsage }> {
    return this.structured(jobExtractionSchema, this.format, {}, [
      { role: 'system', content: this.systemPrompt },
      { role: 'user', content: extractionUserMessage(text) },
    ]);
  }

  matchJob(messages: LlmChatMessage[]): Promise<{ data: MatchOutput; usage: LlmUsage }> {
    return this.structured(
      matchOutputSchema,
      this.matchFormat,
      { num_predict: MATCH_NUM_PREDICT },
      messages,
    );
  }

  /** One non-streaming call whose answer must be JSON that fits `schema`. */
  private async structured<T>(
    schema: z.ZodType<T>,
    format: Record<string, unknown>,
    extraOptions: Record<string, number>,
    messages: LlmChatMessage[],
  ): Promise<{ data: T; usage: LlmUsage }> {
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
          format,
          keep_alive: '10m',
          options: { temperature: 0, num_ctx: numCtx, ...extraOptions },
          messages,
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
    const parsed = schema.safeParse(json);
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

  /** Streams an answer from /api/chat (NDJSON): one delta per line, usage from the last line. */
  async *chat(messages: LlmChatMessage[], signal: AbortSignal): AsyncGenerator<LlmChatChunk> {
    const { url, model, numCtx, numPredict, timeoutMs } = this.options;
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const started = Date.now();
    const timeout = AbortSignal.timeout(timeoutMs);
    // Aborting the fetch closes the connection, which makes Ollama stop generating.
    const combined = AbortSignal.any([signal, timeout]);

    const failed = (error: unknown): Error => {
      if (signal.aborted) return error as Error; // the caller stopped it: not a model failure
      if (timeout.aborted)
        return new LlmTimeoutError(`Ollama did not finish within ${timeoutMs} ms`);
      return error instanceof LlmUnavailableError
        ? error
        : new LlmUnavailableError(`Ollama stream failed at ${url}: ${String(error)}`);
    };

    let res: Response;
    try {
      res = await fetchImpl(`${url}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: combined,
        body: JSON.stringify({
          model,
          stream: true,
          think: false,
          keep_alive: '10m',
          options: { temperature: 0.3, num_ctx: numCtx, num_predict: numPredict },
          messages,
        }),
      });
    } catch (error) {
      throw failed(error);
    }

    if (!res.ok || !res.body) {
      const body = await res.text().catch(() => '');
      if (res.status === 404 || /not found/i.test(body)) {
        throw new LlmModelMissingError(`Ollama has no model ${model}: ${body}`);
      }
      throw new LlmUnavailableError(`Ollama answered ${res.status}: ${body}`);
    }

    try {
      for await (const raw of readNdjson(res.body)) {
        const line = raw as OllamaStreamLine;
        if (line.error) throw new LlmUnavailableError(`Ollama stopped with: ${line.error}`);
        const text = line.message?.content ?? '';
        if (text) yield { type: 'delta', text };
        if (line.done) {
          yield {
            type: 'done',
            usage: {
              model,
              promptTokens: line.prompt_eval_count ?? null,
              outputTokens: line.eval_count ?? null,
              durationMs:
                line.total_duration !== undefined
                  ? Math.round(line.total_duration / 1e6)
                  : Date.now() - started,
            },
          };
          return;
        }
      }
    } catch (error) {
      throw failed(error);
    }
    throw new LlmUnavailableError('Ollama ended the stream without finishing the answer');
  }
}
