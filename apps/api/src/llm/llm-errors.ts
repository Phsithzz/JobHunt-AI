export type LlmOutcome = 'unavailable' | 'timeout' | 'invalid-output' | 'too-long';

/**
 * A model call that did not produce a usable answer. `message` is for logs; `userMessage` is the
 * text shown on the job; `outcome` goes to the LlmCall log.
 */
export abstract class LlmError extends Error {
  protected constructor(
    message: string,
    readonly outcome: LlmOutcome,
    readonly userMessage: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class LlmUnavailableError extends LlmError {
  constructor(message: string) {
    super(message, 'unavailable', 'The AI service is not reachable. Is Ollama running?');
  }
}

export class LlmModelMissingError extends LlmError {
  constructor(message: string) {
    super(message, 'unavailable', 'The AI model is not installed (is drive D connected?)');
  }
}

export class LlmTimeoutError extends LlmError {
  constructor(message: string) {
    super(message, 'timeout', 'The AI took too long. Try again.');
  }
}

export class LlmInvalidOutputError extends LlmError {
  constructor(
    message: string,
    /** What the model actually returned, kept for the log. */
    readonly raw: string,
  ) {
    super(message, 'invalid-output', 'The AI returned data in an unexpected shape. Try again.');
  }
}

/** Ollama silently drops the start of a prompt that does not fit, which is where title and company are. */
export class LlmInputTooLongError extends LlmError {
  constructor(message: string) {
    super(
      message,
      'too-long',
      'The post is too long for the AI to read in full. Trim it to the job details and try again.',
    );
  }
}
