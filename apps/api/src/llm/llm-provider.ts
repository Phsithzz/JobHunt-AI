import type { JobExtraction } from '@jobhunt/shared';

/** Injection token. The app uses OllamaProvider; tests swap in a fake. */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

/** What one model call cost, for the LlmCall log. */
export interface LlmUsage {
  model: string;
  promptTokens: number | null;
  outputTokens: number | null;
  durationMs: number;
}

/**
 * Everything the app asks of a language model goes through this interface, so a hosted model
 * (M7) can replace the local one without touching the callers.
 */
export interface LlmProvider {
  /** Reads a job post. Throws an LlmError subclass on failure. */
  extractJob(text: string): Promise<{ data: JobExtraction; usage: LlmUsage }>;
}
