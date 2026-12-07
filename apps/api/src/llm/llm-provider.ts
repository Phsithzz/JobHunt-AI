import type { JobExtraction, MatchOutput } from '@jobhunt/shared';

/** Injection token. The app uses OllamaProvider; tests swap in a fake. */
export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

/** What one model call cost, for the LlmCall log. */
export interface LlmUsage {
  model: string;
  promptTokens: number | null;
  outputTokens: number | null;
  durationMs: number;
}

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** A streamed answer: text pieces as they are written, then what the call cost. */
export type LlmChatChunk = { type: 'delta'; text: string } | { type: 'done'; usage: LlmUsage };

/**
 * Everything the app asks of a language model goes through this interface, so a hosted model
 * (M7) can replace the local one without touching the callers.
 */
export interface LlmProvider {
  /** Reads a job post. Throws an LlmError subclass on failure. */
  extractJob(text: string): Promise<{ data: JobExtraction; usage: LlmUsage }>;

  /**
   * Judges each skill against the user's facts, answering with labels (S1, F2…) only. Throws an
   * LlmError subclass on failure. The caller checks every label it gets back.
   */
  matchJob(messages: LlmChatMessage[]): Promise<{ data: MatchOutput; usage: LlmUsage }>;

  /**
   * Streams an answer. Throws an LlmError subclass on failure; when `signal` aborts, the call
   * stops and the abort error is thrown as is.
   */
  chat(messages: LlmChatMessage[], signal: AbortSignal): AsyncIterable<LlmChatChunk>;
}
